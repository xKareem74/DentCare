/**
 * Database handler for main process
 * SQLite database operations that run in Electron's main process
 */

const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');
const {
  outstanding: outstandingFor,
  outstanding,
  insurerOutstanding,
  patientShare,
  netAmount,
  statusFor,
  round2,
  SQL_NET,
  SQL_OUTSTANDING,
  SQL_COLLECTED,
  SQL_CHARGE_DATE,
} = require('./billing-math.js');

const BCRYPT_ROUNDS = 10;

let Database = null;
let db = null;
let dataPath = null;
const { matchesSearch } = require('./search-text.js');

/**
 * Initialize the database
 * @param {string} userDataPath - The app's userData path
 * @returns {boolean} - Whether initialization was successful
 */
function initDatabase(userDataPath) {
  try {
    // Try to load better-sqlite3
    try {
      Database = require('better-sqlite3');
    } catch (e) {
      // Try unpacked location for packaged app
      const unpackedPath = path.join(
        __dirname.replace('app.asar', 'app.asar.unpacked'),
        'node_modules',
        'better-sqlite3'
      );
      if (fs.existsSync(unpackedPath)) {
        Database = require(unpackedPath);
      } else {
        throw e;
      }
    }

    // Set up data directory
    dataPath = path.join(userDataPath, 'data');
    if (!fs.existsSync(dataPath)) {
      fs.mkdirSync(dataPath, { recursive: true });
    }

    const dbPath = path.join(dataPath, 'database.db');
    db = new Database(dbPath);
    db.pragma('journal_mode = WAL');
    // Lets SQL search with the same rules as the screens.
    db.function('search_match', { varargs: true, deterministic: true }, (query, ...fields) =>
      matchesSearch(query, fields) ? 1 : 0
    );
    // Every FOREIGN KEY in the schema below was inert: SQLite defaults this
    // off, and it is a per-connection setting, so it has to be set on every
    // open. With it off, deleting a parent row silently orphaned its children.
    db.pragma('foreign_keys = ON');

    // Create tables
    db.exec(`
      CREATE TABLE IF NOT EXISTS patients (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        patient_code TEXT UNIQUE,
        first_name TEXT NOT NULL,
        last_name TEXT NOT NULL,
        dob TEXT,
        phone TEXT,
        email TEXT,
        address TEXT,
        medical_history TEXT,
        -- No stored balance column. What a patient owes is derived from their
        -- charges (see getPatients), and a stored copy could only ever
        -- disagree with them. The migration drops it from databases that
        -- still carry it.
        last_visit TEXT
      );

      CREATE TABLE IF NOT EXISTS dental_charts (
        patient_id INTEGER UNIQUE,
        chart_data TEXT,
        updated_at TEXT,
        FOREIGN KEY (patient_id) REFERENCES patients(id)
      );

      CREATE TABLE IF NOT EXISTS treatment_plans (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        patient_id INTEGER NOT NULL,
        procedure_code TEXT,
        procedure_name TEXT,
        status TEXT,
        planned_date TEXT,
        cost REAL,
        notes TEXT,
        type TEXT,
        step_order INTEGER,
        phase_name TEXT,
        teeth TEXT,
        date_performed TEXT,
        created_at TEXT,
        FOREIGN KEY (patient_id) REFERENCES patients(id)
      );

      CREATE TABLE IF NOT EXISTS prescriptions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        patient_id INTEGER NOT NULL,
        medication TEXT,
        dosage TEXT,
        frequency TEXT,
        start_date TEXT,
        end_date TEXT,
        instructions TEXT,
        created_at TEXT,
        FOREIGN KEY (patient_id) REFERENCES patients(id)
      );

      CREATE TABLE IF NOT EXISTS patient_notes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        patient_id INTEGER NOT NULL,
        note TEXT,
        note_type TEXT,
        created_at TEXT,
        FOREIGN KEY (patient_id) REFERENCES patients(id)
      );

      CREATE TABLE IF NOT EXISTS patient_instructions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        patient_id INTEGER NOT NULL,
        template_id TEXT NOT NULL,
        template_name TEXT,
        template_name_ar TEXT,
        language TEXT NOT NULL DEFAULT 'both',
        custom_note TEXT,
        issued_by INTEGER,
        issued_at TEXT,
        FOREIGN KEY (patient_id) REFERENCES patients(id)
      );

      -- No tax columns, deliberately: dental treatment is not taxed for this
      -- practice, so a charge is its amount less any discount. See the note at
      -- the top of billing-math.js for what adding tax would involve.
      CREATE TABLE IF NOT EXISTS billing (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        patient_id INTEGER NOT NULL,
        description TEXT,
        amount REAL,
        paid_amount REAL DEFAULT 0,
        discount REAL DEFAULT 0,
        insurance_portion REAL DEFAULT 0,
        patient_portion REAL DEFAULT 0,
        status TEXT,
        category TEXT,
        notes TEXT,
        service_date TEXT,
        due_date TEXT,
        created_at TEXT,
        FOREIGN KEY (patient_id) REFERENCES patients(id)
      );

      -- Every payment received, as its own record.
      --
      -- Before this, a payment was just added to billing.paid_amount, so the
      -- app knew how much had been paid but not when it arrived, how, or in
      -- how many instalments. "Revenue for March" could only mean "bills
      -- raised in March that have since been paid", which is a different and
      -- much less useful number. Repeatedly adding to one column was also the
      -- only place rounding error could accumulate.
      CREATE TABLE IF NOT EXISTS payments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        billing_id INTEGER NOT NULL,
        patient_id INTEGER,
        amount REAL NOT NULL,
        paid_at TEXT NOT NULL,
        method TEXT,
        reference TEXT,
        notes TEXT,
        created_by INTEGER,
        created_at TEXT,
        FOREIGN KEY (billing_id) REFERENCES billing(id),
        FOREIGN KEY (patient_id) REFERENCES patients(id)
      );

      -- Devices that have been told to stay signed in.
      --
      -- Only a hash of each device pass is kept, never the pass itself, so a
      -- copy of this database cannot be used to impersonate anyone. And never
      -- a password: a device pass works only in DentCare and can be revoked
      -- from Settings, which is the whole point of not storing credentials.
      CREATE TABLE IF NOT EXISTS remembered_devices (
        token_hash TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL,
        label TEXT,
        created_at TEXT,
        last_used_at TEXT,
        FOREIGN KEY (user_id) REFERENCES users(id)
      );

      -- Browser sessions on the clinic network, so they survive a restart of
      -- the desktop app the server runs inside. Only a hash of each token is
      -- kept, like remembered_devices — and unlike those, these expire.
      CREATE TABLE IF NOT EXISTS server_sessions (
        token_hash TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL,
        -- NULL means no idle expiry, which is what "never expire" resolves to.
        expires_at TEXT,
        created_at TEXT,
        last_used_at TEXT,
        FOREIGN KEY (user_id) REFERENCES users(id)
      );

      CREATE TABLE IF NOT EXISTS patient_images (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        patient_id INTEGER NOT NULL,
        file_name TEXT,
        file_path TEXT,
        category TEXT,
        created_at TEXT,
        FOREIGN KEY (patient_id) REFERENCES patients(id)
      );

      CREATE TABLE IF NOT EXISTS appointments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        patient_id INTEGER NOT NULL,
        appointment_date TEXT NOT NULL,
        appointment_time TEXT NOT NULL,
        duration INTEGER DEFAULT 30,
        type TEXT,
        notes TEXT,
        status TEXT DEFAULT 'scheduled',
        created_at TEXT,
        FOREIGN KEY (patient_id) REFERENCES patients(id)
      );

      CREATE TABLE IF NOT EXISTS procedure_templates (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        code TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        category TEXT,
        cost REAL DEFAULT 0,
        is_custom INTEGER DEFAULT 1,
        created_at TEXT
      );

      CREATE TABLE IF NOT EXISTS inventory (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        category TEXT,
        quantity INTEGER DEFAULT 0,
        unit TEXT,
        min_stock_level INTEGER DEFAULT 0,
        unit_cost REAL DEFAULT 0,
        supplier TEXT,
        notes TEXT,
        created_at TEXT,
        updated_at TEXT
      );

      CREATE TABLE IF NOT EXISTS expense_categories (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT UNIQUE NOT NULL,
        color TEXT,
        icon TEXT
      );

      CREATE TABLE IF NOT EXISTS expenses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        category TEXT NOT NULL,
        description TEXT,
        amount REAL NOT NULL,
        expense_date TEXT,
        inventory_id INTEGER,
        receipt_ref TEXT,
        notes TEXT,
        created_at TEXT,
        FOREIGN KEY (inventory_id) REFERENCES inventory(id)
      );

      CREATE TABLE IF NOT EXISTS labs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        contact_person TEXT,
        phone TEXT,
        email TEXT,
        address TEXT,
        notes TEXT,
        created_at TEXT
      );

      CREATE TABLE IF NOT EXISTS lab_requests (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        patient_id INTEGER NOT NULL,
        lab_id INTEGER,
        request_type TEXT NOT NULL,
        teeth TEXT,
        shade TEXT,
        material TEXT,
        due_date TEXT,
        status TEXT DEFAULT 'pending',
        special_instructions TEXT,
        cost REAL,
        sent_date TEXT,
        received_date TEXT,
        created_at TEXT,
        FOREIGN KEY (patient_id) REFERENCES patients(id),
        FOREIGN KEY (lab_id) REFERENCES labs(id)
      );

      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT UNIQUE NOT NULL,
        password TEXT NOT NULL,
        name TEXT,
        email TEXT,
        role TEXT DEFAULT 'staff',
        created_at TEXT
      );

      CREATE TABLE IF NOT EXISTS activity_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER,
        username TEXT,
        action TEXT NOT NULL,
        description TEXT,
        timestamp TEXT,
        FOREIGN KEY (user_id) REFERENCES users(id)
      );

      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT
      );

      CREATE TABLE IF NOT EXISTS providers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        title TEXT,
        specialty TEXT,
        phone TEXT,
        email TEXT,
        color TEXT DEFAULT '#0ea5e9',
        is_active INTEGER DEFAULT 1,
        created_at TEXT
      );

      CREATE TABLE IF NOT EXISTS payment_plans (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        patient_id INTEGER NOT NULL,
        billing_id INTEGER,
        total_amount REAL NOT NULL,
        installments INTEGER NOT NULL,
        installment_amount REAL NOT NULL,
        frequency TEXT DEFAULT 'monthly',
        start_date TEXT,
        status TEXT DEFAULT 'active',
        paid_installments INTEGER DEFAULT 0,
        notes TEXT,
        created_at TEXT,
        FOREIGN KEY (patient_id) REFERENCES patients(id),
        FOREIGN KEY (billing_id) REFERENCES billing(id)
      );

      CREATE TABLE IF NOT EXISTS payment_installments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        plan_id INTEGER NOT NULL,
        amount REAL NOT NULL,
        due_date TEXT NOT NULL,
        status TEXT DEFAULT 'pending',
        paid_date TEXT,
        notes TEXT,
        FOREIGN KEY (plan_id) REFERENCES payment_plans(id)
      );

      -- Signed consent. The body text is stored with the signature rather
      -- than referenced by template id, because a consent form has to still
      -- say what the patient actually agreed to years later, even after the
      -- template it came from has been edited or deleted.
      -- How each dentist is paid, from which month. See dentist-pay.js.
      CREATE TABLE IF NOT EXISTS dentist_pay (
        provider_id INTEGER NOT NULL,
        from_month TEXT NOT NULL,
        pay_type TEXT NOT NULL,
        rate REAL NOT NULL DEFAULT 0,
        basis TEXT NOT NULL DEFAULT 'collected',
        PRIMARY KEY (provider_id, from_month)
      );

      -- Money handed to a dentist for one month's work.
      CREATE TABLE IF NOT EXISTS dentist_payouts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        provider_id INTEGER NOT NULL,
        month TEXT NOT NULL,
        amount REAL NOT NULL,
        paid_at TEXT NOT NULL,
        method TEXT,
        expense_id INTEGER,
        created_by INTEGER,
        created_at TEXT
      );

      CREATE TABLE IF NOT EXISTS quotes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        patient_id INTEGER NOT NULL,
        quote_date TEXT NOT NULL,
        -- A JSON list. A quote is a record of what was offered on the day, so
        -- its lines are never edited one by one from anywhere else.
        items TEXT NOT NULL,
        discount REAL DEFAULT 0,
        valid_until TEXT,
        notes TEXT,
        status TEXT NOT NULL DEFAULT 'open',
        decided_at TEXT,
        created_by INTEGER,
        created_at TEXT,
        FOREIGN KEY (patient_id) REFERENCES patients(id)
      );

      CREATE TABLE IF NOT EXISTS gum_exams (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        patient_id INTEGER NOT NULL,
        exam_date TEXT NOT NULL,
        -- { [tooth]: { depth: [6], gum: [6], bleed: [6], loose: 0-3 } }
        data TEXT NOT NULL,
        notes TEXT,
        created_by INTEGER,
        created_at TEXT,
        FOREIGN KEY (patient_id) REFERENCES patients(id)
      );

      CREATE TABLE IF NOT EXISTS consent_forms (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        patient_id INTEGER NOT NULL,
        template_key TEXT,
        title TEXT NOT NULL,
        body TEXT NOT NULL,
        procedure_name TEXT,
        tooth_numbers TEXT,
        signed_name TEXT,
        signed_at TEXT,
        -- A PNG data URL drawn on screen. Small: a signature is a few KB.
        signature TEXT,
        witness_name TEXT,
        provider_id INTEGER,
        created_by INTEGER,
        created_at TEXT NOT NULL,
        FOREIGN KEY (patient_id) REFERENCES patients(id)
      );

      -- Who wants an earlier slot. When a booking is cancelled the freed time
      -- used to just disappear; this is the list of people to offer it to.
      CREATE TABLE IF NOT EXISTS waitlist (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        patient_id INTEGER NOT NULL,
        reason TEXT,
        provider_id INTEGER,
        duration INTEGER DEFAULT 30,
        priority TEXT NOT NULL DEFAULT 'normal',
        -- Free text on purpose: "mornings only", "not Fridays", "after 5pm".
        -- Structured availability is a much larger feature and this is what
        -- gets written on a sticky note today.
        availability TEXT,
        notes TEXT,
        status TEXT NOT NULL DEFAULT 'waiting',
        created_by INTEGER,
        created_at TEXT NOT NULL,
        resolved_at TEXT,
        FOREIGN KEY (patient_id) REFERENCES patients(id)
      );

      CREATE TABLE IF NOT EXISTS patient_reminders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        patient_id INTEGER NOT NULL,
        type TEXT NOT NULL DEFAULT 'other',
        title TEXT NOT NULL,
        due_date TEXT NOT NULL,
        due_time TEXT,
        priority TEXT NOT NULL DEFAULT 'normal',
        status TEXT NOT NULL DEFAULT 'pending',
        notes TEXT,
        created_by INTEGER,
        created_at TEXT NOT NULL,
        completed_at TEXT,
        FOREIGN KEY (patient_id) REFERENCES patients(id)
      );

      -- The insurance companies the clinic deals with.
      --
      -- The insurer used to be free text on each patient, so "BlueCare", "Blue
      -- Care" and "bluecare" were three companies, none of which could be
      -- listed, totalled, or chased. A claim is owed by a company, and a
      -- company needs an identity to be owed anything.
      CREATE TABLE IF NOT EXISTS insurers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL UNIQUE,
        contact_person TEXT,
        phone TEXT,
        email TEXT,
        address TEXT,
        default_coverage_percent REAL DEFAULT 0,
        notes TEXT,
        is_active INTEGER DEFAULT 1,
        created_at TEXT
      );

      -- What each lab charges for each kind of work. Prices are per lab: two
      -- labs quote differently for the same crown, and typing the figure in by
      -- hand on every request is how a request goes out priced from memory.
      CREATE TABLE IF NOT EXISTS lab_prices (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        lab_id INTEGER NOT NULL,
        request_type TEXT NOT NULL,
        price REAL NOT NULL DEFAULT 0,
        created_at TEXT,
        UNIQUE (lab_id, request_type),
        FOREIGN KEY (lab_id) REFERENCES labs(id)
      );

      -- Every attempt to reach a patient about a booking. The clinic confirms
      -- by phone and WhatsApp by hand, so the app cannot know an attempt
      -- happened unless someone records it -- and without that record the desk
      -- either rings the same person twice or skips them assuming a colleague
      -- did it. Kept as a log rather than a flag so "never picks up" is a
      -- visible pattern rather than folklore.
      CREATE TABLE IF NOT EXISTS contact_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        patient_id INTEGER NOT NULL,
        appointment_id INTEGER,
        channel TEXT NOT NULL,
        outcome TEXT NOT NULL,
        notes TEXT,
        created_by INTEGER,
        created_at TEXT NOT NULL,
        FOREIGN KEY (patient_id) REFERENCES patients(id),
        FOREIGN KEY (appointment_id) REFERENCES appointments(id)
      );

      -- Every invoice and receipt the clinic has ever handed out.
      --
      -- The invoice number used to be the last eight digits of the clock, made
      -- up at the moment of printing and stored nowhere. Printing the same
      -- invoice twice produced two different numbers, and a patient ringing up
      -- to quote one had nothing that could be looked up. A tax invoice is also
      -- generally required to carry a unique number from an unbroken sequence,
      -- which a timestamp is not.
      --
      -- Issuing is therefore a recorded event rather than a formatting detail:
      -- the number is allocated once, kept, and handed back on every reprint of
      -- the same document.
      CREATE TABLE IF NOT EXISTS issued_documents (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        kind TEXT NOT NULL,
        number TEXT NOT NULL UNIQUE,
        -- Kept apart from the formatted number so the sequence can be audited
        -- for gaps without parsing strings.
        seq INTEGER NOT NULL,
        year INTEGER NOT NULL,
        patient_id INTEGER,
        -- The charges this invoice covers, as a sorted JSON array. Sorted so
        -- that asking for the same invoice again matches regardless of the
        -- order the rows arrived in.
        billing_ids TEXT,
        -- The single payment a receipt acknowledges.
        payment_id INTEGER,
        total REAL,
        issued_by INTEGER,
        issued_at TEXT NOT NULL,
        FOREIGN KEY (patient_id) REFERENCES patients(id),
        FOREIGN KEY (payment_id) REFERENCES payments(id)
      );
    `);

    // Backup database before running migrations (only when DB already exists)
    if (fs.existsSync(dbPath)) {
      try {
        const backupPath = path.join(dataPath, `database.backup.${Date.now()}.db`);
        fs.copyFileSync(dbPath, backupPath);
        // Keep only the 3 most recent backups to avoid disk bloat
        const backups = fs
          .readdirSync(dataPath)
          .filter((f) => f.startsWith('database.backup.') && f.endsWith('.db'))
          .sort()
          .reverse();
        backups.slice(3).forEach((f) => {
          try {
            fs.unlinkSync(path.join(dataPath, f));
          } catch {}
        });
      } catch (e) {
        console.warn('[Database] Could not create pre-migration backup:', e.message);
      }
    }

    // Run migrations
    // Migrations run in a transaction: they were a bare sequence of ALTER
    // TABLEs, so a failure part way through left the database half-migrated
    // with only the pre-migration backup to fall back on. SQLite can roll back
    // DDL, so either all of them land or none do.
    //
    // The pragma cannot be changed inside a transaction, and a schema change
    // under enforcement can trip on rows that were legal before, so it is
    // lifted for the duration and restored afterwards.
    db.pragma('foreign_keys = OFF');
    try {
      db.transaction(() => {
        migrateSchema();
        recordSchemaVersion();
      })();
    } finally {
      db.pragma('foreign_keys = ON');
    }

    createIndexes();
    reportForeignKeyViolations();

    // Seed initial data if empty
    // No sample patients. A clinic's list starts empty — three invented
    // people with invented allergies and balances is not a helpful default
    // when the next name typed in is a real one.
    seedExpenseCategories();
    seedDefaultUser();

    console.log('[Database] Initialized successfully at:', dbPath);
    return true;
  } catch (error) {
    console.error('[Database] Initialization failed:', error.message);
    return false;
  }
}

/**
 * Indexes. The schema had none at all, so every lookup by patient_id, every
 * day's appointment list and every audit-log page was a full table scan.
 * These also matter for foreign key enforcement: without an index on the child
 * side, deleting a parent row scans the whole child table.
 *
 * Cheap and idempotent, so this runs on every start.
 */
function createIndexes() {
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_billing_patient           ON billing(patient_id);
    CREATE INDEX IF NOT EXISTS idx_billing_service_date      ON billing(service_date);
    -- Both directions of the treatment/charge link: production groups charges
    -- by their step, and completing a step asks whether it has been billed.
    CREATE INDEX IF NOT EXISTS idx_billing_treatment_plan    ON billing(treatment_plan_id);
    CREATE INDEX IF NOT EXISTS idx_appointments_date         ON appointments(appointment_date);
    CREATE INDEX IF NOT EXISTS idx_appointments_patient      ON appointments(patient_id);
    CREATE INDEX IF NOT EXISTS idx_appointments_series       ON appointments(series_id);
    CREATE INDEX IF NOT EXISTS idx_treatment_plans_patient   ON treatment_plans(patient_id);
    CREATE INDEX IF NOT EXISTS idx_prescriptions_patient     ON prescriptions(patient_id);
    CREATE INDEX IF NOT EXISTS idx_patient_notes_patient     ON patient_notes(patient_id);
    CREATE INDEX IF NOT EXISTS idx_patient_images_patient    ON patient_images(patient_id);
    CREATE INDEX IF NOT EXISTS idx_patient_instr_patient     ON patient_instructions(patient_id);
    CREATE INDEX IF NOT EXISTS idx_patient_reminders_patient ON patient_reminders(patient_id);
    CREATE INDEX IF NOT EXISTS idx_patient_reminders_status  ON patient_reminders(status);
    CREATE INDEX IF NOT EXISTS idx_lab_requests_patient      ON lab_requests(patient_id);
    CREATE INDEX IF NOT EXISTS idx_lab_requests_lab          ON lab_requests(lab_id);
    CREATE INDEX IF NOT EXISTS idx_lab_requests_status       ON lab_requests(status);
    CREATE INDEX IF NOT EXISTS idx_waitlist_status           ON waitlist(status);
    CREATE INDEX IF NOT EXISTS idx_quotes_patient            ON quotes(patient_id);
    CREATE INDEX IF NOT EXISTS idx_gum_exams_patient         ON gum_exams(patient_id);
    CREATE INDEX IF NOT EXISTS idx_payouts_month             ON dentist_payouts(month);
    CREATE INDEX IF NOT EXISTS idx_consent_patient           ON consent_forms(patient_id);
    CREATE INDEX IF NOT EXISTS idx_payment_plans_patient     ON payment_plans(patient_id);
    CREATE INDEX IF NOT EXISTS idx_payment_plans_billing     ON payment_plans(billing_id);
    CREATE INDEX IF NOT EXISTS idx_payment_inst_plan         ON payment_installments(plan_id);
    CREATE INDEX IF NOT EXISTS idx_expenses_date             ON expenses(expense_date);
    CREATE INDEX IF NOT EXISTS idx_expenses_inventory        ON expenses(inventory_id);
    CREATE INDEX IF NOT EXISTS idx_activity_log_timestamp    ON activity_log(timestamp);
    CREATE INDEX IF NOT EXISTS idx_activity_log_user         ON activity_log(user_id);
    CREATE INDEX IF NOT EXISTS idx_contact_log_appointment   ON contact_log(appointment_id);
    CREATE INDEX IF NOT EXISTS idx_contact_log_patient       ON contact_log(patient_id);
    CREATE INDEX IF NOT EXISTS idx_issued_docs_patient       ON issued_documents(patient_id);
    CREATE INDEX IF NOT EXISTS idx_issued_docs_payment       ON issued_documents(payment_id);
    -- Allocating the next number reads the highest seq for the kind and year.
    CREATE INDEX IF NOT EXISTS idx_issued_docs_sequence      ON issued_documents(kind, year, seq);
  `);
}

/**
 * Reports rows whose parent no longer exists — orphans created while foreign
 * keys were unenforced. They are logged, not deleted: unreachable clinical and
 * financial records are not ours to discard silently. Enabling enforcement
 * does not validate existing rows, so these stay harmless until someone
 * decides what to do with them.
 */
function reportForeignKeyViolations() {
  try {
    const violations = db.pragma('foreign_key_check');
    if (violations.length > 0) {
      const bySource = {};
      violations.forEach((v) => {
        bySource[v.table] = (bySource[v.table] || 0) + 1;
      });
      console.warn(
        '[Database] Pre-existing orphan rows (foreign keys were previously unenforced):',
        Object.entries(bySource)
          .map(([t, n]) => `${t}=${n}`)
          .join(', ')
      );
    }
    return violations.length;
  } catch (e) {
    console.warn('[Database] foreign_key_check failed:', e.message);
    return 0;
  }
}

// The applied-migration marker. Deliberately a record rather than a gate:
// migrateSchema() is idempotent and inspects the live schema, so it does not
// need a version to decide what to run. This exists so a support question
// ("what shipped against this database?") has an answer.
const SCHEMA_VERSION = 1;

function recordSchemaVersion() {
  setSetting('schema_version', String(SCHEMA_VERSION));
  setSetting('schema_migrated_at', new Date().toISOString());
}

function getSchemaVersion() {
  const stored = getSetting('schema_version');
  return stored === null ? null : Number(stored);
}

function migrateSchema() {
  // Whitelist of valid table names to prevent SQL injection
  const VALID_TABLES = [
    'patients',
    'dental_charts',
    'treatment_plans',
    'prescriptions',
    'patient_notes',
    'billing',
    'payments',
    'patient_images',
    'appointments',
    'procedure_templates',
    'inventory',
    'expense_categories',
    'expenses',
    'labs',
    'lab_requests',
    'users',
    'providers',
    'payment_plans',
    'payment_installments',
    'consent_forms',
    'waitlist',
    'patient_reminders',
    'contact_log',
    'patient_instructions',
    'remembered_devices',
    'server_sessions',
    'activity_log',
    'settings',
    'issued_documents',
  ];

  const columnExists = (tableName, columnName) => {
    // Validate tableName against whitelist to prevent SQL injection
    if (!VALID_TABLES.includes(tableName)) {
      // Not a caller's mistake to survive: saying "no such column" makes the
      // migration add it again on the next launch, and SQLite rejects the
      // duplicate. Better to fail loudly here than to break every future start.
      throw new Error(
        `[Database] migrateSchema: '${tableName}' is missing from VALID_TABLES — add it there.`
      );
    }
    const tableInfo = db.prepare(`PRAGMA table_info(${tableName})`).all();
    return tableInfo.some((col) => col.name === columnName);
  };

  // Migrate treatment_plans table
  const treatmentPlanColumns = [
    { name: 'type', type: 'TEXT' },
    { name: 'step_order', type: 'INTEGER' },
    { name: 'phase_name', type: 'TEXT' },
    { name: 'teeth', type: 'TEXT' },
    { name: 'date_performed', type: 'TEXT' },
    { name: 'created_at', type: 'TEXT' },
  ];

  treatmentPlanColumns.forEach(({ name, type }) => {
    if (!columnExists('treatment_plans', name)) {
      db.prepare(`ALTER TABLE treatment_plans ADD COLUMN ${name} ${type}`).run();
    }
  });

  if (!columnExists('prescriptions', 'created_at')) {
    db.prepare('ALTER TABLE prescriptions ADD COLUMN created_at TEXT').run();
  }

  if (!columnExists('billing', 'paid_amount')) {
    db.prepare('ALTER TABLE billing ADD COLUMN paid_amount REAL DEFAULT 0').run();
  }

  if (!columnExists('patients', 'patient_code')) {
    db.prepare('ALTER TABLE patients ADD COLUMN patient_code TEXT UNIQUE').run();
    const patientsWithoutCode = db
      .prepare('SELECT id FROM patients WHERE patient_code IS NULL ORDER BY id')
      .all();
    patientsWithoutCode.forEach((patient, index) => {
      const code = `PT-${String(index + 1).padStart(4, '0')}`;
      db.prepare('UPDATE patients SET patient_code = ? WHERE id = ?').run(code, patient.id);
    });
  }

  // Add tags column to patients table
  if (!columnExists('patients', 'tags')) {
    db.prepare('ALTER TABLE patients ADD COLUMN tags TEXT').run();
  }

  // Add avatar_path column to patients table
  if (!columnExists('patients', 'avatar_path')) {
    db.prepare('ALTER TABLE patients ADD COLUMN avatar_path TEXT').run();
  }

  // Add insurance fields to patients table
  if (!columnExists('patients', 'insurer_name')) {
    db.prepare('ALTER TABLE patients ADD COLUMN insurer_name TEXT').run();
  }
  if (!columnExists('patients', 'policy_number')) {
    db.prepare('ALTER TABLE patients ADD COLUMN policy_number TEXT').run();
  }
  if (!columnExists('patients', 'coverage_percent')) {
    db.prepare('ALTER TABLE patients ADD COLUMN coverage_percent REAL DEFAULT 0').run();
  }

  // Allergies and medical alerts live in their own columns so they can be shown
  // as a banner. Buried in the medical_history paragraph they are easy to miss
  // at the moment they matter — prescribing, or injecting anaesthetic.
  if (!columnExists('patients', 'allergies')) {
    db.prepare('ALTER TABLE patients ADD COLUMN allergies TEXT').run();
  }
  if (!columnExists('patients', 'medical_alerts')) {
    db.prepare('ALTER TABLE patients ADD COLUMN medical_alerts TEXT').run();
  }

  // Insurance claim tracking. The app already recorded how a bill splits
  // between insurer and patient, but nothing said whether the insurer had
  // actually been asked, or had paid — so the money owed by insurers was
  // invisible.
  if (!columnExists('billing', 'claim_status')) {
    db.prepare("ALTER TABLE billing ADD COLUMN claim_status TEXT DEFAULT 'none'").run();
  }
  if (!columnExists('billing', 'claim_reference')) {
    db.prepare('ALTER TABLE billing ADD COLUMN claim_reference TEXT').run();
  }
  if (!columnExists('billing', 'claim_submitted_at')) {
    db.prepare('ALTER TABLE billing ADD COLUMN claim_submitted_at TEXT').run();
  }
  if (!columnExists('billing', 'claim_settled_at')) {
    db.prepare('ALTER TABLE billing ADD COLUMN claim_settled_at TEXT').run();
  }
  if (!columnExists('billing', 'claim_paid_amount')) {
    db.prepare('ALTER TABLE billing ADD COLUMN claim_paid_amount REAL DEFAULT 0').run();
  }
  if (!columnExists('billing', 'claim_notes')) {
    db.prepare('ALTER TABLE billing ADD COLUMN claim_notes TEXT').run();
  }

  // How often this patient should be called back. NULL means "use the clinic
  // default", so changing the default later moves everyone who never had a
  // specific interval set.
  if (!columnExists('patients', 'recall_interval_months')) {
    db.prepare('ALTER TABLE patients ADD COLUMN recall_interval_months INTEGER').run();
  }

  // Arrival tracking. A booking used to jump straight from 'scheduled' to
  // 'completed', so nothing on screen answered "who is in the waiting room,
  // and how long have they been there?".
  if (!columnExists('appointments', 'checked_in_at')) {
    db.prepare('ALTER TABLE appointments ADD COLUMN checked_in_at TEXT').run();
  }
  if (!columnExists('appointments', 'seated_at')) {
    db.prepare('ALTER TABLE appointments ADD COLUMN seated_at TEXT').run();
  }

  // Add series_id column to appointments for recurring appointments
  if (!columnExists('appointments', 'series_id')) {
    db.prepare('ALTER TABLE appointments ADD COLUMN series_id TEXT').run();
  }

  // Add provider_id column to appointments for multi-provider support
  if (!columnExists('appointments', 'provider_id')) {
    db.prepare('ALTER TABLE appointments ADD COLUMN provider_id INTEGER').run();
  }

  // Add chart_condition column to procedure_templates
  if (!columnExists('procedure_templates', 'chart_condition')) {
    db.prepare('ALTER TABLE procedure_templates ADD COLUMN chart_condition TEXT').run();
  }

  // Add procedure fields to appointments table
  if (!columnExists('appointments', 'procedure_code')) {
    db.prepare('ALTER TABLE appointments ADD COLUMN procedure_code TEXT').run();
  }
  if (!columnExists('appointments', 'procedure_name')) {
    db.prepare('ALTER TABLE appointments ADD COLUMN procedure_name TEXT').run();
  }
  // procedure_cost is retired and deliberately not dropped.
  //
  // A booking used to carry an estimated cost, copied from the procedure's
  // price and shown around the app as "Est. £350". It went stale the moment
  // prices changed, and it pre-filled the charge box on completion with a
  // figure nobody had agreed. Charging is billing's job; the app no longer
  // reads or writes this column anywhere.
  //
  // The column stays because clinics already have figures in it and dropping
  // it would destroy them for no gain. Nothing should start using it again —
  // if that ever looks tempting, the answer is the price list.
  if (!columnExists('appointments', 'procedure_cost')) {
    db.prepare('ALTER TABLE appointments ADD COLUMN procedure_cost REAL DEFAULT 0').run();
  }

  // Migrate: add extended billing columns
  if (!columnExists('billing', 'discount')) {
    db.prepare('ALTER TABLE billing ADD COLUMN discount REAL DEFAULT 0').run();
  }
  if (!columnExists('billing', 'insurance_portion')) {
    db.prepare('ALTER TABLE billing ADD COLUMN insurance_portion REAL DEFAULT 0').run();
  }
  if (!columnExists('billing', 'patient_portion')) {
    db.prepare('ALTER TABLE billing ADD COLUMN patient_portion REAL DEFAULT 0').run();
  }
  if (!columnExists('billing', 'category')) {
    db.prepare('ALTER TABLE billing ADD COLUMN category TEXT').run();
  }
  if (!columnExists('billing', 'notes')) {
    db.prepare('ALTER TABLE billing ADD COLUMN notes TEXT').run();
  }
  if (!columnExists('billing', 'service_date')) {
    db.prepare('ALTER TABLE billing ADD COLUMN service_date TEXT').run();
    // Back-fill from created_at date for existing rows
    db.prepare(
      'UPDATE billing SET service_date = substr(created_at, 1, 10) WHERE service_date IS NULL'
    ).run();
  }
  if (!columnExists('billing', 'due_date')) {
    db.prepare('ALTER TABLE billing ADD COLUMN due_date TEXT').run();
  }

  // Migrate: rename legacy roles (dentist → provider, staff → receptionist)
  db.prepare("UPDATE users SET role = 'provider' WHERE role = 'dentist'").run();
  db.prepare("UPDATE users SET role = 'receptionist' WHERE role = 'staff'").run();

  // Migrate: hash any plain-text passwords (bcrypt hashes start with $2b$)
  const usersWithPlainText = db
    .prepare(
      "SELECT id, password FROM users WHERE password NOT LIKE '$2b$%' AND password NOT LIKE '$2a$%'"
    )
    .all();
  const hashStmt = db.prepare('UPDATE users SET password = ? WHERE id = ?');
  usersWithPlainText.forEach((u) => {
    const hash = bcrypt.hashSync(u.password, BCRYPT_ROUNDS);
    hashStmt.run(hash, u.id);
  });

  // Migrate: add must_change_password column
  const userTableInfo = db.prepare('PRAGMA table_info(users)').all();
  if (!userTableInfo.some((col) => col.name === 'must_change_password')) {
    db.prepare('ALTER TABLE users ADD COLUMN must_change_password INTEGER DEFAULT 0').run();
    // Mark existing seeded admin to force a password change on first login
    db.prepare(
      "UPDATE users SET must_change_password = 1 WHERE username = 'admin' AND name = 'Administrator'"
    ).run();
  }

  // Migrate: add confirmed column to appointments
  if (!columnExists('appointments', 'confirmed')) {
    db.prepare('ALTER TABLE appointments ADD COLUMN confirmed INTEGER DEFAULT 0').run();
  }

  // Migrate: add procedure-specific note fields to patient_notes
  if (!columnExists('patient_notes', 'procedure_code')) {
    db.prepare('ALTER TABLE patient_notes ADD COLUMN procedure_code TEXT').run();
  }
  if (!columnExists('patient_notes', 'structured_data')) {
    db.prepare('ALTER TABLE patient_notes ADD COLUMN structured_data TEXT').run();
  }

  // Point patients and charges at a real company rather than a typed name.
  if (!columnExists('patients', 'insurer_id')) {
    db.prepare('ALTER TABLE patients ADD COLUMN insurer_id INTEGER').run();
  }
  // On the charge as well as the patient: a patient can change insurer, and a
  // claim is owed by whoever was covering them when the work was done.
  if (!columnExists('billing', 'insurer_id')) {
    db.prepare('ALTER TABLE billing ADD COLUMN insurer_id INTEGER').run();
  }

  // A prescription is one piece of paper that may list several medications.
  // Each medication was stored as its own unrelated row, so the four things
  // written in one sitting came back as four prescriptions, and printing them
  // as one sheet meant hand-picking them from the list every time. This ties a
  // sitting together.
  //
  // Rows written before this get a group of their own, so an old prescription
  // stays exactly one prescription rather than merging with its neighbours.
  if (!columnExists('lab_requests', 'shade_map')) {
    db.prepare('ALTER TABLE lab_requests ADD COLUMN shade_map TEXT').run();
  }

  if (!columnExists('prescriptions', 'prescription_group')) {
    db.prepare('ALTER TABLE prescriptions ADD COLUMN prescription_group TEXT').run();
    db.prepare(
      "UPDATE prescriptions SET prescription_group = 'legacy-' || id WHERE prescription_group IS NULL"
    ).run();
  }

  // Turn the names already typed into companies, once. Trimmed and matched
  // case-insensitively so "BlueCare" and "blue care" become one, and each
  // patient is pointed at the row for theirs. Their coverage percentage seeds
  // the company default, which is the best guess available.
  const looseNames = db
    .prepare(
      `SELECT insurer_name AS name, MAX(COALESCE(coverage_percent, 0)) AS pct
       FROM patients
       WHERE insurer_id IS NULL AND insurer_name IS NOT NULL AND TRIM(insurer_name) != ''
       GROUP BY LOWER(TRIM(insurer_name))`
    )
    .all();
  for (const row of looseNames) {
    const name = String(row.name).trim();
    db.prepare(
      `INSERT INTO insurers (name, default_coverage_percent, is_active, created_at)
       VALUES (?, ?, 1, ?)
       ON CONFLICT (name) DO NOTHING`
    ).run(name, row.pct || 0, new Date().toISOString());
    db.prepare(
      `UPDATE patients SET insurer_id = (SELECT id FROM insurers WHERE LOWER(name) = LOWER(?))
       WHERE insurer_id IS NULL AND LOWER(TRIM(insurer_name)) = LOWER(?)`
    ).run(name, name);
  }

  // Existing charges belong to whoever their patient is insured with.
  db.prepare(
    `UPDATE billing SET insurer_id = (
       SELECT insurer_id FROM patients WHERE patients.id = billing.patient_id
     )
     WHERE insurer_id IS NULL AND COALESCE(insurance_portion, 0) > 0`
  ).run();

  // The app no longer ships a procedure list; a clinic builds its own. Clear
  // the 163 standard codes once from any database that was given them, leaving
  // anything the clinic added. Treatments already recorded keep their own copy
  // of the code, name and cost, so history is unaffected.
  if (getSetting('built_in_procedures_removed') !== '1') {
    const removed = db
      .prepare('DELETE FROM procedure_templates WHERE is_custom = 0 OR is_custom IS NULL')
      .run().changes;
    setSetting('built_in_procedures_removed', '1');
    if (removed > 0) {
      console.log(`[Database] Removed ${removed} built-in procedure templates`);
    }
  }

  // Cancelling a bill, without destroying the record of it. A charge raised in
  // error, or for work that did not happen, should stop counting — but a
  // clinic's financial history is not something to delete, and "where did that
  // invoice go" needs an answer.
  if (!columnExists('billing', 'voided_at')) {
    db.prepare('ALTER TABLE billing ADD COLUMN voided_at TEXT').run();
    db.prepare('ALTER TABLE billing ADD COLUMN voided_by INTEGER').run();
    db.prepare('ALTER TABLE billing ADD COLUMN void_reason TEXT').run();
  }

  // Which treatment a charge came from.
  //
  // Completing a step already created a charge, but nothing recorded the link,
  // so the clinic kept two independent sets of money figures: Reports totalled
  // `treatment_plans.cost` and called it production, while every other screen
  // totalled the `billing` table. Edit the charge afterwards — a discount, a
  // correction, a void — and production still showed the original estimate,
  // with no way to explain the gap or even to see it.
  //
  // With the link, production is derived from what was actually billed, and
  // "planned but never billed" becomes a list rather than an invisible
  // discrepancy. It also makes a step that has already been billed
  // recognisable, which is what stops a second charge appearing when a step is
  // completed twice.
  if (!columnExists('billing', 'treatment_plan_id')) {
    db.prepare('ALTER TABLE billing ADD COLUMN treatment_plan_id INTEGER').run();
  }

  // Which of a multi-tooth step's teeth are done.
  //
  // The renderer has always written this and read it back in three places, and
  // no such column existed — addTreatmentPlan and updateTreatmentPlan both had
  // hand-written column lists that did not mention it, so every write was
  // silently dropped. Complete two teeth of a four-tooth step, reload, and the
  // app had forgotten which two: the step said "in progress" and offered all
  // four again. Both functions now build their columns from the live schema,
  // which is why that class of bug cannot come back.
  if (!columnExists('treatment_plans', 'teeth_status')) {
    db.prepare('ALTER TABLE treatment_plans ADD COLUMN teeth_status TEXT').run();
  }

  // The last trace of a balance that used to be stored on the patient.
  //
  // What a patient owes has been derived from their charges for a long time
  // (see getPatients), but the column stayed behind, still being written as 0
  // by two screens and read by nothing. It was a loaded gun: the next person to
  // write an export or a query would find a column called `balance`, use it,
  // and report every patient as owing nothing — a mistake Reports had already
  // made once. Removing it now, while no clinic has real data in this table,
  // costs nothing.
  if (columnExists('patients', 'balance')) {
    db.prepare('ALTER TABLE patients DROP COLUMN balance').run();
  }

  // A refund is not a mistake. The payment happened and the money went back:
  // both are true, and erasing the first to represent the second loses the fact
  // that the patient ever paid.
  if (!columnExists('payments', 'kind')) {
    db.prepare("ALTER TABLE payments ADD COLUMN kind TEXT NOT NULL DEFAULT 'payment'").run();
    db.prepare('ALTER TABLE payments ADD COLUMN refund_of INTEGER').run();
  }

  // Delivered had no date, unlike sent and received, so "when did that go back
  // to the patient" was unanswerable.
  if (!columnExists('lab_requests', 'delivered_date')) {
    db.prepare('ALTER TABLE lab_requests ADD COLUMN delivered_date TEXT').run();
    // Anything already delivered is dated when it came back, the best figure
    // available, rather than left blank or stamped with today.
    db.prepare(
      "UPDATE lab_requests SET delivered_date = received_date WHERE status = 'delivered'"
    ).run();
  }

  // The six-state dropdown offered "in progress" and "ready", which nobody
  // updated because the lab is the only one who knows and they do not use this
  // app. Both mean the same thing here: it is with the lab.
  db.prepare(
    "UPDATE lab_requests SET status = 'sent' WHERE status IN ('in_progress', 'ready')"
  ).run();

  // Who a payment came from. The patient's balance and the insurer's are two
  // different debts, and without this every payment reduced the same single
  // pot — so an insurer settling a claim appeared to pay off the patient.
  if (!columnExists('payments', 'payer')) {
    db.prepare("ALTER TABLE payments ADD COLUMN payer TEXT NOT NULL DEFAULT 'patient'").run();
    // Everything recorded before this was money over the counter, except where
    // the method says otherwise.
    db.prepare("UPDATE payments SET payer = 'insurer' WHERE method = 'insurance'").run();
  }

  // An instalment marked paid now records real money, and this is the link back
  // to the payment row it created — so deleting that payment can put the
  // instalment back to pending instead of leaving the two views disagreeing.
  if (!columnExists('payment_installments', 'payment_id')) {
    db.prepare('ALTER TABLE payment_installments ADD COLUMN payment_id INTEGER').run();
  }

  // When a patient joined the practice.
  //
  // Nothing recorded this before, so the Monthly Summary's "New Patients"
  // counted anyone whose *last visit* fell in the period — every returning
  // patient, in other words, which in a settled clinic is several times the
  // real figure and rises as the practice grows.
  if (!columnExists('patients', 'registered_at')) {
    db.prepare('ALTER TABLE patients ADD COLUMN registered_at TEXT').run();
  }
  // Every start, not just the one that adds the column: it only touches rows
  // with no date, so it is cheap, and it repairs the blanks an earlier version
  // of this wrote before the empty-string bug was found.
  backfillRegisteredAt();

  // Archiving replaces deletion for patients: clinical and financial records
  // should not vanish because somebody clicked the wrong row.
  if (!columnExists('patients', 'archived_at')) {
    db.prepare('ALTER TABLE patients ADD COLUMN archived_at TEXT').run();
  }

  // Migrate: give every already-paid bill a payment record, so the new
  // payments table is the whole truth rather than only covering what happens
  // from now on. The date is the best one available — when the work was done —
  // and the method is recorded as unknown rather than guessed.
  const unbacked = db
    .prepare(
      `SELECT b.id, b.patient_id, b.paid_amount, b.service_date, b.created_at
       FROM billing b
       WHERE COALESCE(b.paid_amount, 0) > 0
         AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.billing_id = b.id)`
    )
    .all();
  if (unbacked.length > 0) {
    const insert = db.prepare(
      `INSERT INTO payments
         (billing_id, patient_id, amount, paid_at, method, notes, created_at)
       VALUES (?, ?, ?, ?, 'unknown', 'Carried over from the previous balance', ?)`
    );
    const now = new Date().toISOString();
    unbacked.forEach((row) => {
      const paidAt = row.service_date || (row.created_at || now).slice(0, 10);
      insert.run(row.id, row.patient_id, row.paid_amount, paidAt, now);
    });
    console.log(`[Database] Created ${unbacked.length} payment record(s) from existing balances`);
  }

  // The photo or scan of the page a patient signed by hand.
  if (!columnExists('consent_forms', 'signed_image_id')) {
    db.prepare('ALTER TABLE consent_forms ADD COLUMN signed_image_id INTEGER').run();
  }

  // Whose work a charge was for. Nothing recorded it, so nobody could be paid
  // a share of it. Existing charges are matched where there is no doubt.
  if (!columnExists('billing', 'provider_id')) {
    db.prepare('ALTER TABLE billing ADD COLUMN provider_id INTEGER').run();
    const set = db.prepare('UPDATE billing SET provider_id = ? WHERE id = ?');
    db.prepare(`SELECT id, patient_id, ${SQL_CHARGE_DATE} AS day FROM billing`)
      .all()
      .forEach((row) => {
        const provider = dentistOnDay(row.patient_id, row.day);
        if (provider) set.run(provider, row.id);
      });
  }

  // Whose case each lab bill was for: it comes off before their percentage.
  if (!columnExists('lab_requests', 'provider_id')) {
    db.prepare('ALTER TABLE lab_requests ADD COLUMN provider_id INTEGER').run();
    const set = db.prepare('UPDATE lab_requests SET provider_id = ? WHERE id = ?');
    db.prepare('SELECT id, patient_id, substr(created_at, 1, 10) AS day FROM lab_requests')
      .all()
      .forEach((row) => {
        const provider = dentistOnDay(row.patient_id, row.day);
        if (provider) set.run(provider, row.id);
      });
  }

  // Columns may have changed; force getTableColumns() to re-read the schema.
  tableColumnsCache.clear();
}

function seedExpenseCategories() {
  const count = db.prepare('SELECT COUNT(*) as count FROM expense_categories').get().count;
  if (count > 0) return;

  const defaultCategories = [
    { name: 'Inventory Purchase', color: '#3b82f6', icon: 'Inventory2' },
    { name: 'Equipment', color: '#8b5cf6', icon: 'Build' },
    { name: 'Utilities', color: '#f59e0b', icon: 'Bolt' },
    { name: 'Rent', color: '#ef4444', icon: 'Home' },
    { name: 'Salaries', color: '#10b981', icon: 'People' },
    { name: 'Lab Fees', color: '#06b6d4', icon: 'Science' },
    { name: 'Marketing', color: '#ec4899', icon: 'Campaign' },
    { name: 'Other', color: '#64748b', icon: 'MoreHoriz' },
  ];

  const insert = db.prepare('INSERT INTO expense_categories (name, color, icon) VALUES (?, ?, ?)');

  defaultCategories.forEach((cat) => {
    insert.run(cat.name, cat.color, cat.icon);
  });
}

function seedDefaultUser() {
  const count = db.prepare('SELECT COUNT(*) as count FROM users').get().count;
  if (count > 0) return;

  const createdAt = new Date().toISOString();
  const hash = bcrypt.hashSync('admin123', BCRYPT_ROUNDS);
  db.prepare(
    `INSERT INTO users (username, password, name, email, role, must_change_password, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run('admin', hash, 'Administrator', 'admin@dentcare.com', 'admin', 1, createdAt);
}

// Returns today's date as YYYY-MM-DD in LOCAL time (not UTC).
// new Date().toISOString() returns UTC which shifts the date by -1 for UTC+ users.
function localDateStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Helper to convert string IDs to numbers
const toNumber = (value) => {
  if (typeof value === 'string') {
    const parsed = parseInt(value, 10);
    return Number.isNaN(parsed) ? value : parsed;
  }
  return value;
};

// ============================================
// Database Query Functions
// ============================================

function isDatabaseAvailable() {
  return db !== null;
}

function getDatabasePath() {
  if (!db) return 'Not initialized';
  return path.join(dataPath, 'database.db');
}

function generatePatientCode() {
  const result = db
    .prepare(
      "SELECT patient_code FROM patients WHERE patient_code LIKE 'PT-%' ORDER BY CAST(SUBSTR(patient_code, 4) AS INTEGER) DESC LIMIT 1"
    )
    .get();

  if (result && result.patient_code) {
    const match = result.patient_code.match(/PT-(\d+)/);
    if (match) {
      const nextNum = parseInt(match[1], 10) + 1;
      return `PT-${String(nextNum).padStart(4, '0')}`;
    }
  }
  return 'PT-0001';
}

function findDuplicatePatients(firstName, lastName, phone) {
  const nameLower = `${firstName || ''} ${lastName || ''}`.trim().toLowerCase();
  const candidates = db.prepare('SELECT * FROM patients WHERE archived_at IS NULL').all();
  return candidates.filter((p) => {
    const pName = `${p.first_name || ''} ${p.last_name || ''}`.trim().toLowerCase();
    const nameMatch = pName === nameLower;
    const phoneMatch = phone && p.phone && p.phone.replace(/\D/g, '') === phone.replace(/\D/g, '');
    return nameMatch || phoneMatch;
  });
}

// patients.balance is written only at INSERT and never recomputed, so it has
// been 0 for every patient created through the UI while the "£X due" chip, the
// has-balance filter, the balance sort and the CSV export all read it. The
// real figure is derived from billing instead and exposed as
// `outstanding_balance`; the stored column is left in place but is no longer
// read or written (see collectPatientFields).
//
// One grouped pass over billing rather than a correlated subquery per row.
// Archived patients are hidden from every working list and search, but their
// records — appointments, billing, notes, charts — are untouched and still
// reachable by opening the patient directly.
function getPatients() {
  return db
    .prepare(
      `SELECT patients.*, COALESCE(owed.total, 0) AS outstanding_balance
       FROM patients
       LEFT JOIN (
         SELECT patient_id, SUM(${SQL_OUTSTANDING}) AS total
         FROM billing WHERE voided_at IS NULL GROUP BY patient_id
       ) AS owed ON owed.patient_id = patients.id
       WHERE patients.archived_at IS NULL
       ORDER BY patients.last_name`
    )
    .all();
}

function getPatientById(id) {
  return (
    db
      .prepare(
        `SELECT patients.*,
              (SELECT COALESCE(SUM(${SQL_OUTSTANDING}), 0)
               FROM billing WHERE billing.patient_id = patients.id
                 AND billing.voided_at IS NULL) AS outstanding_balance
       FROM patients WHERE patients.id = ?`
      )
      // null rather than undefined for a missing row, matching getUserById and
      // the rest of the single-row readers.
      .get(toNumber(id)) || null
  );
}

// Column lists are read from the live schema rather than hardcoded. The
// previous fixed lists were never updated when migrations added columns, so
// those values were silently dropped on every write. Deriving them means that
// cannot happen again — for any of these tables.
const WRITABLE_TABLES = [
  'patients',
  'appointments',
  'billing',
  'waitlist',
  'consent_forms',
  'providers',
  'insurers',
  // Added after teeth_status was lost on every write: the column existed
  // nowhere and neither hand-written list mentioned it, so per-tooth progress
  // was silently discarded.
  'treatment_plans',
  // Written by importBackupData.
  'prescriptions',
  'patient_images',
  'payments',
  'dental_charts',
  'procedure_templates',
];
const tableColumnsCache = new Map();

function getTableColumns(table) {
  if (!WRITABLE_TABLES.includes(table)) {
    throw new Error(`Refusing to build SQL for unknown table: ${table}`);
  }
  if (!tableColumnsCache.has(table)) {
    tableColumnsCache.set(
      table,
      db
        .prepare(`PRAGMA table_info(${table})`)
        .all()
        .filter((col) => col.name !== 'id')
        .map((col) => ({
          name: col.name,
          numeric: /INT|REAL|NUMERIC|DECIMAL|DOUB|FLOA/i.test(col.type || ''),
        }))
    );
  }
  return tableColumnsCache.get(table);
}

// SQLite binds only null, numbers, strings, buffers and bigints. Arrays and
// objects (tags) are stored as JSON. An empty string in a numeric column
// becomes null rather than being coerced to 0.
function normaliseValue(col, value) {
  if (value === null || value === undefined) return null;
  if (col.numeric) {
    if (value === '') return null;
    const num = Number(value);
    return Number.isFinite(num) ? num : null;
  }
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value === 'object') return JSON.stringify(value);
  return value;
}

// Collects only the columns the caller actually supplied. Keys that are not
// columns are ignored, so a whole row carrying joined or derived fields can be
// passed in safely; `undefined` means "leave alone", while an explicit null or
// empty string still clears the column.
function collectFields(table, source, exclude = []) {
  const columns = [];
  const values = [];
  for (const col of getTableColumns(table)) {
    if (exclude.includes(col.name)) continue;
    if (!Object.prototype.hasOwnProperty.call(source, col.name)) continue;
    if (source[col.name] === undefined) continue;
    columns.push(col.name);
    values.push(normaliseValue(col, source[col.name]));
  }
  return { columns, values };
}

// `registered_at` is set once, when the patient is first added — an edit
// screen posts the whole patient object back, so leaving it writable would let
// a stray value overwrite the joining date.
//
// `balance` no longer needs excluding: the column is gone, and collectFields
// only writes columns that exist, so the screens still sending `balance: 0`
// are harmless until they are tidied up.
const collectPatientFields = (source) => collectFields('patients', source, ['registered_at']);

function addPatient(patient) {
  if (!patient || typeof patient !== 'object') {
    throw new Error('Invalid patient data');
  }
  const { columns, values } = collectPatientFields({
    ...patient,
    patient_code: patient.patient_code || generatePatientCode(),
  });
  // Stamped here rather than left to the caller, so every route that creates a
  // patient — the form, the CSV import, the appointment editor — records the
  // same thing without anyone remembering to.
  columns.push('registered_at');
  values.push(patient.registered_at || localDateStr());

  const result = db
    .prepare(
      `INSERT INTO patients (${columns.join(', ')})
       VALUES (${columns.map(() => '?').join(', ')})`
    )
    .run(...values);
  return result.lastInsertRowid;
}

/**
 * The earliest trace of a patient on the system.
 *
 * A patient record is created when someone first books or attends, so their
 * first appointment, charge, treatment or note is a sound estimate of when
 * they joined — good enough to report on, and drawn from real dates rather
 * than invented. Returns null when there is nothing on file at all, which
 * correctly means "not a new patient in any period" rather than dumping every
 * legacy record into the month the column was added.
 */
function earliestActivityFor(patientId) {
  const id = toNumber(patientId);
  // NULLIF everywhere: these columns hold '' as often as NULL, and an empty
  // string is not ignored by MIN the way NULL is — it sorts before every real
  // date and wins. A patient with a blank last_visit would take '' as their
  // joining date, which is how the first run of this filled 16 of 17 rows with
  // nothing at all.
  const row = db
    .prepare(
      `SELECT MIN(NULLIF(first_seen, '')) AS first_seen FROM (
         SELECT MIN(NULLIF(appointment_date, '')) AS first_seen FROM appointments
           WHERE patient_id = ?
         UNION ALL
         SELECT MIN(NULLIF(SUBSTR(COALESCE(NULLIF(service_date, ''), created_at), 1, 10), ''))
           FROM billing WHERE patient_id = ?
         UNION ALL
         SELECT MIN(NULLIF(SUBSTR(created_at, 1, 10), '')) FROM treatment_plans
           WHERE patient_id = ?
         UNION ALL
         SELECT MIN(NULLIF(SUBSTR(created_at, 1, 10), '')) FROM patient_notes
           WHERE patient_id = ?
         UNION ALL
         SELECT NULLIF(last_visit, '') FROM patients WHERE id = ?
       )`
    )
    .get(id, id, id, id, id);
  return row?.first_seen || null;
}

/**
 * Give every patient without a joining date the best estimate available.
 * Only fills blanks, so it is safe to run again.
 */
function backfillRegisteredAt() {
  const pending = db
    .prepare("SELECT id FROM patients WHERE registered_at IS NULL OR registered_at = ''")
    .all();
  const setDate = db.prepare('UPDATE patients SET registered_at = ? WHERE id = ?');
  let filled = 0;
  db.transaction(() => {
    for (const patient of pending) {
      const estimate = earliestActivityFor(patient.id);
      if (estimate) {
        setDate.run(estimate, patient.id);
        filled += 1;
      }
    }
  })();
  return { considered: pending.length, filled };
}

function updatePatient(id, updates) {
  if (!updates || typeof updates !== 'object') return 0;
  const { columns, values } = collectPatientFields(updates);
  if (columns.length === 0) return 0;
  const result = db
    .prepare(`UPDATE patients SET ${columns.map((col) => `${col} = ?`).join(', ')} WHERE id = ?`)
    .run(...values, toNumber(id));
  return result.changes;
}

/**
 * Archive a patient.
 *
 * Deleting used to remove the patient and eleven tables of their history
 * outright. For a clinical and financial record that is the wrong default: a
 * mis-click should not destroy a treatment history, and money owed does not
 * stop being owed because somebody tidied a list.
 *
 * Archiving hides them from every working list and search while leaving all of
 * their records intact and still reachable by opening the patient directly.
 * Permanent removal is still available, from the archive, as a separate act.
 */
function archivePatient(id) {
  const patientId = toNumber(id);
  const exists = db.prepare('SELECT id FROM patients WHERE id = ?').get(patientId);
  if (!exists) return { archived: false, notFound: true };
  db.prepare('UPDATE patients SET archived_at = ? WHERE id = ?').run(
    new Date().toISOString(),
    patientId
  );
  return { archived: true };
}

function restorePatient(id) {
  const patientId = toNumber(id);
  const result = db.prepare('UPDATE patients SET archived_at = NULL WHERE id = ?').run(patientId);
  return { restored: result.changes > 0 };
}

function getArchivedPatients() {
  return db
    .prepare(
      `SELECT patients.*, COALESCE(owed.total, 0) AS outstanding_balance
       FROM patients
       LEFT JOIN (
         SELECT patient_id, SUM(${SQL_OUTSTANDING}) AS total
         FROM billing WHERE voided_at IS NULL GROUP BY patient_id
       ) AS owed ON owed.patient_id = patients.id
       WHERE patients.archived_at IS NOT NULL
       ORDER BY patients.archived_at DESC`
    )
    .all();
}

/**
 * Permanently remove a patient and everything belonging to them.
 *
 * Irreversible, and reachable only from the archive — the ordinary delete
 * button archives instead. Rows are removed in dependency order because
 * foreign keys are enforced.
 */
/**
 * Every table holding rows that point at `target`, read from the schema.
 *
 * The delete paths used to carry a hand-written list of child tables, and a
 * list like that goes stale the moment a table is added: consent forms, the
 * waitlist and the contact log were all missing, so deleting a patient failed
 * with a foreign key error and no way for the user to tell why.
 */
function tablesReferencing(target) {
  return db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
    .all()
    .map(({ name }) => ({
      name,
      columns: db
        .prepare(`PRAGMA foreign_key_list("${name}")`)
        .all()
        .filter((fk) => fk.table === target)
        .map((fk) => fk.from),
    }))
    .filter((t) => t.columns.length > 0);
}

function deletePatient(id) {
  const patientId = toNumber(id);
  const exists = db.prepare('SELECT id FROM patients WHERE id = ?').get(patientId);
  if (!exists) return { deleted: false };
  db.transaction(() => {
    // Some of a patient's tables are parents themselves — payments hang off a
    // bill, instalments off a plan — so no single delete order is safe in
    // general. Deferring the checks to the commit means order stops mattering:
    // SQLite verifies once at the end, by which point every row that pointed at
    // this patient has gone. It applies to this transaction only.
    db.pragma('defer_foreign_keys = ON');

    // Grandchildren, which point at a bill or a plan rather than the patient.
    db.prepare(
      `DELETE FROM payments WHERE billing_id IN
         (SELECT id FROM billing WHERE patient_id = ?)`
    ).run(patientId);
    db.prepare(
      `DELETE FROM payment_installments WHERE plan_id IN
         (SELECT id FROM payment_plans WHERE patient_id = ?)`
    ).run(patientId);

    // Then everything pointing at the patient, whatever it is. Read from the
    // schema so a table added later cannot be forgotten here.
    for (const table of tablesReferencing('patients')) {
      for (const column of table.columns) {
        db.prepare(`DELETE FROM "${table.name}" WHERE "${column}" = ?`).run(patientId);
      }
    }

    db.prepare('DELETE FROM patients WHERE id = ?').run(patientId);
  })();
  return { deleted: true };
}

function getDentalChart(patientId) {
  const row = db
    .prepare('SELECT chart_data FROM dental_charts WHERE patient_id = ?')
    .get(toNumber(patientId));
  return row ? JSON.parse(row.chart_data) : null;
}

// Batch query - get all dental charts for backup
function getAllDentalCharts() {
  const rows = db
    .prepare('SELECT patient_id, chart_data FROM dental_charts ORDER BY patient_id')
    .all();
  return rows.map((row) => ({
    patient_id: row.patient_id,
    chart_data: JSON.parse(row.chart_data),
  }));
}

function upsertDentalChart(patientId, chartData) {
  const id = toNumber(patientId);
  const exists = db.prepare('SELECT patient_id FROM dental_charts WHERE patient_id = ?').get(id);
  const payload = {
    patient_id: id,
    chart_data: JSON.stringify(chartData),
    updated_at: new Date().toISOString(),
  };
  if (exists) {
    db.prepare(
      `UPDATE dental_charts SET chart_data = @chart_data, updated_at = @updated_at WHERE patient_id = @patient_id`
    ).run(payload);
  } else {
    db.prepare(
      `INSERT INTO dental_charts (patient_id, chart_data, updated_at) VALUES (@patient_id, @chart_data, @updated_at)`
    ).run(payload);
  }
}

function getTreatmentPlans(patientId) {
  return db
    .prepare('SELECT * FROM treatment_plans WHERE patient_id = ? ORDER BY id DESC')
    .all(toNumber(patientId));
}

// Batch query - get all treatment plans for backup
function getAllTreatmentPlans() {
  return db.prepare('SELECT * FROM treatment_plans ORDER BY patient_id, id DESC').all();
}

/**
 * Add a treatment plan step or a completed procedure.
 *
 * Columns come from the live schema rather than a hand-written list. The list
 * here never mentioned `teeth_status`, so per-tooth progress was dropped on
 * every write — the app remembered that a four-tooth step was "in progress"
 * and not which teeth were done.
 *
 * Returns the new row's id, which the caller needs in order to record which
 * charge the step produced.
 */
function addTreatmentPlan(patientId, plan) {
  const { columns, values } = collectFields('treatment_plans', {
    ...plan,
    patient_id: toNumber(patientId),
    created_at: new Date().toISOString(),
  });
  const result = db
    .prepare(
      `INSERT INTO treatment_plans (${columns.join(', ')})
       VALUES (${columns.map(() => '?').join(', ')})`
    )
    .run(...values);
  return result.lastInsertRowid;
}

/**
 * Update a step. Columns come from the live schema, for the same reason as
 * addTreatmentPlan above — this list was the other half of the bug that lost
 * per-tooth progress.
 *
 * Only the fields actually passed are written, so completing one tooth no
 * longer has to post the whole row back to avoid blanking the rest of it.
 */
function updateTreatmentPlan(id, plan) {
  const { columns, values } = collectFields('treatment_plans', plan, [
    'id',
    'patient_id',
    'created_at',
  ]);
  if (columns.length === 0) return;
  db.prepare(
    `UPDATE treatment_plans SET ${columns.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`
  ).run(...values, toNumber(id));
}

function deleteTreatmentPlan(id) {
  db.prepare('DELETE FROM treatment_plans WHERE id = ?').run(toNumber(id));
}

function getPrescriptions(patientId) {
  return db
    .prepare('SELECT * FROM prescriptions WHERE patient_id = ? ORDER BY id DESC')
    .all(toNumber(patientId));
}

// Batch query - get all prescriptions for backup
function getAllPrescriptions() {
  return db.prepare('SELECT * FROM prescriptions ORDER BY patient_id, id DESC').all();
}

function addPrescription(patientId, prescription) {
  const createdAt = new Date().toISOString();
  db.prepare(
    `INSERT INTO prescriptions (patient_id, medication, dosage, frequency, start_date, end_date, instructions, prescription_group, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    toNumber(patientId),
    prescription.medication,
    prescription.dosage,
    prescription.frequency,
    prescription.start_date,
    prescription.end_date,
    prescription.instructions,
    // Medications sent together share a group. One on its own still gets one,
    // so every row belongs to exactly one prescription.
    prescription.prescription_group || `rx-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt
  );
}

function updatePrescription(id, prescription) {
  db.prepare(
    `UPDATE prescriptions SET medication = ?, dosage = ?, frequency = ?, start_date = ?, end_date = ?, instructions = ? WHERE id = ?`
  ).run(
    prescription.medication,
    prescription.dosage,
    prescription.frequency,
    prescription.start_date,
    prescription.end_date,
    prescription.instructions,
    toNumber(id)
  );
}

function deletePrescription(id) {
  db.prepare('DELETE FROM prescriptions WHERE id = ?').run(toNumber(id));
}

function getBillingItems(patientId) {
  return db
    .prepare('SELECT * FROM billing WHERE patient_id = ? AND voided_at IS NULL ORDER BY id DESC')
    .all(toNumber(patientId));
}

/**
 * Whose work a charge most likely was: the one dentist who saw this patient
 * that day, or the only dentist in the clinic. Two candidates is a guess, and
 * a guess decides somebody's pay, so then it is left for a person to say.
 */
function dentistOnDay(patientId, day) {
  const seen = db
    .prepare(
      `SELECT DISTINCT provider_id FROM appointments
       WHERE patient_id = ? AND appointment_date = ? AND provider_id IS NOT NULL
         AND status NOT IN ('cancelled', 'no-show')`
    )
    .all(toNumber(patientId), day || '');
  if (seen.length === 1) return seen[0].provider_id;
  if (seen.length > 1) return null;
  const all = db.prepare('SELECT id FROM providers WHERE is_active != 0').all();
  return all.length === 1 ? all[0].id : null;
}

function addBillingItem(patientId, item) {
  // Status is derived, not taken from the caller: AppointmentEditor passed
  // 'pending', which is not in the app's unpaid/partial/paid vocabulary, so
  // the row fell through every status colour and matched no filter chip.
  //
  // Built from the live schema, like updateBillingItem below. A hand-written
  // column list here is how the insurance and discount fields were dropped when
  // they were added, and insurer_id was dropped the same way after that.
  const { columns, values } = collectFields('billing', {
    discount: 0,
    insurance_portion: 0,
    patient_portion: 0,
    ...item,
    patient_id: toNumber(patientId),
    paid_amount: 0,
    status: statusFor({ ...item, paid_amount: 0 }),
    // Derived on the way in too, so the two sides sum to the charge from the
    // very first save rather than only after the first edit.
    patient_portion:
      Number(item.insurance_portion) > 0
        ? patientShare({ ...item, paid_amount: 0 })
        : round2(netAmount({ ...item })),
    service_date: item.service_date || localDateStr(),
    // An empty choice is a choice; only a charge that says nothing is guessed.
    provider_id:
      item.provider_id === undefined
        ? dentistOnDay(patientId, item.service_date || localDateStr())
        : item.provider_id,
    created_at: new Date().toISOString(),
  });
  const result = db
    .prepare(
      `INSERT INTO billing (${columns.join(', ')})
       VALUES (${columns.map(() => '?').join(', ')})`
    )
    .run(...values);
  return result.lastInsertRowid;
}

// The column list used to be written out by hand here, which is how the
// insurance and discount fields were silently dropped when they were added.
// Read from the live schema instead, like patients and appointments.
// Columns that change what is owed, and so what the bill's status should be.
const BILLING_MONEY_COLUMNS = ['amount', 'discount', 'insurance_portion', 'patient_portion'];

function updateBillingItem(id, updates) {
  const { columns, values } = collectFields('billing', updates, ['id', 'patient_id', 'created_at']);
  if (columns.length === 0) return;
  const billingId = toNumber(id);
  return db.transaction(() => {
    db.prepare(`UPDATE billing SET ${columns.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`).run(
      ...values,
      billingId
    );
    // Status is derived from the payment rows, so editing an amount has to
    // re-derive it. It did not, which is how correcting a charge downwards to
    // what had already been paid left the bill still reading "unpaid".
    if (columns.some((c) => BILLING_MONEY_COLUMNS.includes(c))) {
      syncBillingFromPayments(billingId);
    }
  })();
}

/**
 * Record a payment against a bill.
 *
 * Each payment is its own row, carrying the date the money actually arrived
 * and how it was taken. billing.paid_amount is kept as a running cache so the
 * many existing readers keep working, but it is now recalculated as the sum of
 * the payment rows rather than added to — which is what stops repeated
 * additions drifting, and what makes a duplicate submission detectable
 * instead of invisible.
 */
function recordPayment(billingId, payment = {}) {
  const id = toNumber(billingId);
  const payer = payment.payer === 'insurer' ? 'insurer' : 'patient';
  return db.transaction(() => {
    const item = db
      .prepare(
        `SELECT id, patient_id, amount, discount, paid_amount, insurance_portion,
                patient_portion, claim_paid_amount
         FROM billing WHERE id = ?`
      )
      .get(id);
    if (!item) return { accepted: 0, status: null, notFound: true };

    // Clamped to what that payer still owes, so a double-submitted payment is
    // accepted as zero rather than pushing the bill into credit — and so an
    // insurer cannot overpay a patient's share, or the reverse.
    const owed = payer === 'insurer' ? insurerOutstanding(item) : outstanding(item);
    const accepted = round2(Math.max(0, Math.min(Number(payment.amount) || 0, owed)));

    if (accepted > 0) {
      db.prepare(
        `INSERT INTO payments
           (billing_id, patient_id, amount, paid_at, method, reference, notes, payer,
            created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        id,
        item.patient_id,
        accepted,
        payment.paid_at || localDateStr(),
        payment.method || null,
        payment.reference || null,
        payment.notes || null,
        payer,
        payment.created_by ? toNumber(payment.created_by) : null,
        new Date().toISOString()
      );
    }

    return { ...syncBillingFromPayments(id), accepted, payer };
  })();
}

/**
 * Recalculate a bill's totals from its payment rows.
 *
 * Two totals now, because there are two debts: what the patient has paid
 * towards their share, and what the insurer has paid towards theirs. Both are
 * caches derived from the payments table — claim_paid_amount used to be typed
 * in by hand on a separate screen, which is how a settled claim could move no
 * money at all.
 */
function syncBillingFromPayments(billingId) {
  const id = toNumber(billingId);
  const item = db
    .prepare(
      'SELECT amount, discount, insurance_portion, patient_portion FROM billing WHERE id = ?'
    )
    .get(id);
  if (!item) return { paid_amount: 0, claim_paid_amount: 0, status: null };

  // A refund counts against what that payer has paid, so the balance goes back
  // up by exactly what went out of the till.
  const totals = db
    .prepare(
      `SELECT
         COALESCE(SUM(CASE WHEN payer = 'insurer'
                           THEN CASE WHEN kind = 'refund' THEN -amount ELSE amount END
                           ELSE 0 END), 0) AS insurer,
         COALESCE(SUM(CASE WHEN payer = 'insurer' THEN 0
                           ELSE CASE WHEN kind = 'refund' THEN -amount ELSE amount END
                      END), 0) AS patient
       FROM payments WHERE billing_id = ?`
    )
    .get(id);

  const paid_amount = round2(totals.patient);
  const claim_paid_amount = round2(totals.insurer);
  const status = statusFor({ ...item, paid_amount });

  // Keep the stored split honest as well as the derived one. patientShare()
  // now works out the patient's side from the line value less the insurer's,
  // so the sums are right regardless - but the column is what the screens
  // print as "Billed - Pat:", and leaving it stale would show 300 beside a
  // patient who owes 700.
  const patient_portion =
    Number(item.insurance_portion) > 0 ? patientShare(item) : round2(netAmount(item));

  db.prepare(
    `UPDATE billing SET paid_amount = ?, claim_paid_amount = ?, status = ?, patient_portion = ?
     WHERE id = ?`
  ).run(paid_amount, claim_paid_amount, status, patient_portion, id);
  return { paid_amount, claim_paid_amount, status, patient_portion };
}

// ============================================
// Production: what the clinic actually billed, by procedure
// ============================================

/**
 * Money billed in a period, grouped by the procedure that produced it.
 *
 * Reports used to answer this from `treatment_plans.cost` — the estimate
 * written when the step was planned. That is a different number from what the
 * clinic charged, and nothing reconciled the two: a discount, a correction or
 * a cancelled charge moved one and not the other, so "we produced 40,000 and
 * billed 36,500" had no explanation available anywhere in the app.
 *
 * This reads the charges themselves, net of discounts and excluding anything
 * voided, and names each group from the treatment it came from. Charges with
 * no treatment behind them — a consultation typed straight into Billing — fall
 * back to their category, then to 'Other', rather than being dropped: they are
 * real production too.
 *
 * Aggregated in SQL rather than by loading every row, because this is on a
 * screen that is opened constantly and the row count only ever grows.
 *
 * @param {{start?: string, end?: string}} [range] inclusive YYYY-MM-DD bounds
 */
function getProductionByProcedure(range = {}) {
  const clauses = ['billing.voided_at IS NULL'];
  const params = [];
  if (range.start) {
    clauses.push(`${SQL_CHARGE_DATE} >= ?`);
    params.push(range.start);
  }
  if (range.end) {
    clauses.push(`${SQL_CHARGE_DATE} <= ?`);
    params.push(range.end);
  }

  // The charges are selected and dated before the join, not after it. Both
  // tables have a `created_at`, and SQL_CHARGE_DATE names it unqualified — it
  // is the shared definition of when a charge happened and is used verbatim
  // everywhere else, so the query bends around it rather than restating it
  // with a prefix and inviting the two to drift.
  return db
    .prepare(
      `SELECT
         COALESCE(
           NULLIF(treatment_plans.procedure_name, ''),
           NULLIF(billing.category, ''),
           'Other'
         ) AS name,
         COUNT(*) AS count,
         ROUND(SUM(${SQL_NET}), 2) AS revenue,
         ROUND(SUM(${SQL_COLLECTED}), 2) AS collected,
         SUM(CASE WHEN billing.treatment_plan_id IS NULL THEN 1 ELSE 0 END) AS unlinked
       FROM (SELECT * FROM billing WHERE ${clauses.join(' AND ')}) AS billing
       LEFT JOIN treatment_plans ON billing.treatment_plan_id = treatment_plans.id
       GROUP BY name
       ORDER BY revenue DESC`
    )
    .all(...params);
}

/**
 * Completed treatments that never produced a charge.
 *
 * The counterpart to the query above, and the reason the link was worth adding:
 * work that was done and never billed used to be invisible — it simply made
 * production and billing disagree by an amount nobody could account for.
 * Steps with no cost on them are excluded; they were never meant to be charged.
 */
function getUnbilledTreatments(range = {}) {
  const clauses = [
    "treatment_plans.status = 'completed'",
    'COALESCE(treatment_plans.cost, 0) > 0',
    `NOT EXISTS (
       SELECT 1 FROM billing
       WHERE billing.treatment_plan_id = treatment_plans.id AND billing.voided_at IS NULL
     )`,
  ];
  const params = [];
  const treatmentDate =
    "COALESCE(NULLIF(treatment_plans.date_performed, ''), substr(treatment_plans.created_at, 1, 10))";
  if (range.start) {
    clauses.push(`${treatmentDate} >= ?`);
    params.push(range.start);
  }
  if (range.end) {
    clauses.push(`${treatmentDate} <= ?`);
    params.push(range.end);
  }

  return db
    .prepare(
      `SELECT treatment_plans.id, treatment_plans.patient_id, treatment_plans.procedure_name,
              treatment_plans.cost, ${treatmentDate} AS performed_on,
              (patients.first_name || ' ' || patients.last_name) AS patient_name
       FROM treatment_plans
       LEFT JOIN patients ON treatment_plans.patient_id = patients.id
       WHERE ${clauses.join(' AND ')}
       ORDER BY performed_on DESC`
    )
    .all(...params);
}

/**
 * The live charges already raised for a treatment step.
 *
 * Completing a step creates a charge, and nothing stopped a step being
 * completed twice — so the patient was charged twice for one crown, with
 * nothing on screen to show why. Voided charges are excluded: a charge raised
 * in error and cancelled should not block a correct one.
 */
function getBillingForTreatment(treatmentPlanId) {
  return db
    .prepare(
      'SELECT * FROM billing WHERE treatment_plan_id = ? AND voided_at IS NULL ORDER BY id DESC'
    )
    .all(toNumber(treatmentPlanId));
}

// ============================================
// Issued documents: invoices and receipts
// ============================================

// What each kind of document is called on paper. Two sequences, kept apart:
// an invoice says what is owed, a receipt says what was handed over, and an
// accountant reading a run of either wants no gaps in it.
const DOCUMENT_PREFIXES = { invoice: 'INV', receipt: 'RCT' };

/**
 * Format an allocated number. Year first so a folder of saved PDFs sorts the
 * way the clinic thinks about them, and four digits because a busy practice
 * will pass a thousand invoices in a year and should not then jump to five.
 */
function formatDocumentNumber(kind, year, seq) {
  return `${DOCUMENT_PREFIXES[kind]}-${year}-${String(seq).padStart(4, '0')}`;
}

/** Billing ids as a stable key, so the same invoice matches whatever the order. */
function billingIdsKey(billingIds) {
  const ids = (billingIds || [])
    .map((id) => toNumber(id))
    .filter((id) => Number.isFinite(Number(id)))
    .sort((a, b) => a - b);
  return ids.length ? JSON.stringify(ids) : null;
}

/**
 * The number for a document, allocating one only if this exact document has
 * never been issued.
 *
 * Reprinting matters more than it sounds. A patient loses their invoice and
 * asks for another copy; if that copy carries a new number the clinic's books
 * now show two invoices for one piece of work. So an invoice is identified by
 * the patient and the exact set of charges on it, and a receipt by the payment
 * it acknowledges — ask again for either and the original number comes back,
 * along with the date it was first issued.
 *
 * Allocation reads the highest number in the sequence and adds one, inside a
 * transaction. The UNIQUE constraint on `number` is the backstop: if two
 * clients ever raced, the second fails loudly rather than reusing a number.
 *
 * @param {object} doc
 * @param {'invoice'|'receipt'} doc.kind
 * @param {number} [doc.patientId]
 * @param {number[]} [doc.billingIds] the charges an invoice covers
 * @param {number} [doc.paymentId]    the payment a receipt acknowledges
 * @param {number} [doc.total]
 * @param {number} [doc.issuedBy]
 * @returns {{number: string, issued_at: string, reissued: boolean}}
 */
function issueDocumentNumber(doc = {}) {
  const kind = DOCUMENT_PREFIXES[doc.kind] ? doc.kind : 'invoice';
  const patientId = doc.patientId === undefined ? null : toNumber(doc.patientId);
  const paymentId = doc.paymentId === undefined ? null : toNumber(doc.paymentId);
  const idsKey = billingIdsKey(doc.billingIds);

  return db.transaction(() => {
    const existing =
      kind === 'receipt'
        ? db
            .prepare("SELECT * FROM issued_documents WHERE kind = 'receipt' AND payment_id = ?")
            .get(paymentId)
        : db
            .prepare(
              `SELECT * FROM issued_documents
               WHERE kind = 'invoice' AND billing_ids IS ? AND patient_id IS ?`
            )
            .get(idsKey, patientId);

    if (existing) {
      return { number: existing.number, issued_at: existing.issued_at, reissued: true };
    }

    const year = new Date().getFullYear();
    const { highest } = db
      .prepare(
        'SELECT COALESCE(MAX(seq), 0) AS highest FROM issued_documents WHERE kind = ? AND year = ?'
      )
      .get(kind, year);
    const seq = highest + 1;
    const number = formatDocumentNumber(kind, year, seq);
    const issuedAt = new Date().toISOString();

    db.prepare(
      `INSERT INTO issued_documents
         (kind, number, seq, year, patient_id, billing_ids, payment_id, total, issued_by, issued_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      kind,
      number,
      seq,
      year,
      patientId,
      idsKey,
      paymentId,
      doc.total === undefined || doc.total === null ? null : round2(doc.total),
      doc.issuedBy ? toNumber(doc.issuedBy) : null,
      issuedAt
    );

    return { number, issued_at: issuedAt, reissued: false };
  })();
}

/** Documents issued for one patient, newest first. */
function getIssuedDocuments(patientId) {
  return db
    .prepare('SELECT * FROM issued_documents WHERE patient_id = ? ORDER BY id DESC')
    .all(toNumber(patientId));
}

function getPayments(billingId) {
  // The name comes back with the row: resolving created_by in the renderer
  // would mean calling getUsers, which only an admin may do, so everyone else
  // would see a blank where the cashier's name should be.
  return db
    .prepare(
      `SELECT payments.*,
              COALESCE(users.name, users.username) AS taken_by
       FROM payments
       LEFT JOIN users ON payments.created_by = users.id
       WHERE payments.billing_id = ?
       ORDER BY payments.paid_at DESC, payments.id DESC`
    )
    .all(toNumber(billingId));
}

function getPaymentsByPatient(patientId) {
  return db
    .prepare(
      `SELECT payments.*, billing.description AS billing_description
       FROM payments
       LEFT JOIN billing ON payments.billing_id = billing.id
       WHERE payments.patient_id = ?
       ORDER BY payments.paid_at DESC, payments.id DESC`
    )
    .all(toNumber(patientId));
}

function deletePayment(id) {
  const paymentId = toNumber(id);
  return db.transaction(() => {
    const row = db.prepare('SELECT billing_id FROM payments WHERE id = ?').get(paymentId);
    if (!row) return { deleted: false };
    db.prepare('DELETE FROM payments WHERE id = ?').run(paymentId);

    // An instalment that was paid by this payment goes back to pending, or the
    // plan would keep showing money the ledger no longer has.
    const inst = db
      .prepare('SELECT id, plan_id FROM payment_installments WHERE payment_id = ?')
      .get(paymentId);
    if (inst) {
      db.prepare(
        `UPDATE payment_installments
         SET status = 'pending', paid_date = NULL, payment_id = NULL
         WHERE id = ?`
      ).run(inst.id);
      syncPlanProgress(inst.plan_id);
    }

    return { deleted: true, ...syncBillingFromPayments(row.billing_id) };
  })();
}

/**
 * Money actually received in a date range, by the date it arrived.
 *
 * This is the question the app could not answer before: paid_amount recorded
 * that a bill had been settled but not when, so revenue could only be dated by
 * when the work was done.
 */
/**
 * The two Dashboard tiles that never worked.
 *
 * The renderer has always called these, but nothing implemented them, and the
 * wrappers reach for them with `?.()` — so the calls returned undefined and
 * fell back to 0. "Completed Today" and "Weekly Revenue" therefore read zero
 * on every clinic, on every day, no matter what had happened.
 */
function getCompletedAppointmentsToday() {
  return db
    .prepare(
      `SELECT COUNT(*) AS count FROM appointments
       WHERE appointment_date = ? AND status = 'completed'`
    )
    .get(localDateStr()).count;
}

// Money actually received in the window, from the payments table — the same
// source getRevenueByDate uses, so the Dashboard and Reports cannot disagree.
function getWeeklyRevenue(range = {}) {
  const { start, end } = range;
  const where = [];
  const params = [];
  if (start) {
    where.push('paid_at >= ?');
    params.push(start);
  }
  if (end) {
    where.push('paid_at <= ?');
    params.push(end);
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  return (
    db
      // Money in, less money given back — a refund is not income.
      .prepare(
        `SELECT COALESCE(SUM(CASE WHEN kind = 'refund' THEN -amount ELSE amount END), 0) AS total
       FROM payments ${clause}`
      )
      .get(...params).total
  );
}

/**
 * Money in and money out, month by month.
 *
 * The app recorded everything needed to answer "did the clinic make money last
 * month" and answered it nowhere. Revenue lived in Reports, expenses lived on
 * their own screen with their own chart, lab costs lived on the lab requests,
 * and nothing put the three together — so the one question the person who
 * bought this software actually asks required exporting two CSVs and opening a
 * spreadsheet.
 *
 * Money in is what actually arrived, from the payments table, net of refunds
 * and dated by when it landed. Not what was billed: a March invoice settled in
 * September is September's income, and a practice cannot pay its rent with an
 * invoice.
 *
 * Money out is kept as two lines rather than one total. Expenses are the
 * clinic's own ledger; lab costs are what the labs charge per case, recorded
 * on the request. They are separate because a clinic that enters its lab
 * invoices as expenses would otherwise be charged twice for the same money —
 * see getLabExpenseOverlap, which spots exactly that.
 *
 * One query rather than three, because this drives both the profitability
 * table and the trend chart above it.
 *
 * @param {{start?: string, end?: string}} [range] inclusive YYYY-MM-DD bounds
 * @returns {Array<{month: string, collected: number, fromPatients: number,
 *   fromInsurance: number, expenses: number, labCosts: number, net: number}>}
 */
function getMonthlyFinancials(range = {}) {
  const { start, end } = range;
  // A refund is money leaving again, so it reduces the month it left in rather
  // than erasing the month it arrived in.
  const signed = "CASE WHEN kind = 'refund' THEN -amount ELSE amount END";
  // A lab bill is incurred when the case goes out, falling back to when the
  // request was raised for anything never marked as sent.
  const labDate = "COALESCE(NULLIF(sent_date, ''), substr(created_at, 1, 10))";

  const bounded = (column) => {
    const where = [];
    const params = [];
    if (start) {
      where.push(`${column} >= ?`);
      params.push(start);
    }
    if (end) {
      where.push(`${column} <= ?`);
      params.push(end);
    }
    return { clause: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
  };

  const paid = bounded('paid_at');
  const spent = bounded('expense_date');
  const lab = bounded(labDate);

  return db
    .prepare(
      `SELECT month,
              ROUND(SUM(collected), 2)  AS collected,
              ROUND(SUM(patient), 2)    AS fromPatients,
              ROUND(SUM(insurer), 2)    AS fromInsurance,
              ROUND(SUM(expenses), 2)   AS expenses,
              ROUND(SUM(lab_costs), 2)  AS labCosts,
              ROUND(SUM(collected) - SUM(expenses) - SUM(lab_costs), 2) AS net
       FROM (
         SELECT substr(paid_at, 1, 7) AS month,
                ${signed} AS collected,
                CASE WHEN payer = 'insurer' THEN 0 ELSE ${signed} END AS patient,
                CASE WHEN payer = 'insurer' THEN ${signed} ELSE 0 END AS insurer,
                0 AS expenses, 0 AS lab_costs
         FROM payments ${paid.clause}

         UNION ALL

         SELECT substr(expense_date, 1, 7), 0, 0, 0, COALESCE(amount, 0), 0
         FROM expenses ${spent.clause}

         UNION ALL

         SELECT substr(${labDate}, 1, 7), 0, 0, 0, 0, COALESCE(cost, 0)
         FROM lab_requests ${lab.clause}
       )
       WHERE month IS NOT NULL AND month != ''
       GROUP BY month
       ORDER BY month`
    )
    .all(...paid.params, ...spent.params, ...lab.params);
}

/**
 * Expenses that look like they are already counted as lab costs.
 *
 * A clinic that both prices its lab requests and files the lab's monthly
 * invoice under expenses is paying for the same crown twice in the
 * profitability figures — and would have no way of knowing. Rather than
 * guessing which of the two to believe, this finds the overlap and lets the
 * screen say so.
 */
function getLabExpenseOverlap(range = {}) {
  const where = ["LOWER(category) LIKE '%lab%'"];
  const params = [];
  if (range.start) {
    where.push('expense_date >= ?');
    params.push(range.start);
  }
  if (range.end) {
    where.push('expense_date <= ?');
    params.push(range.end);
  }
  const row = db
    .prepare(
      `SELECT COUNT(*) AS count, COALESCE(SUM(amount), 0) AS total
       FROM expenses WHERE ${where.join(' AND ')}`
    )
    .get(...params);
  return { count: row.count, total: round2(row.total) };
}

/**
 * The Dashboard's activity feed, as a bounded query.
 *
 * The feed shows eight rows, and the Dashboard built it by loading every
 * appointment and every charge in the clinic, sorting both in the browser and
 * throwing nearly all of it away — on every visit to the busiest screen in the
 * app. Invisible on a new clinic, seconds of stall on one with five years of
 * history, which is the failure mode where staff say the software "got slow"
 * and nobody can say when.
 *
 * Three small indexed queries, each already limited, rather than two unbounded
 * ones. Payments come from the payments table, so the feed says when money
 * actually arrived rather than when the charge happened to be raised.
 *
 * @param {number} [limit] rows per kind; the caller merges and trims.
 */
/**
 * Patients who have stopped coming.
 *
 * Recall answers "who is due?" — it works off an interval and catches people
 * who are still engaged. Nobody was catching the other group: the patient who
 * cancelled and never rebooked, or simply drifted off. The appointments table
 * had every fact needed to find them and nothing asked.
 *
 * Lapsed means: attended at some point, has not attended since the cutoff, and
 * has nothing booked. That last clause matters — somebody with a crown fitting
 * next Tuesday has not lapsed, however long it has been, and putting them on a
 * call list wastes the call and irritates the patient.
 *
 * A patient who has never attended at all is deliberately excluded: that is a
 * different list with a different phone call, and lumping the two together
 * makes both useless.
 *
 * @param {number} [months] how long counts as gone. 12 by default.
 */
function getLapsedPatients(months = 12) {
  const window = Math.max(1, Math.min(Number(months) || 12, 120));
  const cutoff = new Date();
  cutoff.setMonth(cutoff.getMonth() - window);
  const cutoffStr = `${cutoff.getFullYear()}-${String(cutoff.getMonth() + 1).padStart(2, '0')}-${String(cutoff.getDate()).padStart(2, '0')}`;

  return db
    .prepare(
      `SELECT p.id, p.first_name, p.last_name, p.patient_code, p.phone, p.email,
              attended.last_attended,
              COALESCE(misses.no_shows, 0)   AS no_shows,
              COALESCE(misses.cancelled, 0)  AS cancellations,
              COALESCE(owed.total, 0)        AS outstanding_balance
       FROM patients p
       JOIN (
         SELECT patient_id, MAX(appointment_date) AS last_attended
         FROM appointments WHERE status = 'completed'
         GROUP BY patient_id
       ) AS attended ON attended.patient_id = p.id
       LEFT JOIN (
         SELECT patient_id,
                SUM(CASE WHEN status = 'no-show'   THEN 1 ELSE 0 END) AS no_shows,
                SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END) AS cancelled
         FROM appointments GROUP BY patient_id
       ) AS misses ON misses.patient_id = p.id
       LEFT JOIN (
         SELECT patient_id, SUM(${SQL_OUTSTANDING}) AS total
         FROM billing WHERE voided_at IS NULL GROUP BY patient_id
       ) AS owed ON owed.patient_id = p.id
       WHERE p.archived_at IS NULL
         AND attended.last_attended < ?
         -- Nothing in the diary. A booking means they are coming back.
         AND NOT EXISTS (
           SELECT 1 FROM appointments a
           WHERE a.patient_id = p.id
             AND a.appointment_date >= ?
             AND a.status IN ('scheduled', 'confirmed')
         )
       ORDER BY attended.last_attended ASC`
    )
    .all(cutoffStr, localDateStr());
}

function getRecentActivity(limit = 10) {
  const cap = Math.max(1, Math.min(Number(limit) || 10, 50));

  const appointments = db
    .prepare(
      `SELECT a.id, a.patient_id, a.appointment_date, a.status, a.type,
              (p.first_name || ' ' || p.last_name) AS patient_name
       FROM appointments a
       LEFT JOIN patients p ON p.id = a.patient_id
       ORDER BY a.appointment_date DESC, a.id DESC
       LIMIT ?`
    )
    .all(cap);

  const payments = db
    .prepare(
      `SELECT pay.id, pay.amount, pay.paid_at, pay.kind,
              (p.first_name || ' ' || p.last_name) AS patient_name
       FROM payments pay
       LEFT JOIN patients p ON p.id = pay.patient_id
       WHERE pay.kind != 'refund'
       ORDER BY pay.paid_at DESC, pay.id DESC
       LIMIT ?`
    )
    .all(cap);

  const patients = db
    .prepare(
      `SELECT id, first_name, last_name, registered_at
       FROM patients WHERE archived_at IS NULL
       ORDER BY id DESC LIMIT ?`
    )
    .all(cap);

  return { appointments, payments, patients };
}

function getRevenueByDate(range = {}) {
  const { start, end } = range;
  const where = [];
  const params = [];
  if (start) {
    where.push('paid_at >= ?');
    params.push(start);
  }
  if (end) {
    where.push('paid_at <= ?');
    params.push(end);
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  // Split by payer as well as totalled. A single "collected" figure per day
  // cannot answer "how much of Tuesday was the patients and how much was the
  // insurers", which is the question anyone reconciling a day's takings asks.
  const signed = "CASE WHEN kind = 'refund' THEN -amount ELSE amount END";
  return db
    .prepare(
      `SELECT paid_at AS date,
              COALESCE(SUM(${signed}), 0) AS total,
              COALESCE(SUM(CASE WHEN payer = 'insurer' THEN 0 ELSE ${signed} END), 0) AS patient,
              COALESCE(SUM(CASE WHEN payer = 'insurer' THEN ${signed} ELSE 0 END), 0) AS insurer,
              COUNT(*) AS count
       FROM payments ${clause}
       GROUP BY paid_at ORDER BY paid_at DESC`
    )
    .all(...params);
}

/**
 * How the money actually came in over a period: split by who paid it, and by
 * the method it was taken in.
 *
 * Every payment already recorded its method and its payer, and nothing ever
 * added them up - so "how much cash did we take this month" and "how much of
 * this came from insurers rather than patients" were questions the app held
 * the data for and could not answer. Refunds count against their own bucket,
 * so a refunded card payment does not leave phantom takings behind.
 */
/**
 * Every payment that arrived in a date range, as rows.
 *
 * The totals already existed — getRevenueByDate by day, getPaymentBreakdown by
 * method — but nothing listed the payments themselves, so "what did we take
 * today, and from whom" could not be answered on screen. That is the question
 * a front desk asks while counting the till at six o'clock.
 *
 * Refunds are included rather than filtered out, carrying their `kind`. A
 * refund given today reduces what the clinic took today, and a day sheet that
 * silently omits it will not reconcile against the drawer. The caller shows
 * them as negative; `signed_amount` is the same fact in SQL so a total cannot
 * disagree with the rows above it.
 *
 * Dated by `paid_at` — when the money moved — not by when the charge was
 * raised. Those are different days and this is the one that matters here.
 *
 * @param {{start?: string, end?: string}} [range] inclusive YYYY-MM-DD bounds
 */
function getPaymentsInRange(range = {}) {
  const where = [];
  const params = [];
  if (range.start) {
    where.push('payments.paid_at >= ?');
    params.push(range.start);
  }
  if (range.end) {
    where.push('payments.paid_at <= ?');
    params.push(range.end);
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';

  return db
    .prepare(
      `SELECT payments.id, payments.billing_id, payments.patient_id, payments.amount,
              payments.paid_at, payments.method, payments.reference, payments.payer,
              payments.kind, payments.notes,
              CASE WHEN payments.kind = 'refund' THEN -payments.amount ELSE payments.amount END
                AS signed_amount,
              billing.description AS billing_description,
              (patients.first_name || ' ' || patients.last_name) AS patient_name,
              patients.patient_code,
              COALESCE(users.name, users.username) AS taken_by
       FROM payments
       LEFT JOIN billing   ON billing.id = payments.billing_id
       LEFT JOIN patients  ON patients.id = payments.patient_id
       LEFT JOIN users     ON users.id = payments.created_by
       ${clause}
       ORDER BY payments.paid_at DESC, payments.id DESC`
    )
    .all(...params);
}

function getPaymentBreakdown(range = {}) {
  const { start, end } = range;
  const where = [];
  const params = [];
  if (start) {
    where.push('paid_at >= ?');
    params.push(start);
  }
  if (end) {
    where.push('paid_at <= ?');
    params.push(end);
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const signed = "SUM(CASE WHEN kind = 'refund' THEN -amount ELSE amount END)";

  const byMethod = db
    .prepare(
      `SELECT COALESCE(NULLIF(TRIM(method), ''), 'unrecorded') AS method,
              COUNT(*) AS count,
              COALESCE(${signed}, 0) AS total
       FROM payments ${clause}
       GROUP BY COALESCE(NULLIF(TRIM(method), ''), 'unrecorded')
       ORDER BY total DESC`
    )
    .all(...params);

  const byPayer = db
    .prepare(
      `SELECT
         COALESCE(SUM(CASE WHEN payer = 'insurer'
                           THEN CASE WHEN kind = 'refund' THEN -amount ELSE amount END
                           ELSE 0 END), 0) AS insurer,
         COALESCE(SUM(CASE WHEN payer = 'insurer' THEN 0
                           ELSE CASE WHEN kind = 'refund' THEN -amount ELSE amount END
                      END), 0) AS patient
       FROM payments ${clause}`
    )
    .get(...params);

  return {
    byMethod: byMethod.map((r) => ({ ...r, total: round2(r.total) })),
    byPayer: { patient: round2(byPayer.patient), insurer: round2(byPayer.insurer) },
    total: round2(byPayer.patient + byPayer.insurer),
  };
}

function getRevenueTotal(range = {}) {
  const rows = getRevenueByDate(range);
  return round2(rows.reduce((sum, r) => sum + r.total, 0));
}

/**
 * Kept so the existing callers keep working. A status-only change is applied
 * directly; anything with an amount is a payment and goes through
 * recordPayment.
 */
function updateBillingStatus(id, status, paidAmount, payment = {}) {
  if (paidAmount === null || paidAmount === undefined) {
    db.prepare('UPDATE billing SET status = ? WHERE id = ?').run(status, toNumber(id));
    return { accepted: 0, status };
  }
  return recordPayment(id, { ...payment, amount: paidAmount });
}

function deleteBillingItem(id) {
  const billingId = toNumber(id);
  return db.transaction(() => {
    const existing = db.prepare('SELECT id FROM billing WHERE id = ?').get(billingId);
    if (!existing) return { deleted: false, notFound: true };

    // Detach any payment plan built on this charge rather than deleting the
    // plan: losing a payment schedule because one line was removed would be
    // worse than leaving it unlinked.
    db.prepare('UPDATE payment_plans SET billing_id = NULL WHERE billing_id = ?').run(billingId);

    // The payments recorded against this charge go with it. They carry a
    // NOT NULL foreign key to billing, so leaving them behind is not an
    // option the schema allows - and with foreign keys enforced, not clearing
    // them is why deleting any charge that had ever been paid failed with
    // "FOREIGN KEY constraint failed" and no way past it.
    //
    // Refunds point at the payment they reverse, so they are removed first.
    const { count } = db
      .prepare('SELECT COUNT(*) AS count FROM payments WHERE billing_id = ?')
      .get(billingId);
    db.prepare("DELETE FROM payments WHERE billing_id = ? AND kind = 'refund'").run(billingId);
    db.prepare('DELETE FROM payments WHERE billing_id = ?').run(billingId);

    db.prepare('DELETE FROM billing WHERE id = ?').run(billingId);
    return { deleted: true, paymentsRemoved: count };
  })();
}

/**
 * Patient images, stored and read through the database layer.
 *
 * Uploading used to happen in the renderer: it reached for window.electronAPI.fs
 * and wrote the file itself. That only exists in the desktop app, so on a
 * network device the save silently returned null and the next line - which
 * expects a stored file - threw. Displaying was no better: images were shown
 * from a `file:///C:/...` URL, which is a path on the front desk's own disk and
 * means nothing to a browser on another machine.
 *
 * Going through here instead means one implementation for both: the desktop
 * calls it over IPC, a network device over /api/db, and neither one needs the
 * filesystem in the renderer.
 */

const IMAGE_MIME = {
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.bmp': 'image/bmp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
};

// Anything that could climb out of the images directory is stripped, not
// escaped: these names come from whoever is holding the tablet.
function safeSegment(value, fallback) {
  const cleaned = String(value == null ? '' : value)
    .replace(/[^A-Za-z0-9._-]+/g, '_')
    .replace(/^[._]+/, '')
    .trim();
  return cleaned || fallback;
}

/** Where this patient's images of a given category live. */
function patientImageDir(patientId, category) {
  return path.join(
    dataPath,
    'patients',
    String(toNumber(patientId)),
    'images',
    safeSegment(category, 'general')
  );
}

/**
 * Write an uploaded image to disk and return the row to record for it.
 *
 * `dataUrl` is what a browser's FileReader produces, which is also what the
 * desktop sends, so one path serves both.
 */
function savePatientImageFile(patientId, image = {}) {
  const { name, category, dataUrl } = image;
  if (typeof dataUrl !== 'string') throw new Error('No image data supplied');

  const match = /^data:([^;,]+)?(?:;base64)?,(.*)$/s.exec(dataUrl);
  if (!match) throw new Error('Image data is not readable');
  const declaredMime = (match[1] || 'image/jpeg').toLowerCase();
  if (!declaredMime.startsWith('image/')) throw new Error('That file is not an image');

  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0) throw new Error('That image is empty');

  const dir = patientImageDir(patientId, category);
  fs.mkdirSync(dir, { recursive: true });

  const originalName = safeSegment(name, 'image');
  const fileName = `${Date.now()}_${originalName}`;
  const filePath = path.join(dir, fileName);
  fs.writeFileSync(filePath, buffer);

  return { file_name: name || fileName, file_path: filePath, category: category || 'general' };
}

/**
 * One image, as a data URL the renderer can put straight in an <img>.
 *
 * Only files inside the data directory are served, so a stored path that has
 * been tampered with cannot be used to read the rest of the disk.
 */
function getPatientImageData(imageId) {
  const row = db
    .prepare('SELECT file_path FROM patient_images WHERE id = ?')
    .get(toNumber(imageId));
  if (!row || !row.file_path) return null;

  const resolved = path.resolve(row.file_path);
  const root = path.resolve(dataPath);
  if (resolved !== root && !resolved.startsWith(root + path.sep)) return null;
  if (!fs.existsSync(resolved)) return null;

  try {
    const buf = fs.readFileSync(resolved);
    const mime = IMAGE_MIME[path.extname(resolved).toLowerCase()] || 'image/jpeg';
    return `data:${mime};base64,${buf.toString('base64')}`;
  } catch {
    return null;
  }
}

function getPatientImages(patientId) {
  return db
    .prepare('SELECT * FROM patient_images WHERE patient_id = ? ORDER BY id DESC')
    .all(toNumber(patientId));
}

// Batch query - get all patient images for backup
function getAllPatientImages() {
  return db.prepare('SELECT * FROM patient_images ORDER BY patient_id, id DESC').all();
}

function addPatientImage(patientId, image) {
  db.prepare(
    `INSERT INTO patient_images (patient_id, file_name, file_path, category, created_at)
     VALUES (?, ?, ?, ?, ?)`
  ).run(
    toNumber(patientId),
    image.file_name,
    image.file_path,
    image.category,
    new Date().toISOString()
  );
}

/**
 * Rename an image, or move it to another category.
 *
 * Only the label on the row changes. The file on disk keeps the name it was
 * written with, so a rename can never leave the row pointing at a path that is
 * no longer there - and an image can be renamed as often as anyone likes
 * without accumulating copies.
 */
function updatePatientImage(id, updates = {}) {
  const fields = [];
  const values = [];

  if (typeof updates.file_name === 'string') {
    const name = updates.file_name.trim().slice(0, 200);
    if (!name) throw new Error('An image needs a name');
    fields.push('file_name = ?');
    values.push(name);
  }
  if (typeof updates.category === 'string' && updates.category.trim()) {
    fields.push('category = ?');
    values.push(updates.category.trim());
  }
  if (fields.length === 0) return;

  values.push(toNumber(id));
  db.prepare(`UPDATE patient_images SET ${fields.join(', ')} WHERE id = ?`).run(...values);
}

function deletePatientImage(id) {
  if (db.prepare('SELECT 1 FROM consent_forms WHERE signed_image_id = ?').get(toNumber(id))) {
    throw new Error('This is a signed consent form, so it is kept with the form.');
  }
  db.prepare('DELETE FROM patient_images WHERE id = ?').run(toNumber(id));
}

// Joined to patients so callers get patient_name. Without it the reminder
// service read appointment.patient_name, found undefined, and every desktop
// notification said "Patient - Checkup in 15 minutes" instead of a name.
// The provider travels with the booking, like the patient does. Every screen
// that shows an appointment can then say who it is with, without each one
// separately loading the provider list and looking the name up — which is why
// only one card in the app managed to show it.
const APPOINTMENTS_SELECT = `
  SELECT appointments.*,
         patients.first_name,
         patients.last_name,
         (patients.first_name || ' ' || patients.last_name) AS patient_name,
         providers.name AS provider_name,
         providers.color AS provider_color
  FROM appointments
  LEFT JOIN patients ON appointments.patient_id = patients.id
  LEFT JOIN providers ON appointments.provider_id = providers.id`;

function getAppointments(date) {
  if (date) {
    return db
      .prepare(
        `${APPOINTMENTS_SELECT}
         WHERE appointments.appointment_date = ?
         ORDER BY appointments.appointment_time`
      )
      .all(date);
  }
  return db
    .prepare(
      `${APPOINTMENTS_SELECT}
       ORDER BY appointments.appointment_date, appointments.appointment_time`
    )
    .all();
}

function getAppointmentsByPatient(patientId) {
  return db
    .prepare(
      `SELECT appointments.*, providers.name AS provider_name, providers.color AS provider_color
       FROM appointments
       LEFT JOIN providers ON appointments.provider_id = providers.id
       WHERE appointments.patient_id = ?
       ORDER BY appointments.appointment_date DESC, appointments.appointment_time DESC`
    )
    .all(toNumber(patientId));
}

function addAppointment(appointment) {
  return db.transaction(() => insertAppointmentChecked(appointment))();
}

/**
 * Book a whole recurring series, or none of it.
 *
 * The editor used to loop over the dates calling addAppointment one at a time,
 * so a clash on the fourth of twelve aborted the loop with three already
 * committed — leaving a broken partial series the user never asked for. Every
 * occurrence is now checked before anything is written, all conflicts are
 * reported together rather than one per attempt, and the inserts share a
 * transaction so a late clash rolls the whole series back.
 */
function addAppointmentSeries(appointments) {
  if (!Array.isArray(appointments) || appointments.length === 0) {
    return { created: [] };
  }
  return db.transaction(() => {
    // First pass: report every clash at once, so the user sees the whole
    // picture instead of discovering them one booking at a time.
    const conflicts = [];
    appointments.forEach((apt) => {
      // Same reasoning as insertAppointmentChecked: an accepted clash is the
      // front desk's call, so a series the user has already agreed to overlap
      // must not be refused a second time here.
      const conflict = apt.allow_overlap
        ? null
        : checkAppointmentConflict(
            apt.appointment_date,
            apt.appointment_time,
            apt.duration,
            null,
            apt.provider_id
          );
      if (conflict) {
        conflicts.push({ date: apt.appointment_date, time: apt.appointment_time, conflict });
      }
    });
    if (conflicts.length > 0) {
      const err = new Error(
        `${conflicts.length} of ${appointments.length} appointments in this series ` +
          'conflict with existing bookings'
      );
      err.code = 'CONFLICT';
      err.conflicts = conflicts;
      throw err;
    }
    // Second pass re-checks as it goes, which also catches occurrences that
    // would collide with each other.
    return { created: appointments.map((apt) => insertAppointmentChecked(apt)) };
  })();
}

// The four things that decide whether a booking occupies someone else's slot.
const SLOT_FIELDS = ['appointment_date', 'appointment_time', 'duration', 'provider_id'];

/**
 * Whether two slot values mean the same thing.
 *
 * Deliberately loose: these values arrive from a form, from SQLite and from
 * JSON over IPC, so the same slot is variously 30 and "30", or null and "" for
 * "no provider". A strict comparison would read those as a move and re-run the
 * conflict check for nothing.
 */
const sameSlotValue = (a, b) => {
  const blank = (v) => v === null || v === undefined || v === '';
  if (blank(a) && blank(b)) return true;
  if (blank(a) || blank(b)) return false;
  const na = Number(a);
  const nb = Number(b);
  if (!Number.isNaN(na) && !Number.isNaN(nb)) return na === nb;
  return String(a) === String(b);
};

function updateAppointment(id, updates) {
  const appointmentId = toNumber(id);
  return db.transaction(() => {
    const existing = db.prepare('SELECT * FROM appointments WHERE id = ?').get(appointmentId);
    if (!existing) return { updated: false, notFound: true };

    const merged = { ...existing, ...updates };

    // Only creation was ever guarded, so rescheduling onto an occupied slot
    // always succeeded. Re-check whenever the booking moves, and only while it
    // still occupies time — cancelling something must never be blocked.
    //
    // "Moves" means a slot value actually changed, not merely that the caller
    // mentioned it. Every screen in this app posts the whole appointment back
    // when it changes anything about it — marking one complete sent the entire
    // row with `status: 'completed'` on top — so treating a field's presence as
    // a move re-ran the conflict check on a booking that had not shifted by a
    // minute. Overlapping bookings are deliberate and supported at creation
    // (two chairs, a hygienist alongside a dentist), so the check duly found
    // the *other* appointment sitting in that slot and threw. The result was an
    // appointment that could be created but never completed, cancelled or
    // edited again, and the front desk saw only "Nothing was changed".
    const movesSlot = SLOT_FIELDS.some(
      (key) =>
        Object.prototype.hasOwnProperty.call(updates, key) &&
        !sameSlotValue(updates[key], existing[key])
    );
    if (
      movesSlot &&
      !updates.allow_overlap &&
      BLOCKING_STATUSES.includes(merged.status || 'scheduled')
    ) {
      const conflict = checkAppointmentConflict(
        merged.appointment_date,
        merged.appointment_time,
        merged.duration,
        appointmentId,
        merged.provider_id
      );
      if (conflict) throw conflictError(conflict);
    }

    // Built from the live schema, so a partial update no longer raises
    // "Missing named parameter" and a future column cannot be dropped.
    const { columns, values } = collectFields('appointments', updates, ['created_at']);
    if (columns.length === 0) return { updated: false };
    db.prepare(
      `UPDATE appointments SET ${columns.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`
    ).run(...values, appointmentId);
    return { updated: true };
  })();
}

/**
 * End a visit in one go: the work done, what it cost, what was paid, and the
 * next booking.
 *
 * All of it or none of it. Done as separate saves, a refused booking at the
 * end would leave a visit finished and charged while the screen said it had
 * failed, and pressing the button again would charge the patient twice.
 *
 * @param {number} appointmentId
 * @param {object} visit
 *   steps    [{ id, teeth }]  plan steps worked on; teeth only when a step
 *                             covers several and some were done today
 *   charges  [{ description, amount, treatment_plan_id }]
 *   payment  { amount, method }
 *   next     an appointment to book for the same patient
 */
function saveFinishedVisit(appointmentId, visit = {}) {
  const id = toNumber(appointmentId);
  return db.transaction(() => {
    const apt = db.prepare('SELECT * FROM appointments WHERE id = ?').get(id);
    if (!apt) throw new Error('This appointment no longer exists.');
    // Two devices, or a second press. The first one already saved the charges.
    if (apt.status === 'completed') throw new Error('This visit is already finished.');
    if (apt.status === 'cancelled') throw new Error('This appointment was cancelled.');

    const patientId = apt.patient_id;
    const today = localDateStr();

    const teethOf = (value) =>
      String(value || '')
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);

    (visit.steps || []).forEach((step) => {
      const row = db
        .prepare('SELECT * FROM treatment_plans WHERE id = ? AND patient_id = ?')
        .get(toNumber(step.id), patientId);
      if (!row) throw new Error('A treatment on this list no longer exists.');
      const all = teethOf(row.teeth);
      const done = teethOf(step.teeth);
      let teethStatus = {};
      try {
        teethStatus = JSON.parse(row.teeth_status || '{}') || {};
      } catch {
        teethStatus = {};
      }
      (done.length > 0 ? done : all).forEach((tooth) => {
        if (all.includes(tooth)) teethStatus[tooth] = 'completed';
      });
      updateTreatmentPlan(row.id, {
        status: all.every((t) => teethStatus[t] === 'completed') ? 'completed' : 'in_progress',
        date_performed: row.date_performed || apt.appointment_date,
        ...(all.length > 1 ? { teeth_status: JSON.stringify(teethStatus) } : {}),
      });
    });

    const chargeIds = (visit.charges || [])
      .filter((charge) => Number(charge.amount) > 0)
      .map((charge) =>
        addBillingItem(patientId, {
          description: charge.description,
          amount: round2(charge.amount),
          treatment_plan_id: charge.treatment_plan_id ? toNumber(charge.treatment_plan_id) : null,
          insurance_portion: round2(charge.insurance_portion || 0),
          insurer_id: charge.insurer_id ? toNumber(charge.insurer_id) : null,
          service_date: apt.appointment_date,
          provider_id: apt.provider_id || undefined,
        })
      );

    const paid = takeVisitPayment(patientId, chargeIds, visit.payment, today);

    db.prepare("UPDATE appointments SET status = 'completed' WHERE id = ?").run(id);
    // Finishing an older visit late must not move the last visit backwards.
    db.prepare(
      `UPDATE patients SET last_visit = ?
       WHERE id = ? AND COALESCE(NULLIF(last_visit, ''), '0') < ?`
    ).run(apt.appointment_date, patientId, apt.appointment_date);

    const nextId = visit.next
      ? insertAppointmentChecked({ ...visit.next, patient_id: patientId, status: 'scheduled' })
      : null;

    return { chargeIds, paid, nextId };
  })();
}

/**
 * Put one payment against today's charges first, then the oldest unpaid bill.
 *
 * A bill on an instalment plan is left out: money for that is taken against an
 * instalment, or the plan would go on asking for something already paid.
 */
function takeVisitPayment(patientId, chargeIds, payment, today) {
  const wanted = round2(payment?.amount);
  if (!(wanted > 0)) return 0;

  const onPlan = new Set(
    db
      .prepare(
        "SELECT billing_id FROM payment_plans WHERE patient_id = ? AND billing_id IS NOT NULL AND COALESCE(status, 'active') = 'active'"
      )
      .all(patientId)
      .map((r) => r.billing_id)
  );
  const isToday = new Set(chargeIds.map(Number));
  const bills = getBillingItems(patientId)
    .filter((b) => !onPlan.has(b.id) && outstanding(b) > 0)
    .sort(
      (a, b) =>
        Number(isToday.has(b.id)) - Number(isToday.has(a.id)) ||
        String(a.service_date || '').localeCompare(String(b.service_date || '')) ||
        a.id - b.id
    );

  let left = wanted;
  bills.forEach((bill) => {
    if (left <= 0) return;
    const { accepted } = recordPayment(bill.id, {
      amount: left,
      method: payment.method,
      paid_at: today,
      created_by: payment.created_by,
    });
    left = round2(left - accepted);
  });
  // Refused rather than quietly kept short: the till would be over by the rest.
  if (left > 0) throw new Error('The payment is more than this patient owes.');
  return wanted;
}

/**
 * The version anyone signed in may call. Money is refused here rather than
 * dropped, because charges and payments need the billing permission.
 */
function finishVisit(appointmentId, visit = {}) {
  if ((visit.charges || []).length > 0 || visit.payment) {
    throw new Error('You do not have permission to add charges or take payments.');
  }
  return saveFinishedVisit(appointmentId, visit);
}

/** The same, with charges and a payment. Needs take_payments. */
function finishVisitWithBilling(appointmentId, visit = {}, actor = {}) {
  return saveFinishedVisit(appointmentId, {
    ...visit,
    payment: visit.payment
      ? { ...visit.payment, created_by: actor?.created_by || null }
      : undefined,
  });
}

function toggleAppointmentConfirmed(id, confirmed) {
  db.prepare('UPDATE appointments SET confirmed = ? WHERE id = ?').run(
    confirmed ? 1 : 0,
    toNumber(id)
  );
}

/**
 * Move a booking through the front-desk states: expected -> waiting -> in
 * chair. Deliberately not part of updateAppointment, which runs a transaction
 * and a slot-conflict re-check; marking someone as arrived moves no slot.
 *
 * Passing null for a stage clears it, which is how a mistaken check-in is
 * undone. Seating someone who was never checked in stamps both, since they
 * plainly did arrive.
 */
function setAppointmentArrival(id, stage) {
  const appointmentId = toNumber(id);
  const now = new Date().toISOString();

  if (stage === 'waiting') {
    db.prepare('UPDATE appointments SET checked_in_at = ?, seated_at = NULL WHERE id = ?').run(
      now,
      appointmentId
    );
  } else if (stage === 'seated') {
    db.prepare(
      `UPDATE appointments
       SET seated_at = ?, checked_in_at = COALESCE(checked_in_at, ?)
       WHERE id = ?`
    ).run(now, now, appointmentId);
  } else {
    db.prepare('UPDATE appointments SET checked_in_at = NULL, seated_at = NULL WHERE id = ?').run(
      appointmentId
    );
  }
  return db.prepare('SELECT * FROM appointments WHERE id = ?').get(appointmentId);
}

/**
 * Today's list for the waiting-room screen, patient details joined in so the
 * caller does not have to fetch every patient to render a name and a phone.
 */
function getWaitingRoom(date) {
  const day = date || new Date().toISOString().slice(0, 10);
  return db
    .prepare(
      `SELECT appointments.*,
              patients.first_name, patients.last_name, patients.phone,
              patients.patient_code, patients.avatar_path,
              patients.allergies, patients.medical_alerts,
              providers.name AS provider_name
       FROM appointments
       LEFT JOIN patients ON patients.id = appointments.patient_id
       LEFT JOIN providers ON providers.id = appointments.provider_id
       WHERE appointments.appointment_date = ?
         AND appointments.status NOT IN ('cancelled', 'no-show')
       ORDER BY appointments.appointment_time`
    )
    .all(day);
}

function deleteAppointment(id) {
  const appointmentId = toNumber(id);
  db.transaction(() => {
    db.pragma('defer_foreign_keys = ON');
    // Contact attempts point at the booking — this is why deleting an
    // appointment that had been chased failed outright.
    for (const table of tablesReferencing('appointments')) {
      for (const column of table.columns) {
        db.prepare(`DELETE FROM "${table.name}" WHERE "${column}" = ?`).run(appointmentId);
      }
    }
    db.prepare('DELETE FROM appointments WHERE id = ?').run(appointmentId);
  })();
}

function getAppointmentsBySeries(seriesId) {
  return db
    .prepare(
      'SELECT * FROM appointments WHERE series_id = ? ORDER BY appointment_date, appointment_time'
    )
    .all(seriesId);
}

function updateAppointmentSeries(seriesId, updates, fromDate) {
  // Two hardcoded column lists before, with the same fragility as the old
  // updateAppointment. Built from the live schema now. appointment_date and
  // series_id are excluded: they identify which rows are being changed, so
  // writing them would collapse the series onto one date.
  const { columns, values } = collectFields('appointments', updates, [
    'appointment_date',
    'series_id',
    'created_at',
    'patient_id',
    'status',
    'confirmed',
  ]);
  if (columns.length === 0) return { updated: 0 };

  const setClause = columns.map((c) => `${c} = ?`).join(', ');
  const result = fromDate
    ? db
        .prepare(
          `UPDATE appointments SET ${setClause}
           WHERE series_id = ? AND appointment_date >= ?`
        )
        .run(...values, seriesId, fromDate)
    : db
        .prepare(`UPDATE appointments SET ${setClause} WHERE series_id = ?`)
        .run(...values, seriesId);
  return { updated: result.changes };
}

function deleteAppointmentSeries(seriesId, fromDate) {
  if (fromDate) {
    db.prepare('DELETE FROM appointments WHERE series_id = ? AND appointment_date >= ?').run(
      seriesId,
      fromDate
    );
  } else {
    db.prepare('DELETE FROM appointments WHERE series_id = ?').run(seriesId);
  }
}

// Statuses that still occupy their slot. A cancelled or no-show appointment
// frees the time for someone else.
const BLOCKING_STATUSES = ['scheduled', 'completed'];

const timeToMinutes = (timeStr) => {
  const [hours, minutes] = String(timeStr || '0:0')
    .split(':')
    .map(Number);
  return (hours || 0) * 60 + (minutes || 0);
};

/**
 * Find an appointment that overlaps the requested slot.
 *
 * Two appointments compete only when they belong to the same provider. The
 * clinic has a providers table, a provider_id column and a management screen,
 * but this check ignored all of it and treated the whole practice as a single
 * chair, so a second dentist could never be booked at the same time. It also
 * ignored status, so a cancelled appointment went on blocking its slot.
 *
 * Unassigned appointments (provider_id NULL) conflict with each other, which
 * preserves the old single-chair behaviour for clinics that do not use
 * providers, and do not conflict with a named provider's bookings.
 */
function checkAppointmentConflict(date, time, duration, excludeId, providerId) {
  const placeholders = BLOCKING_STATUSES.map(() => '?').join(', ');
  const appointments = db
    .prepare(
      `SELECT appointments.*,
              (patients.first_name || ' ' || patients.last_name) as patient_name
       FROM appointments
       LEFT JOIN patients ON appointments.patient_id = patients.id
       WHERE appointments.appointment_date = ?
         AND COALESCE(appointments.status, 'scheduled') IN (${placeholders})
       ORDER BY appointments.appointment_time`
    )
    .all(date, ...BLOCKING_STATUSES);

  const asProvider = (value) =>
    value === null || value === undefined || value === '' ? null : toNumber(value);
  const wantedProvider = asProvider(providerId);

  const newStart = timeToMinutes(time);
  const newEnd = newStart + (Number(duration) || 30);

  for (const apt of appointments) {
    if (excludeId && apt.id === toNumber(excludeId)) continue;
    if (asProvider(apt.provider_id) !== wantedProvider) continue;

    const aptStart = timeToMinutes(apt.appointment_time);
    const aptEnd = aptStart + (apt.duration || 30);

    if (newStart < aptEnd && newEnd > aptStart) {
      return {
        ...apt,
        patient_name: apt.patient_name || `Patient #${apt.patient_id}`,
      };
    }
  }
  return null;
}

function conflictError(conflict) {
  const err = new Error('Appointment time conflicts with an existing appointment');
  err.code = 'CONFLICT';
  err.conflict = conflict;
  return err;
}

// Insert one appointment, refusing if its slot is taken. Callers must already
// be inside a transaction so the check and the insert cannot be interleaved.
function insertAppointmentChecked(appointment) {
  // A clash is a warning the front desk can accept, not a veto. Two chairs, a
  // hygienist alongside a dentist, or simply a clinic that runs two people at
  // once are ordinary; the app refused all of them, while showing an amber
  // "time conflict" notice that looked like something you could proceed past.
  // `allow_overlap` is not a column, so collectFields drops it on the way in.
  const conflict = appointment.allow_overlap
    ? null
    : checkAppointmentConflict(
        appointment.appointment_date,
        appointment.appointment_time,
        appointment.duration,
        null,
        appointment.provider_id
      );
  if (conflict) throw conflictError(conflict);

  const payload = {
    ...appointment,
    status: appointment.status || 'scheduled',
    duration: appointment.duration || 30,
    created_at: new Date().toISOString(),
  };
  const { columns, values } = collectFields('appointments', payload);
  const result = db
    .prepare(
      `INSERT INTO appointments (${columns.join(', ')})
       VALUES (${columns.map(() => '?').join(', ')})`
    )
    .run(...values);
  return result.lastInsertRowid;
}

function getPatientNotes(patientId) {
  return db
    .prepare('SELECT * FROM patient_notes WHERE patient_id = ? ORDER BY created_at DESC')
    .all(toNumber(patientId));
}

function addPatientNote(patientId, note) {
  const createdAt = new Date().toISOString();
  const structuredData = note.structured_data
    ? typeof note.structured_data === 'string'
      ? note.structured_data
      : JSON.stringify(note.structured_data)
    : null;
  const result = db
    .prepare(
      `INSERT INTO patient_notes (patient_id, note, note_type, procedure_code, structured_data, created_at) VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(
      toNumber(patientId),
      note.note,
      note.note_type || 'general',
      note.procedure_code || null,
      structuredData,
      createdAt
    );
  return {
    id: result.lastInsertRowid,
    ...note,
    patient_id: toNumber(patientId),
    created_at: createdAt,
  };
}

function updatePatientNote(noteId, updates) {
  const structuredData = updates.structured_data
    ? typeof updates.structured_data === 'string'
      ? updates.structured_data
      : JSON.stringify(updates.structured_data)
    : null;
  db.prepare(
    `UPDATE patient_notes SET note = ?, note_type = ?, procedure_code = ?, structured_data = ? WHERE id = ?`
  ).run(
    updates.note,
    updates.note_type,
    updates.procedure_code || null,
    structuredData,
    toNumber(noteId)
  );
}

function deletePatientNote(noteId) {
  db.prepare('DELETE FROM patient_notes WHERE id = ?').run(toNumber(noteId));
}

// ============================================
// Patient Instructions Functions
// ============================================

function getPatientInstructions(patientId) {
  return db
    .prepare(
      `SELECT pi.*, u.name as issued_by_name
     FROM patient_instructions pi
     LEFT JOIN users u ON pi.issued_by = u.id
     WHERE pi.patient_id = ?
     ORDER BY pi.issued_at DESC`
    )
    .all(toNumber(patientId));
}

function addPatientInstruction(patientId, record) {
  const issuedAt = new Date().toISOString();
  const result = db
    .prepare(
      `INSERT INTO patient_instructions
       (patient_id, template_id, template_name, template_name_ar, language, custom_note, issued_by, issued_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      toNumber(patientId),
      record.template_id,
      record.template_name || null,
      record.template_name_ar || null,
      record.language || 'both',
      record.custom_note || null,
      record.issued_by ? toNumber(record.issued_by) : null,
      issuedAt
    );
  return {
    id: result.lastInsertRowid,
    patient_id: toNumber(patientId),
    ...record,
    issued_at: issuedAt,
  };
}

function deletePatientInstruction(id) {
  db.prepare('DELETE FROM patient_instructions WHERE id = ?').run(toNumber(id));
}

// ─── Patient Reminders ───────────────────────────────────────────────────────

// Six months is the usual hygiene interval; the clinic can change it in
// Settings, and any individual patient can override it.
const DEFAULT_RECALL_MONTHS = 6;

function clinicRecallMonths() {
  const raw = getSetting('default_recall_months');
  const months = Number(raw);
  return Number.isFinite(months) && months > 0 ? months : DEFAULT_RECALL_MONTHS;
}

/**
 * Patients whose next check-up is due and who have nothing booked.
 *
 * This is the question a recall system exists to answer: who has drifted away
 * without anyone noticing? A patient with a future appointment is not drifting,
 * so they are excluded however overdue their last visit looks — otherwise the
 * list fills with people who are already coming in on Thursday.
 *
 * Interval is per-patient where set, clinic default otherwise. The date maths
 * runs in SQL so the whole list comes back in one pass.
 */
function getPatientsDueForRecall(asOf) {
  const today = asOf || new Date().toISOString().slice(0, 10);
  const fallback = clinicRecallMonths();

  return db
    .prepare(
      `SELECT patients.*,
              COALESCE(patients.recall_interval_months, ?) AS recall_months,
              DATE(patients.last_visit,
                   '+' || COALESCE(patients.recall_interval_months, ?) || ' months') AS recall_due_date
       FROM patients
       WHERE patients.archived_at IS NULL
         AND patients.last_visit IS NOT NULL
         AND patients.last_visit != ''
         AND DATE(patients.last_visit,
                  '+' || COALESCE(patients.recall_interval_months, ?) || ' months') <= ?
         AND NOT EXISTS (
           SELECT 1 FROM appointments
           WHERE appointments.patient_id = patients.id
             AND appointments.appointment_date >= ?
             AND appointments.status NOT IN ('cancelled', 'no-show')
         )
       ORDER BY recall_due_date`
    )
    .all(fallback, fallback, fallback, today, today);
}

/**
 * Turn that list into reminders the front desk actually works through.
 *
 * Idempotent: a patient who already has a pending recall reminder is skipped,
 * so this can run on every launch without piling up duplicates.
 */
function createRecallReminders(asOf, createdBy) {
  const today = asOf || new Date().toISOString().slice(0, 10);
  const due = getPatientsDueForRecall(today);

  const hasPending = db.prepare(
    `SELECT 1 FROM patient_reminders
     WHERE patient_id = ? AND type = 'recall' AND status = 'pending' LIMIT 1`
  );

  return db.transaction(() => {
    let created = 0;
    let skipped = 0;
    for (const patient of due) {
      if (hasPending.get(patient.id)) {
        skipped += 1;
        continue;
      }
      addPatientReminder(patient.id, {
        type: 'recall',
        title: `Due for check-up (every ${patient.recall_months} months)`,
        // Overdue recalls are dated today rather than in the past, so they sit
        // at the top of a list sorted by due date instead of below live work.
        due_date: patient.recall_due_date > today ? patient.recall_due_date : today,
        priority: 'normal',
        notes: `Last visit ${patient.last_visit}.`,
        created_by: createdBy || null,
      });
      created += 1;
    }
    return { created, skipped, due: due.length };
  })();
}

// ============================================
// Insurance claims
// ============================================

/**
 * Every bill with an insurer's share on it, and where that claim has got to.
 *
 * A bill only counts as a claim once some of it is the insurer's to pay, so
 * insurance_portion is the filter rather than the patient merely having a
 * policy on file — a self-funded treatment for an insured patient is not a
 * claim.
 */
function getInsuranceClaims(status = null) {
  const clauses = ['billing.insurance_portion > 0', 'billing.voided_at IS NULL'];
  const params = [];
  if (status === 'outstanding') {
    // Everything still owed by an insurer: not yet sent, sent and unanswered,
    // or approved but unpaid. Rejected and paid are finished business.
    clauses.push("COALESCE(billing.claim_status, 'none') NOT IN ('paid', 'rejected')");
  } else if (status) {
    clauses.push("COALESCE(billing.claim_status, 'none') = ?");
    params.push(status);
  }

  return db
    .prepare(
      `SELECT billing.*,
              patients.first_name, patients.last_name, patients.patient_code,
              patients.insurer_name, patients.policy_number,
              (billing.insurance_portion - COALESCE(billing.claim_paid_amount, 0))
                AS claim_outstanding
       FROM billing
       LEFT JOIN patients ON patients.id = billing.patient_id
       WHERE ${clauses.join(' AND ')}
       ORDER BY COALESCE(billing.claim_submitted_at, billing.service_date, billing.created_at) DESC`
    )
    .all(...params);
}

function getInsuranceClaimSummary() {
  const row = db
    .prepare(
      `SELECT
         COUNT(*) AS count,
         COALESCE(SUM(billing.insurance_portion - COALESCE(billing.claim_paid_amount, 0)), 0)
           AS outstanding
       FROM billing
       WHERE billing.insurance_portion > 0 AND billing.voided_at IS NULL
         AND COALESCE(billing.claim_status, 'none') NOT IN ('paid', 'rejected')`
    )
    .get();
  return { count: row.count || 0, outstanding: row.outstanding || 0 };
}

/**
 * Move a claim along. Timestamps are stamped by the transition rather than
 * asked of the user, so "submitted" always means the day it was actually sent
 * from here.
 */
/**
 * Move a claim along, and take the insurer's money when they pay.
 *
 * Marking a claim paid used to write claim_paid_amount straight onto the row —
 * a number in a column nothing else read. The bill's balance did not move, the
 * payments table never saw it, and revenue reports could not count it. The
 * insurer's money is money: it goes through recordPayment like anyone else's,
 * tagged as coming from the insurer, and claim_paid_amount becomes a cache
 * derived from those rows rather than a figure typed on one screen.
 */
function updateClaimStatus(billingId, status, extra = {}) {
  const id = toNumber(billingId);
  const now = new Date().toISOString();
  return db.transaction(() => {
    const { claim_paid_amount: requested, ...rest } = extra;
    const updates = { claim_status: status, ...rest };

    if (status === 'submitted') {
      updates.claim_submitted_at = extra.claim_submitted_at || now;
      updates.claim_settled_at = null;
    } else if (status === 'paid' || status === 'rejected') {
      updates.claim_settled_at = extra.claim_settled_at || now;
    } else if (status === 'none') {
      updates.claim_submitted_at = null;
      updates.claim_settled_at = null;
    }

    updateBillingItem(id, updates);

    // Clearing a claim removes what the insurer paid towards it, so the two
    // cannot disagree.
    if (status === 'none') {
      db.prepare("DELETE FROM payments WHERE billing_id = ? AND payer = 'insurer'").run(id);
      syncBillingFromPayments(id);
    } else {
      // An insurer can pay part of a claim at any stage — approved and half
      // settled is an ordinary state — so a stated amount is honoured whatever
      // the status. Marking it paid with no amount means they paid it all.
      const row = db
        .prepare(
          `SELECT COALESCE(claim_paid_amount, 0) AS paid,
                  COALESCE(insurance_portion, 0) AS share
           FROM billing WHERE id = ?`
        )
        .get(id);
      let settled = null;
      if (requested !== undefined && requested !== null && requested !== '') {
        settled = Number(requested);
      } else if (status === 'paid') {
        settled = row.share;
      }

      if (settled !== null && Number.isFinite(settled)) {
        const topUp = round2(settled - row.paid);
        if (topUp > 0) {
          recordPayment(id, {
            amount: topUp,
            payer: 'insurer',
            method: 'insurance',
            paid_at: (extra.claim_settled_at || now).slice(0, 10),
            notes: 'Insurance claim payment',
            created_by: extra.created_by || null,
          });
        } else if (topUp < 0) {
          // Corrected downwards: drop the insurer rows and re-add the new total,
          // so the payments remain the single record of what they sent.
          db.prepare("DELETE FROM payments WHERE billing_id = ? AND payer = 'insurer'").run(id);
          syncBillingFromPayments(id);
          if (settled > 0) {
            recordPayment(id, {
              amount: settled,
              payer: 'insurer',
              method: 'insurance',
              paid_at: (extra.claim_settled_at || now).slice(0, 10),
              notes: 'Insurance claim payment (corrected)',
              created_by: extra.created_by || null,
            });
          }
        }
      }
    }

    return db.prepare('SELECT * FROM billing WHERE id = ?').get(id);
  })();
}

// ============================================
// Consent forms
// ============================================

function getConsentForms(patientId) {
  return db
    .prepare(
      `SELECT consent_forms.*, providers.name AS provider_name
       FROM consent_forms
       LEFT JOIN providers ON providers.id = consent_forms.provider_id
       WHERE consent_forms.patient_id = ?
       ORDER BY COALESCE(consent_forms.signed_at, consent_forms.created_at) DESC`
    )
    .all(toNumber(patientId));
}

function getConsentFormById(id) {
  return db.prepare('SELECT * FROM consent_forms WHERE id = ?').get(toNumber(id)) || null;
}

function addConsentForm(form) {
  if (!form || !form.patient_id) throw new Error('A consent form needs a patient');
  if (!form.title || !form.body) throw new Error('A consent form needs a title and body');
  const { columns, values } = collectFields('consent_forms', {
    ...form,
    created_at: new Date().toISOString(),
  });
  const result = db
    .prepare(
      `INSERT INTO consent_forms (${columns.join(', ')})
       VALUES (${columns.map(() => '?').join(', ')})`
    )
    .run(...values);
  return result.lastInsertRowid;
}

/**
 * A signed form is a record of what someone agreed to, so the text and the
 * signature are never editable afterwards — only the unsigned draft is.
 */
function updateConsentForm(id, updates) {
  const existing = getConsentFormById(id);
  if (!existing) return { updated: false, notFound: true };
  if (existing.signed_at) return { updated: false, signed: true };

  const { columns, values } = collectFields('consent_forms', updates, [
    'id',
    'patient_id',
    'created_at',
  ]);
  if (columns.length === 0) return { updated: false };
  db.prepare(
    `UPDATE consent_forms SET ${columns.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`
  ).run(...values, toNumber(id));
  return { updated: true };
}

const dentistPay = require('./dentist-pay.js')({
  getDb: () => db,
  toNumber,
  localDateStr,
  addExpense,
});

const patientExtras = require('./patient-extras.js')({
  getDb: () => db,
  toNumber,
  localDateStr,
  addTreatmentPlan,
  savePatientImageFile,
});

function deleteConsentForm(id) {
  db.prepare('DELETE FROM consent_forms WHERE id = ?').run(toNumber(id));
  return { deleted: true };
}

// ============================================
// Waitlist
// ============================================

// High first, then longest wait: someone who has been on the list a fortnight
// should be offered the slot before someone added this morning.
const WAITLIST_ORDER = `
  CASE waitlist.priority WHEN 'high' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END,
  waitlist.created_at`;

function getWaitlist(status = 'waiting') {
  const sql = `
    SELECT waitlist.*,
           patients.first_name, patients.last_name, patients.phone,
           patients.patient_code,
           providers.name AS provider_name
    FROM waitlist
    LEFT JOIN patients ON patients.id = waitlist.patient_id
    LEFT JOIN providers ON providers.id = waitlist.provider_id
    ${status ? 'WHERE waitlist.status = ?' : ''}
    ORDER BY ${WAITLIST_ORDER}`;
  return status ? db.prepare(sql).all(status) : db.prepare(sql).all();
}

function getWaitlistCount() {
  return db.prepare("SELECT COUNT(*) AS count FROM waitlist WHERE status = 'waiting'").get().count;
}

function addToWaitlist(entry) {
  if (!entry || !entry.patient_id) throw new Error('A waitlist entry needs a patient');
  const { columns, values } = collectFields('waitlist', {
    ...entry,
    status: 'waiting',
    created_at: new Date().toISOString(),
  });
  const result = db
    .prepare(
      `INSERT INTO waitlist (${columns.join(', ')})
       VALUES (${columns.map(() => '?').join(', ')})`
    )
    .run(...values);
  return result.lastInsertRowid;
}

function updateWaitlistEntry(id, updates) {
  const { columns, values } = collectFields('waitlist', updates, ['id', 'created_at']);
  if (columns.length === 0) return { updated: false };
  db.prepare(`UPDATE waitlist SET ${columns.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`).run(
    ...values,
    toNumber(id)
  );
  return { updated: true };
}

/**
 * Take someone off the list.
 *
 * 'booked' and 'removed' are kept rather than deleted so the row still says
 * what happened, and so a slot offered and taken can be told apart from one
 * the patient turned down.
 */
function resolveWaitlistEntry(id, status) {
  const next = status === 'booked' ? 'booked' : 'removed';
  db.prepare('UPDATE waitlist SET status = ?, resolved_at = ? WHERE id = ?').run(
    next,
    new Date().toISOString(),
    toNumber(id)
  );
  return { resolved: true, status: next };
}

function deleteWaitlistEntry(id) {
  db.prepare('DELETE FROM waitlist WHERE id = ?').run(toNumber(id));
  return { deleted: true };
}

function getPatientReminders(patientId) {
  return db
    .prepare(
      `SELECT pr.*, p.first_name, p.last_name, p.patient_code
     FROM patient_reminders pr
     JOIN patients p ON pr.patient_id = p.id
     WHERE pr.patient_id = ?
     ORDER BY
       CASE pr.status WHEN 'pending' THEN 0 ELSE 1 END,
       pr.due_date ASC,
       CASE pr.priority WHEN 'high' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END`
    )
    .all(toNumber(patientId));
}

function getAllPendingReminders() {
  const today = localDateStr();
  return db
    .prepare(
      `SELECT pr.*, p.first_name, p.last_name, p.patient_code
     FROM patient_reminders pr
     JOIN patients p ON pr.patient_id = p.id
     WHERE pr.status = 'pending'
     ORDER BY
       CASE WHEN pr.due_date < ? THEN 0 ELSE 1 END,
       pr.due_date ASC,
       CASE pr.priority WHEN 'high' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END`
    )
    .all(today);
}

function getPendingReminderCount() {
  return db
    .prepare("SELECT COUNT(*) as count FROM patient_reminders WHERE status = 'pending'")
    .get().count;
}

function addPatientReminder(patientId, reminder) {
  const createdAt = new Date().toISOString();
  const result = db
    .prepare(
      `INSERT INTO patient_reminders
       (patient_id, type, title, due_date, due_time, priority, status, notes, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`
    )
    .run(
      toNumber(patientId),
      reminder.type || 'other',
      reminder.title,
      reminder.due_date,
      reminder.due_time || null,
      reminder.priority || 'normal',
      reminder.notes || null,
      reminder.created_by ? toNumber(reminder.created_by) : null,
      createdAt
    );
  return {
    id: result.lastInsertRowid,
    patient_id: toNumber(patientId),
    ...reminder,
    status: 'pending',
    created_at: createdAt,
  };
}

function updateReminderStatus(id, status) {
  const completedAt = status === 'completed' ? new Date().toISOString() : null;
  db.prepare('UPDATE patient_reminders SET status = ?, completed_at = ? WHERE id = ?').run(
    status,
    completedAt,
    toNumber(id)
  );
}

function updateReminder(id, updates) {
  db.prepare(
    `UPDATE patient_reminders
     SET type = ?, title = ?, due_date = ?, due_time = ?, priority = ?, notes = ?
     WHERE id = ?`
  ).run(
    updates.type,
    updates.title,
    updates.due_date,
    updates.due_time || null,
    updates.priority || 'normal',
    updates.notes || null,
    toNumber(id)
  );
}

function deleteReminder(id) {
  db.prepare('DELETE FROM patient_reminders WHERE id = ?').run(toNumber(id));
}

// Analytics
function getPatientCount() {
  return db.prepare('SELECT COUNT(*) as count FROM patients WHERE archived_at IS NULL').get().count;
}

function getTodayAppointmentCount() {
  const today = localDateStr();
  return db
    .prepare('SELECT COUNT(*) as count FROM appointments WHERE appointment_date = ?')
    .get(today).count;
}

function getPendingBillingTotal() {
  // No status filter: a settled row contributes 0 by arithmetic, so this also
  // copes with rows whose stored status drifted from their numbers.
  const result = db
    .prepare(
      `SELECT COALESCE(SUM(${SQL_OUTSTANDING}), 0) AS total FROM billing WHERE voided_at IS NULL`
    )
    .get();
  return result.total || 0;
}

function getUpcomingAppointments(limit) {
  const today = localDateStr();
  return db
    .prepare(
      `SELECT * FROM appointments WHERE appointment_date >= ? AND status = 'scheduled' ORDER BY appointment_date, appointment_time LIMIT ?`
    )
    .all(today, limit || 5);
}

function getRecentPatients(limit) {
  return db
    .prepare(
      `SELECT * FROM patients WHERE archived_at IS NULL
       ORDER BY last_visit DESC LIMIT ?`
    )
    .all(limit || 5);
}

function getAllBillingItems() {
  return db
    .prepare(
      `SELECT billing.*, patients.first_name, patients.last_name, patients.phone,
     (patients.first_name || ' ' || patients.last_name) as patient_name,
     patients.patient_code
     FROM billing
     LEFT JOIN patients ON billing.patient_id = patients.id
     WHERE billing.voided_at IS NULL
     ORDER BY COALESCE(billing.service_date, billing.created_at) DESC`
    )
    .all();
}

function getBillingStats() {
  const now = new Date();
  const startOfMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;

  const outstanding = db
    .prepare(
      `SELECT COALESCE(SUM(${SQL_OUTSTANDING}), 0) AS total FROM billing WHERE voided_at IS NULL`
    )
    .get();
  // Genuinely money received this month, by the date it arrived — which is
  // what the payments table now records. This used to sum charges dated this
  // month that happened to be settled, which is a different figure.
  const paid = db
    .prepare('SELECT COALESCE(SUM(amount), 0) AS total FROM payments WHERE paid_at >= ?')
    .get(startOfMonth);

  return {
    totalOutstanding: outstanding.total || 0,
    paidThisMonth: paid.total || 0,
  };
}

function getAppointmentStats() {
  const total = db.prepare('SELECT COUNT(*) as count FROM appointments').get().count;
  const completed = db
    .prepare("SELECT COUNT(*) as count FROM appointments WHERE status = 'completed'")
    .get().count;
  const cancelled = db
    .prepare("SELECT COUNT(*) as count FROM appointments WHERE status = 'cancelled'")
    .get().count;
  return { total, completed, cancelled };
}

function getTreatmentStats() {
  return db
    .prepare(
      `SELECT procedure_name as name, COUNT(*) as count 
     FROM treatment_plans 
     GROUP BY procedure_name 
     ORDER BY count DESC 
     LIMIT 5`
    )
    .all();
}

// Procedure Templates
function getProcedureTemplates() {
  return db.prepare('SELECT * FROM procedure_templates ORDER BY category, code').all();
}

function getProcedureTemplateByCode(code) {
  return db.prepare('SELECT * FROM procedure_templates WHERE code = ?').get(code) || null;
}

function addProcedureTemplate(template) {
  const createdAt = new Date().toISOString();
  // Use INSERT OR IGNORE to avoid duplicate key errors
  const result = db
    .prepare(
      `INSERT OR IGNORE INTO procedure_templates (code, name, category, cost, is_custom, created_at, chart_condition) VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      template.code,
      template.name,
      template.category || null,
      template.cost || 0,
      template.is_custom !== undefined ? template.is_custom : 1,
      createdAt,
      template.chart_condition || null
    );
  return result.lastInsertRowid;
}

function updateProcedureTemplate(id, template) {
  db.prepare(
    `UPDATE procedure_templates SET code = ?, name = ?, category = ?, cost = ?, chart_condition = ? WHERE id = ?`
  ).run(
    template.code,
    template.name,
    template.category || null,
    template.cost || 0,
    template.chart_condition || null,
    toNumber(id)
  );
}

function deleteProcedureTemplate(id) {
  db.prepare('DELETE FROM procedure_templates WHERE id = ?').run(toNumber(id));
}

function getProcedureTemplateCount() {
  return db.prepare('SELECT COUNT(*) as count FROM procedure_templates').get().count;
}

function getBillingBalance(id) {
  const item = db
    .prepare('SELECT amount, discount, paid_amount FROM billing WHERE id = ?')
    .get(toNumber(id));
  return item ? outstandingFor(item) : 0;
}

// ============================================
// Inventory Functions
// ============================================

function getInventoryItems() {
  return db.prepare('SELECT * FROM inventory ORDER BY category, name').all();
}

function getInventoryItemById(id) {
  return db.prepare('SELECT * FROM inventory WHERE id = ?').get(toNumber(id)) || null;
}

function addInventoryItem(item) {
  const createdAt = new Date().toISOString();
  const result = db
    .prepare(
      `INSERT INTO inventory (name, category, quantity, unit, min_stock_level, unit_cost, supplier, notes, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      item.name,
      item.category || null,
      item.quantity || 0,
      item.unit || null,
      item.min_stock_level || 0,
      item.unit_cost || 0,
      item.supplier || null,
      item.notes || null,
      createdAt,
      createdAt
    );
  return result.lastInsertRowid;
}

function updateInventoryItem(id, item) {
  const updatedAt = new Date().toISOString();
  db.prepare(
    `UPDATE inventory SET name = ?, category = ?, quantity = ?, unit = ?, min_stock_level = ?, unit_cost = ?, supplier = ?, notes = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    item.name,
    item.category || null,
    item.quantity || 0,
    item.unit || null,
    item.min_stock_level || 0,
    item.unit_cost || 0,
    item.supplier || null,
    item.notes || null,
    updatedAt,
    toNumber(id)
  );
}

function deleteInventoryItem(id) {
  const itemId = toNumber(id);
  db.transaction(() => {
    // Keep the expense; it still happened, it just no longer points at a
    // stock item.
    db.prepare('UPDATE expenses SET inventory_id = NULL WHERE inventory_id = ?').run(itemId);
    db.prepare('DELETE FROM inventory WHERE id = ?').run(itemId);
  })();
}

function adjustInventoryStock(id, adjustment) {
  const updatedAt = new Date().toISOString();
  db.prepare('UPDATE inventory SET quantity = quantity + ?, updated_at = ? WHERE id = ?').run(
    adjustment,
    updatedAt,
    toNumber(id)
  );
}

function getLowStockItems() {
  return db
    .prepare(
      'SELECT * FROM inventory WHERE quantity <= min_stock_level AND min_stock_level > 0 ORDER BY quantity ASC'
    )
    .all();
}

// ============================================
// Expense Categories Functions
// ============================================

function getExpenseCategories() {
  return db.prepare('SELECT * FROM expense_categories ORDER BY name').all();
}

function addExpenseCategory(category) {
  const result = db
    .prepare('INSERT OR IGNORE INTO expense_categories (name, color, icon) VALUES (?, ?, ?)')
    .run(category.name, category.color || '#64748b', category.icon || null);
  return result.lastInsertRowid;
}

function updateExpenseCategory(id, category) {
  db.prepare('UPDATE expense_categories SET name = ?, color = ?, icon = ? WHERE id = ?').run(
    category.name,
    category.color || '#64748b',
    category.icon || null,
    toNumber(id)
  );
}

function deleteExpenseCategory(id) {
  db.prepare('DELETE FROM expense_categories WHERE id = ?').run(toNumber(id));
}

// ============================================
// Expenses Functions
// ============================================

function getExpenses(dateRange = null) {
  if (dateRange && dateRange.start && dateRange.end) {
    return db
      .prepare(
        `SELECT expenses.*, inventory.name as inventory_name
       FROM expenses
       LEFT JOIN inventory ON expenses.inventory_id = inventory.id
       WHERE expense_date BETWEEN ? AND ?
       ORDER BY expense_date DESC, created_at DESC`
      )
      .all(dateRange.start, dateRange.end);
  }
  return db
    .prepare(
      `SELECT expenses.*, inventory.name as inventory_name
     FROM expenses
     LEFT JOIN inventory ON expenses.inventory_id = inventory.id
     ORDER BY expense_date DESC, created_at DESC`
    )
    .all();
}

function getExpenseById(id) {
  return (
    db
      .prepare(
        `SELECT expenses.*, inventory.name as inventory_name
     FROM expenses
     LEFT JOIN inventory ON expenses.inventory_id = inventory.id
     WHERE expenses.id = ?`
      )
      .get(toNumber(id)) || null
  );
}

function addExpense(expense) {
  const createdAt = new Date().toISOString();
  const result = db
    .prepare(
      `INSERT INTO expenses (category, description, amount, expense_date, inventory_id, receipt_ref, notes, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      expense.category,
      expense.description || null,
      expense.amount,
      expense.expense_date || createdAt.split('T')[0],
      expense.inventory_id || null,
      expense.receipt_ref || null,
      expense.notes || null,
      createdAt
    );
  return result.lastInsertRowid;
}

function updateExpense(id, expense) {
  db.prepare(
    `UPDATE expenses SET category = ?, description = ?, amount = ?, expense_date = ?, inventory_id = ?, receipt_ref = ?, notes = ?
     WHERE id = ?`
  ).run(
    expense.category,
    expense.description || null,
    expense.amount,
    expense.expense_date || null,
    expense.inventory_id || null,
    expense.receipt_ref || null,
    expense.notes || null,
    toNumber(id)
  );
}

function deleteExpense(id) {
  db.prepare('DELETE FROM expenses WHERE id = ?').run(toNumber(id));
}

function getExpensesByCategory(category, dateRange = null) {
  if (dateRange && dateRange.start && dateRange.end) {
    return db
      .prepare(
        'SELECT * FROM expenses WHERE category = ? AND expense_date BETWEEN ? AND ? ORDER BY expense_date DESC'
      )
      .all(category, dateRange.start, dateRange.end);
  }
  return db
    .prepare('SELECT * FROM expenses WHERE category = ? ORDER BY expense_date DESC')
    .all(category);
}

function getExpenseSummary(dateRange = null) {
  let query = `
    SELECT category, SUM(amount) as total, COUNT(*) as count
    FROM expenses
  `;

  if (dateRange && dateRange.start && dateRange.end) {
    query += ` WHERE expense_date BETWEEN ? AND ?`;
    query += ` GROUP BY category ORDER BY total DESC`;
    return db.prepare(query).all(dateRange.start, dateRange.end);
  }

  query += ` GROUP BY category ORDER BY total DESC`;
  return db.prepare(query).all();
}

function getTotalExpenses(dateRange = null) {
  if (dateRange && dateRange.start && dateRange.end) {
    const result = db
      .prepare('SELECT SUM(amount) as total FROM expenses WHERE expense_date BETWEEN ? AND ?')
      .get(dateRange.start, dateRange.end);
    return result.total || 0;
  }
  const result = db.prepare('SELECT SUM(amount) as total FROM expenses').get();
  return result.total || 0;
}

// ============================================
// Labs Functions
// ============================================

function getLabs() {
  return db.prepare('SELECT * FROM labs ORDER BY name').all();
}

function getLabById(id) {
  return db.prepare('SELECT * FROM labs WHERE id = ?').get(toNumber(id)) || null;
}

function addLab(lab) {
  const createdAt = new Date().toISOString();
  const result = db
    .prepare(
      `INSERT INTO labs (name, contact_person, phone, email, address, notes, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      lab.name,
      lab.contact_person || null,
      lab.phone || null,
      lab.email || null,
      lab.address || null,
      lab.notes || null,
      createdAt
    );
  return result.lastInsertRowid;
}

function updateLab(id, lab) {
  db.prepare(
    `UPDATE labs SET name = ?, contact_person = ?, phone = ?, email = ?, address = ?, notes = ?
     WHERE id = ?`
  ).run(
    lab.name,
    lab.contact_person || null,
    lab.phone || null,
    lab.email || null,
    lab.address || null,
    lab.notes || null,
    toNumber(id)
  );
}

function deleteLab(id) {
  const labId = toNumber(id);
  db.transaction(() => {
    // Lab requests are clinical history; unlink them rather than losing them.
    db.prepare('UPDATE lab_requests SET lab_id = NULL WHERE lab_id = ?').run(labId);
    db.prepare('DELETE FROM labs WHERE id = ?').run(labId);
  })();
}

// ============================================
// Lab Requests Functions
// ============================================

function getLabRequests(patientId = null) {
  if (patientId) {
    return db
      .prepare(
        `SELECT lab_requests.*, 
              patients.first_name, patients.last_name,
              (patients.first_name || ' ' || patients.last_name) as patient_name,
              labs.name as lab_name, labs.phone as lab_phone
       FROM lab_requests
       LEFT JOIN patients ON lab_requests.patient_id = patients.id
       LEFT JOIN labs ON lab_requests.lab_id = labs.id
       WHERE lab_requests.patient_id = ?
       ORDER BY lab_requests.created_at DESC`
      )
      .all(toNumber(patientId));
  }
  return db
    .prepare(
      `SELECT lab_requests.*, 
            patients.first_name, patients.last_name,
            (patients.first_name || ' ' || patients.last_name) as patient_name,
            labs.name as lab_name, labs.phone as lab_phone
     FROM lab_requests
     LEFT JOIN patients ON lab_requests.patient_id = patients.id
     LEFT JOIN labs ON lab_requests.lab_id = labs.id
     ORDER BY lab_requests.created_at DESC`
    )
    .all();
}

function getLabRequestById(id) {
  return (
    db
      .prepare(
        `SELECT lab_requests.*, 
            patients.first_name, patients.last_name, patients.dob,
            (patients.first_name || ' ' || patients.last_name) as patient_name,
            labs.name as lab_name, labs.phone as lab_phone, labs.email as lab_email, labs.address as lab_address
     FROM lab_requests
     LEFT JOIN patients ON lab_requests.patient_id = patients.id
     LEFT JOIN labs ON lab_requests.lab_id = labs.id
     WHERE lab_requests.id = ?`
      )
      .get(toNumber(id)) || null
  );
}

function addLabRequest(request) {
  const createdAt = new Date().toISOString();
  const result = db
    .prepare(
      `INSERT INTO lab_requests (patient_id, lab_id, request_type, teeth, shade, shade_map, material, due_date, status, special_instructions, cost, sent_date, received_date, provider_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      toNumber(request.patient_id),
      request.lab_id ? toNumber(request.lab_id) : null,
      request.request_type,
      request.teeth || null,
      request.shade || null,
      // Stored as JSON: { "11": { cervical, middle, incisal }, ... }
      request.shade_map ? JSON.stringify(request.shade_map) : null,
      request.material || null,
      request.due_date || null,
      request.status || 'pending',
      request.special_instructions || null,
      request.cost || null,
      request.sent_date || null,
      request.received_date || null,
      // Not said at all, as opposed to left blank: work it out.
      request.provider_id === undefined
        ? dentistOnDay(request.patient_id, localDateStr())
        : request.provider_id
          ? toNumber(request.provider_id)
          : null,
      createdAt
    );
  return result.lastInsertRowid;
}

function updateLabRequest(id, request) {
  db.prepare(
    `UPDATE lab_requests SET lab_id = ?, request_type = ?, teeth = ?, shade = ?, shade_map = ?, material = ?, due_date = ?, status = ?, special_instructions = ?, cost = ?, sent_date = ?, received_date = ?
     WHERE id = ?`
  ).run(
    request.lab_id ? toNumber(request.lab_id) : null,
    request.request_type,
    request.teeth || null,
    request.shade || null,
    request.shade_map ? JSON.stringify(request.shade_map) : null,
    request.material || null,
    request.due_date || null,
    request.status || 'pending',
    request.special_instructions || null,
    request.cost || null,
    request.sent_date || null,
    request.received_date || null,
    toNumber(id)
  );
  // Only when said: a caller that does not know about it must not clear it.
  if (request.provider_id !== undefined) {
    db.prepare('UPDATE lab_requests SET provider_id = ? WHERE id = ?').run(
      request.provider_id ? toNumber(request.provider_id) : null,
      toNumber(id)
    );
  }
}

function deleteLabRequest(id) {
  db.prepare('DELETE FROM lab_requests WHERE id = ?').run(toNumber(id));
}

function getLabRequestsByStatus(status) {
  return db
    .prepare(
      `SELECT lab_requests.*, 
            patients.first_name, patients.last_name,
            (patients.first_name || ' ' || patients.last_name) as patient_name,
            labs.name as lab_name, labs.phone as lab_phone
     FROM lab_requests
     LEFT JOIN patients ON lab_requests.patient_id = patients.id
     LEFT JOIN labs ON lab_requests.lab_id = labs.id
     WHERE lab_requests.status = ?
     ORDER BY lab_requests.due_date ASC`
    )
    .all(status);
}

function getPendingLabRequests() {
  return db
    .prepare(
      `SELECT lab_requests.*, 
            patients.first_name, patients.last_name,
            (patients.first_name || ' ' || patients.last_name) as patient_name,
            labs.name as lab_name, labs.phone as lab_phone
     FROM lab_requests
     LEFT JOIN patients ON lab_requests.patient_id = patients.id
     LEFT JOIN labs ON lab_requests.lab_id = labs.id
     WHERE lab_requests.status NOT IN ('received', 'delivered')
     ORDER BY lab_requests.due_date ASC`
    )
    .all();
}

function getLabRequestCount() {
  return db.prepare('SELECT COUNT(*) as count FROM lab_requests').get().count;
}

function getPendingLabRequestCount() {
  return db
    .prepare(
      "SELECT COUNT(*) as count FROM lab_requests WHERE status NOT IN ('received', 'delivered')"
    )
    .get().count;
}

/**
 * Copy the whole database to a file, using SQLite's own backup API.
 *
 * The JSON export in services/backup.js covers eight tables out of twenty-one
 * — it silently omits notes, instructions, reminders, inventory, expenses,
 * categories, labs, lab requests, providers, payment plans, installments,
 * users and settings — so restoring from it loses all of that. This copies
 * everything, and is WAL-safe: db.backup() takes a consistent snapshot even
 * while the app is running, which a plain file copy does not.
 */
function backupDatabaseTo(destPath) {
  return db.backup(destPath);
}

/** Open some other database file. Used to check a backup before restoring it. */
function openDatabaseFile(file) {
  return new Database(file, { fileMustExist: true });
}

/** Let go of the files so they can be replaced. initDatabase opens them again. */
function closeDatabase() {
  if (db && db.open) db.close();
  db = null;
  tableColumnsCache.clear();
}

/** Every payment row as stored, for the JSON export. */
function getAllPayments() {
  return db.prepare('SELECT * FROM payments ORDER BY id').all();
}

/**
 * Add the contents of a JSON export to this database.
 *
 * The screen used to do this one row at a time through the ordinary "add"
 * functions. Those start every charge at nothing paid, so every settled bill
 * came back as owed, and nothing checked whether a charge was already here, so
 * importing twice doubled what everybody owed.
 *
 * Rows are written as they were, payments are brought across with their bills,
 * and anything already present is left alone. It is one transaction: a file
 * that fails half way changes nothing.
 */
function importBackupData(data = {}) {
  const list = (key) => (Array.isArray(data[key]) ? data[key] : []);
  const results = {};
  const tally = (key) => (results[key] = { added: 0, skipped: 0 });
  const same = (a) =>
    String(a ?? '')
      .trim()
      .toLowerCase();

  const insert = (table, row) => {
    const { columns, values } = collectFields(table, row, ['id']);
    return db
      .prepare(
        `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`
      )
      .run(...values).lastInsertRowid;
  };

  // Ids belong to the database that made the file. Match people and companies
  // by name; an id that matches nobody here is dropped rather than guessed.
  const byName = (table) => {
    const here = new Map(
      db
        .prepare(`SELECT id, name FROM ${table}`)
        .all()
        .map((r) => [same(r.name), r.id])
    );
    const theirs = new Map(list(table).map((r) => [r.id, same(r.name)]));
    return (id, name) => here.get(same(name) || theirs.get(id)) ?? null;
  };

  return db.transaction(() => {
    const providerFor = byName('providers');
    const insurerFor = byName('insurers');
    const patientIds = new Map();
    const planIds = new Map();

    const patients = tally('patients');
    const existing = db.prepare('SELECT * FROM patients').all();
    for (const patient of list('patients')) {
      const match = existing.find(
        (p) =>
          same(p.first_name) === same(patient.first_name) &&
          same(p.last_name) === same(patient.last_name) &&
          same(p.dob) === same(patient.dob) &&
          same(p.phone) === same(patient.phone)
      );
      if (match) {
        patientIds.set(patient.id, match.id);
        patients.skipped++;
        continue;
      }
      const taken = db
        .prepare('SELECT 1 FROM patients WHERE patient_code = ?')
        .get(patient.patient_code ?? null);
      patientIds.set(
        patient.id,
        insert('patients', {
          ...patient,
          patient_code:
            patient.patient_code && !taken ? patient.patient_code : generatePatientCode(),
          insurer_id: insurerFor(patient.insurer_id, patient.insurer_name),
          registered_at: patient.registered_at || localDateStr(),
        })
      );
      patients.added++;
    }

    // Adds the rows of one table that are not here yet. Rows are counted rather
    // than merely looked up, so two genuinely identical charges both survive.
    const merge = (key, table, identity, prepare = (row) => row, onAdded = () => {}) => {
      const count = tally(key);
      const present = new Map();
      const signature = (row, patientId) =>
        JSON.stringify([patientId, ...identity.map((f) => String(row[f] ?? ''))]);
      const seen = db.prepare(`SELECT * FROM ${table}`).all();
      for (const row of seen) {
        const s = signature(row, row.patient_id);
        present.set(s, [...(present.get(s) || []), row.id]);
      }
      for (const row of list(key)) {
        const patientId = patientIds.get(row.patient_id);
        if (!patientId) {
          count.skipped++;
          continue;
        }
        const already = present.get(signature(row, patientId));
        if (already?.length) {
          onAdded(row, already.shift(), false);
          count.skipped++;
          continue;
        }
        onAdded(row, insert(table, prepare({ ...row, patient_id: patientId })), true);
        count.added++;
      }
    };

    merge(
      'appointments',
      'appointments',
      ['appointment_date', 'appointment_time', 'type'],
      (row) => ({ ...row, provider_id: providerFor(row.provider_id, row.provider_name) })
    );
    merge(
      'treatmentPlans',
      'treatment_plans',
      ['created_at', 'procedure_name', 'teeth', 'cost'],
      undefined,
      (row, id) => planIds.set(row.id, id)
    );
    merge('prescriptions', 'prescriptions', ['created_at', 'medication', 'dosage']);
    merge('patientImages', 'patient_images', ['created_at', 'file_name']);

    const payments = new Map();
    for (const payment of list('payments')) {
      payments.set(payment.billing_id, [...(payments.get(payment.billing_id) || []), payment]);
    }
    merge(
      'billing',
      'billing',
      ['created_at', 'description', 'amount'],
      (row) => ({
        ...row,
        treatment_plan_id: planIds.get(row.treatment_plan_id) ?? null,
        insurer_id: insurerFor(row.insurer_id),
        provider_id: providerFor(row.provider_id),
        voided_by: null,
      }),
      (row, billingId, added) => {
        if (!added) return;
        const patient_id = patientIds.get(row.patient_id);
        let rows = payments.get(row.id);
        if (!Array.isArray(data.payments)) {
          // Files made before payments were exported hold only the totals.
          const received = (amount, payer) => ({
            amount: Number(amount) || 0,
            payer,
            kind: 'payment',
            paid_at: String(row.service_date || row.created_at || localDateStr()).slice(0, 10),
            notes: 'Imported total. The original payment date was not in the file.',
          });
          rows = [
            received(row.paid_amount, 'patient'),
            received(row.claim_paid_amount, 'insurer'),
          ].filter((p) => p.amount > 0);
        }
        const paymentIds = new Map();
        for (const payment of rows || []) {
          paymentIds.set(
            payment.id,
            insert('payments', {
              ...payment,
              billing_id: billingId,
              patient_id,
              refund_of: paymentIds.get(payment.refund_of) ?? null,
              created_by: null,
            })
          );
        }
        syncBillingFromPayments(billingId);
      }
    );

    const charts = tally('dentalCharts');
    for (const chart of list('dentalCharts')) {
      const patientId = patientIds.get(chart.patient_id);
      const has = db
        .prepare('SELECT 1 FROM dental_charts WHERE patient_id = ?')
        .get(patientId ?? null);
      if (!patientId || has) {
        charts.skipped++;
        continue;
      }
      insert('dental_charts', { ...chart, patient_id: patientId });
      charts.added++;
    }

    const procedures = tally('procedureTemplates');
    for (const procedure of list('procedureTemplates')) {
      if (
        db.prepare('SELECT 1 FROM procedure_templates WHERE code = ?').get(procedure.code ?? null)
      ) {
        procedures.skipped++;
        continue;
      }
      insert('procedure_templates', { ...procedure, is_custom: 1 });
      procedures.added++;
    }
    return results;
  })();
}

function getDatabaseTableCounts() {
  const tables = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
    .all();
  const counts = {};
  tables.forEach(({ name }) => {
    counts[name] = db.prepare(`SELECT COUNT(*) AS n FROM "${name}"`).get().n;
  });
  return counts;
}

// ============================================
// Settings Functions
// ============================================

function getSetting(key) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? row.value : null;
}

function setSetting(key, value) {
  db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run(key, value);
}

function getClinicInfo() {
  const value = getSetting('clinicInfo');
  if (value) {
    try {
      return JSON.parse(value);
    } catch {
      return null;
    }
  }
  return null;
}

function setClinicInfo(info) {
  setSetting('clinicInfo', JSON.stringify(info));
}

// ============================================
// Users Functions
// ============================================

// Every user column except `password`. These three readers are reachable from
// the renderer and, in browser mode, from the network, so the bcrypt hash must
// never be in their result. authenticateUser and changePassword read the hash
// with their own queries and strip it before returning.
const USER_SAFE_COLUMNS = 'id, username, name, email, role, created_at, must_change_password';

function getUsers() {
  return db.prepare(`SELECT ${USER_SAFE_COLUMNS} FROM users ORDER BY name`).all();
}

function getUserById(id) {
  return (
    db.prepare(`SELECT ${USER_SAFE_COLUMNS} FROM users WHERE id = ?`).get(toNumber(id)) || null
  );
}

function getUserByUsername(username) {
  return (
    db.prepare(`SELECT ${USER_SAFE_COLUMNS} FROM users WHERE username = ?`).get(username) || null
  );
}

async function addUser(user) {
  const createdAt = new Date().toISOString();
  const passwordHash = await bcrypt.hash(user.password, BCRYPT_ROUNDS);
  const result = db
    .prepare(
      `INSERT INTO users (username, password, name, email, role, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(
      user.username,
      passwordHash,
      user.name || null,
      user.email || null,
      user.role || 'receptionist',
      createdAt
    );
  return result.lastInsertRowid;
}

async function updateUser(id, user) {
  // Build dynamic update query
  const fields = [];
  const values = [];

  if (user.name !== undefined) {
    fields.push('name = ?');
    values.push(user.name);
  }
  if (user.email !== undefined) {
    fields.push('email = ?');
    values.push(user.email);
  }
  if (user.role !== undefined) {
    fields.push('role = ?');
    values.push(user.role);
  }
  if (user.password !== undefined) {
    fields.push('password = ?');
    values.push(await bcrypt.hash(user.password, BCRYPT_ROUNDS));
  }

  if (fields.length === 0) return;

  values.push(toNumber(id));
  db.prepare(`UPDATE users SET ${fields.join(', ')} WHERE id = ?`).run(...values);
}

function deleteUser(id) {
  const userId = toNumber(id);
  db.transaction(() => {
    // The audit log outlives the account it describes — that is the point of
    // an audit log — so detach the rows rather than cascading. `username` is
    // denormalised onto each entry, so the trail stays readable.
    db.prepare('UPDATE activity_log SET user_id = NULL WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM users WHERE id = ?').run(userId);
  })();
}

async function authenticateUser(username, password) {
  const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
  if (!user) return null;
  const isValid = await bcrypt.compare(password, user.password);
  if (!isValid) return null;
  // Return user without password hash
  const { password: _pw, ...safeUser } = user;
  return safeUser;
}

async function changePassword(userId, currentPassword, newPassword) {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(toNumber(userId));
  if (!user) return { success: false, error: 'User not found' };
  const isValid = await bcrypt.compare(currentPassword, user.password);
  if (!isValid) return { success: false, error: 'Current password is incorrect' };
  const newHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
  db.prepare('UPDATE users SET password = ?, must_change_password = 0 WHERE id = ?').run(
    newHash,
    toNumber(userId)
  );
  return { success: true };
}

// ============================================
// Remembered Devices
// ============================================

const crypto = require('crypto');

const hashToken = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');

/** Let a device stay signed in. Stores a hash, never the pass itself. */
function rememberDevice(token, userId, label) {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT OR REPLACE INTO remembered_devices
       (token_hash, user_id, label, created_at, last_used_at)
     VALUES (?, ?, ?, ?, ?)`
  ).run(hashToken(token), toNumber(userId), label || null, now, now);
  return { remembered: true };
}

/** Resolve a device pass back to its user, or null. */
function findRememberedDevice(token) {
  const row = db
    .prepare(
      `SELECT d.token_hash, d.user_id, d.label, u.username, u.role
       FROM remembered_devices d
       JOIN users u ON u.id = d.user_id
       WHERE d.token_hash = ?`
    )
    .get(hashToken(token));
  if (!row) return null;
  db.prepare('UPDATE remembered_devices SET last_used_at = ? WHERE token_hash = ?').run(
    new Date().toISOString(),
    row.token_hash
  );
  return { userId: row.user_id, username: row.username, role: row.role, label: row.label };
}

function forgetDevice(token) {
  const result = db
    .prepare('DELETE FROM remembered_devices WHERE token_hash = ?')
    .run(hashToken(token));
  return { forgotten: result.changes > 0 };
}

/**
 * Keep an ordinary browser session across a restart of the desktop app.
 *
 * The LAN server runs inside the Electron app, and its sessions lived in a Map
 * — so closing DentCare on the front-desk PC signed out every tablet in the
 * building mid-task. A device told to stay signed in already survived, via the
 * table above; an ordinary one did not, and the person on it had no idea why.
 *
 * Only a hash is stored, exactly as for a remembered device: a copy of this
 * database cannot be used to impersonate anyone. Unlike a remembered device
 * these carry an expiry and are swept, so an abandoned session still dies on
 * schedule rather than becoming a permanent key.
 */
function saveServerSession(token, session) {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT OR REPLACE INTO server_sessions (token_hash, user_id, expires_at, created_at, last_used_at)
     VALUES (?, ?, ?, ?, ?)`
  ).run(
    hashToken(token),
    toNumber(session.userId),
    // Infinity has no SQL equivalent; "no expiry" is stored as null.
    Number.isFinite(session.expiresAt) ? new Date(session.expiresAt).toISOString() : null,
    now,
    now
  );
  return { saved: true };
}

/** Resolve a stored session back to its user, or null if gone or expired. */
function findServerSession(token) {
  const hash = hashToken(token);
  const row = db
    .prepare(
      `SELECT s.token_hash, s.user_id, s.expires_at, u.username, u.role
       FROM server_sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get(hash);
  if (!row) return null;

  if (row.expires_at && new Date(row.expires_at).getTime() < Date.now()) {
    db.prepare('DELETE FROM server_sessions WHERE token_hash = ?').run(hash);
    return null;
  }

  db.prepare('UPDATE server_sessions SET last_used_at = ? WHERE token_hash = ?').run(
    new Date().toISOString(),
    hash
  );
  return { userId: row.user_id, username: row.username, role: row.role };
}

/** Push an active session's expiry out, so a busy client is not signed out. */
function touchServerSession(token, expiresAt) {
  db.prepare(
    'UPDATE server_sessions SET expires_at = ?, last_used_at = ? WHERE token_hash = ?'
  ).run(
    Number.isFinite(expiresAt) ? new Date(expiresAt).toISOString() : null,
    new Date().toISOString(),
    hashToken(token)
  );
}

function deleteServerSession(token) {
  const result = db
    .prepare('DELETE FROM server_sessions WHERE token_hash = ?')
    .run(hashToken(token));
  return { deleted: result.changes > 0 };
}

/** Clear out sessions nobody is coming back to. Called on a timer. */
function purgeExpiredServerSessions() {
  const result = db
    .prepare('DELETE FROM server_sessions WHERE expires_at IS NOT NULL AND expires_at < ?')
    .run(new Date().toISOString());
  return result.changes;
}

/** Revoke by row, for the list in Settings where the pass itself is unknown. */
function forgetDeviceByHash(tokenHash) {
  const result = db
    .prepare('DELETE FROM remembered_devices WHERE token_hash = ?')
    .run(String(tokenHash));
  return { forgotten: result.changes > 0 };
}

function getRememberedDevices() {
  return db
    .prepare(
      `SELECT d.token_hash, d.user_id, d.label, d.created_at, d.last_used_at,
              u.username, u.name
       FROM remembered_devices d
       JOIN users u ON u.id = d.user_id
       ORDER BY d.last_used_at DESC`
    )
    .all();
}

// ============================================
// Activity Log Functions
// ============================================

const ACTIVITY_LOG_MAX = 5000;
const ACTIVITY_LOG_TRIM = 4000; // trim to this size when limit is hit

function logActivity(activity) {
  const timestamp = activity.timestamp || new Date().toISOString();
  db.prepare(
    `INSERT INTO activity_log (user_id, username, action, description, timestamp)
     VALUES (?, ?, ?, ?, ?)`
  ).run(
    activity.user_id || null,
    activity.username || null,
    activity.action,
    activity.description || null,
    timestamp
  );
  // Rotate log when it exceeds the maximum
  const count = db.prepare('SELECT COUNT(*) as count FROM activity_log').get().count;
  if (count > ACTIVITY_LOG_MAX) {
    db.prepare(
      `DELETE FROM activity_log WHERE id IN (
         SELECT id FROM activity_log ORDER BY timestamp ASC LIMIT ?
       )`
    ).run(count - ACTIVITY_LOG_TRIM);
  }
}

function getActivityLog(limit = 100, userId = null, action = null, offset = 0) {
  let query = 'SELECT * FROM activity_log WHERE 1=1';
  const params = [];
  if (userId) {
    query += ' AND user_id = ?';
    params.push(toNumber(userId));
  }
  if (action) {
    query += ' AND action LIKE ?';
    params.push(`%${action}%`);
  }
  query += ' ORDER BY timestamp DESC LIMIT ? OFFSET ?';
  params.push(limit, offset);
  return db.prepare(query).all(...params);
}

function countActivityLog(userId = null, action = null) {
  let query = 'SELECT COUNT(*) as count FROM activity_log WHERE 1=1';
  const params = [];
  if (userId) {
    query += ' AND user_id = ?';
    params.push(toNumber(userId));
  }
  if (action) {
    query += ' AND action LIKE ?';
    params.push(`%${action}%`);
  }
  return db.prepare(query).get(...params).count;
}

function getOverdueBillingPatients(daysPastDue = 30) {
  const row = db
    .prepare(
      `
    SELECT
      COUNT(DISTINCT patient_id) AS patient_count,
      COALESCE(SUM(amount - COALESCE(paid_amount, 0)), 0) AS total_amount
    FROM billing
    WHERE status != 'paid' AND voided_at IS NULL
      AND (
        (due_date IS NOT NULL AND due_date != '' AND due_date < date('now'))
        OR (
          (due_date IS NULL OR due_date = '')
          AND service_date IS NOT NULL AND service_date != ''
          AND service_date < date('now', '-' || ? || ' days')
        )
      )
  `
    )
    .get(daysPastDue);
  return { patientCount: row?.patient_count || 0, totalAmount: row?.total_amount || 0 };
}

// ============================================
// Providers Functions
// ============================================

function getProviders() {
  return db.prepare('SELECT * FROM providers ORDER BY name').all();
}

function getProviderById(id) {
  return db.prepare('SELECT * FROM providers WHERE id = ?').get(toNumber(id)) || null;
}

/**
 * Add a provider.
 *
 * Built from the live schema like patients and appointments, rather than a
 * hand-written column list binding raw form values. The form sends is_active as
 * a true/false, and SQLite refuses to bind a boolean at all — so every attempt
 * to add a provider threw, the renderer swallowed it, and the app reported
 * success while saving nothing. normaliseValue turns it into 1 or 0.
 */
function addProvider(provider) {
  if (!provider || !provider.name) throw new Error('A provider needs a name');
  const { columns, values } = collectFields('providers', {
    is_active: 1,
    color: '#0ea5e9',
    ...provider,
    created_at: new Date().toISOString(),
  });
  const result = db
    .prepare(
      `INSERT INTO providers (${columns.join(', ')})
       VALUES (${columns.map(() => '?').join(', ')})`
    )
    .run(...values);
  return result.lastInsertRowid;
}

function updateProvider(id, provider) {
  if (!provider || typeof provider !== 'object') return 0;
  const { columns, values } = collectFields('providers', provider, ['created_at']);
  if (columns.length === 0) return 0;
  const now = db.prepare('SELECT is_active FROM providers WHERE id = ?').get(toNumber(id));
  const wasActive = 'is_active' in provider ? now?.is_active !== 0 : Boolean(provider.is_active);
  const result = db
    .prepare(`UPDATE providers SET ${columns.map((col) => `${col} = ?`).join(', ')} WHERE id = ?`)
    .run(...values, toNumber(id));
  if (wasActive && !provider.is_active) dentistPay.dentistLeft(id);
  if (!wasActive && provider.is_active) dentistPay.dentistReturned(id);
  return result.changes;
}

function deleteProvider(id) {
  // What they were paid would vanish from the pay report with them.
  if (db.prepare('SELECT 1 FROM dentist_payouts WHERE provider_id = ?').get(toNumber(id))) {
    throw new Error(
      'Payments to this dentist are on record. Edit them and turn off Active instead.'
    );
  }
  if (dentistPay.owedNow(id) !== 0) {
    throw new Error(
      'This dentist is still owed money. Settle it in Reports, or edit them and turn off Active.'
    );
  }
  db.prepare('DELETE FROM dentist_pay WHERE provider_id = ?').run(toNumber(id));
  db.prepare('DELETE FROM providers WHERE id = ?').run(toNumber(id));
}

// ============================================
// Payment Plans Functions
// ============================================

function getPaymentPlans(patientId = null) {
  if (patientId) {
    return db
      .prepare(
        `SELECT payment_plans.*, billing.description as billing_description
       FROM payment_plans
       LEFT JOIN billing ON payment_plans.billing_id = billing.id
       WHERE payment_plans.patient_id = ?
       ORDER BY payment_plans.created_at DESC`
      )
      .all(toNumber(patientId));
  }
  return db
    .prepare(
      `SELECT payment_plans.*, billing.description as billing_description,
            patients.first_name, patients.last_name,
            (patients.first_name || ' ' || patients.last_name) as patient_name
     FROM payment_plans
     LEFT JOIN billing ON payment_plans.billing_id = billing.id
     LEFT JOIN patients ON payment_plans.patient_id = patients.id
     ORDER BY payment_plans.created_at DESC`
    )
    .all();
}

function getPaymentPlanById(id) {
  return (
    db
      .prepare(
        `SELECT payment_plans.*, billing.description as billing_description
     FROM payment_plans
     LEFT JOIN billing ON payment_plans.billing_id = billing.id
     WHERE payment_plans.id = ?`
      )
      .get(toNumber(id)) || null
  );
}

function addPaymentPlan(plan) {
  const createdAt = new Date().toISOString();
  const result = db
    .prepare(
      `INSERT INTO payment_plans (patient_id, billing_id, total_amount, installments, installment_amount, frequency, start_date, status, notes, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      toNumber(plan.patient_id),
      plan.billing_id ? toNumber(plan.billing_id) : null,
      plan.total_amount,
      plan.installments,
      plan.installment_amount,
      plan.frequency || 'monthly',
      plan.start_date,
      plan.status || 'active',
      plan.notes || null,
      createdAt
    );
  return result.lastInsertRowid;
}

function updatePaymentPlan(id, plan) {
  db.prepare(
    `UPDATE payment_plans SET status = ?, notes = ?, paid_installments = ?
     WHERE id = ?`
  ).run(plan.status || 'active', plan.notes || null, plan.paid_installments || 0, toNumber(id));
}

function deletePaymentPlan(id) {
  // Delete associated installments first
  db.prepare('DELETE FROM payment_installments WHERE plan_id = ?').run(toNumber(id));
  db.prepare('DELETE FROM payment_plans WHERE id = ?').run(toNumber(id));
}

function getPaymentInstallments(planId) {
  return db
    .prepare('SELECT * FROM payment_installments WHERE plan_id = ? ORDER BY due_date')
    .all(toNumber(planId));
}

function addPaymentInstallment(installment) {
  const result = db
    .prepare(
      `INSERT INTO payment_installments (plan_id, amount, due_date, status, paid_date, notes)
     VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(
      toNumber(installment.plan_id),
      installment.amount,
      installment.due_date,
      installment.status || 'pending',
      installment.paid_date || null,
      installment.notes || null
    );
  return result.lastInsertRowid;
}

function updatePaymentInstallment(id, installment) {
  db.prepare(
    `UPDATE payment_installments SET status = ?, paid_date = ?, notes = ?
     WHERE id = ?`
  ).run(
    installment.status || 'pending',
    installment.paid_date || null,
    installment.notes || null,
    toNumber(id)
  );
}

/**
 * Mark an instalment paid, and actually take the money.
 *
 * Marking one used to update the plan's progress and nothing else: the payments
 * table never saw it, so the bill still read as unpaid and the patient's
 * balance did not move. Two people looking at the same patient got two answers.
 *
 * The payment and the instalment are written together, so the plan can never
 * show a paid instalment the ledger has no record of. A plan with no charge
 * attached (every plan created before charges could be linked) is reported back
 * as `linkedToBill: false` rather than silently recording nothing.
 */
function payInstallment(installmentId, payment = {}) {
  const id = toNumber(installmentId);
  return db.transaction(() => {
    const inst = db.prepare('SELECT * FROM payment_installments WHERE id = ?').get(id);
    if (!inst) return { paid: false, notFound: true };
    if (inst.status === 'paid') return { paid: false, alreadyPaid: true };

    const plan = db.prepare('SELECT * FROM payment_plans WHERE id = ?').get(inst.plan_id);
    if (!plan) return { paid: false, notFound: true };

    const paidAt = payment.paid_at || localDateStr();
    let accepted = 0;
    let paymentId = null;

    if (plan.billing_id) {
      const before = db
        .prepare('SELECT COALESCE(MAX(id), 0) AS maxId FROM payments WHERE billing_id = ?')
        .get(plan.billing_id).maxId;

      const result = recordPayment(plan.billing_id, {
        amount: inst.amount,
        paid_at: paidAt,
        method: payment.method || null,
        reference: payment.reference || null,
        notes: `Instalment on plan #${plan.id}`,
        created_by: payment.created_by || null,
      });
      accepted = result.accepted || 0;

      if (accepted > 0) {
        paymentId = db
          .prepare('SELECT MAX(id) AS id FROM payments WHERE billing_id = ? AND id > ?')
          .get(plan.billing_id, before).id;
      }
    }

    db.prepare(
      `UPDATE payment_installments
       SET status = 'paid', paid_date = ?, payment_id = ?
       WHERE id = ?`
    ).run(paidAt, paymentId, id);

    const summary = syncPlanProgress(plan.id);
    return {
      paid: true,
      accepted,
      linkedToBill: Boolean(plan.billing_id),
      ...summary,
    };
  })();
}

/** Put an instalment back to pending, removing the payment it recorded. */
function unpayInstallment(installmentId) {
  const id = toNumber(installmentId);
  return db.transaction(() => {
    const inst = db.prepare('SELECT * FROM payment_installments WHERE id = ?').get(id);
    if (!inst) return { reversed: false, notFound: true };

    if (inst.payment_id) deletePayment(inst.payment_id);
    db.prepare(
      `UPDATE payment_installments
       SET status = 'pending', paid_date = NULL, payment_id = NULL
       WHERE id = ?`
    ).run(id);

    return { reversed: true, ...syncPlanProgress(inst.plan_id) };
  })();
}

/** Recount a plan's paid instalments and close it when they are all in. */
function syncPlanProgress(planId) {
  const id = toNumber(planId);
  const plan = db.prepare('SELECT installments FROM payment_plans WHERE id = ?').get(id);
  if (!plan) return { paid_installments: 0, status: null };

  const { paid } = db
    .prepare(
      "SELECT COUNT(*) AS paid FROM payment_installments WHERE plan_id = ? AND status = 'paid'"
    )
    .get(id);
  const status = paid >= plan.installments ? 'completed' : 'active';
  db.prepare('UPDATE payment_plans SET paid_installments = ?, status = ? WHERE id = ?').run(
    paid,
    status,
    id
  );
  return { paid_installments: paid, status };
}

// ─── Contacting patients about their bookings ────────────────────────────────

/**
 * What "getting hold of a patient" can end in.
 *
 * Confirming is the only outcome that changes the booking; the rest exist so
 * the desk can see the difference between a patient who has been reached and
 * one who has been rung four times and never picks up.
 */
const CONTACT_OUTCOMES = ['confirmed', 'no_answer', 'left_message', 'reschedule', 'sent'];
const CONTACT_CHANNELS = ['phone', 'whatsapp', 'other'];

/**
 * Record one attempt to reach a patient.
 *
 * Confirming here also marks the appointment confirmed, so the two can never
 * disagree: the log says the patient was reached, and the schedule agrees.
 */
function addContactLog(entry = {}) {
  const patientId = toNumber(entry.patient_id);
  if (!patientId) return { logged: false };

  const channel = CONTACT_CHANNELS.includes(entry.channel) ? entry.channel : 'other';
  const outcome = CONTACT_OUTCOMES.includes(entry.outcome) ? entry.outcome : 'no_answer';
  const appointmentId = entry.appointment_id ? toNumber(entry.appointment_id) : null;

  return db.transaction(() => {
    const result = db
      .prepare(
        `INSERT INTO contact_log
           (patient_id, appointment_id, channel, outcome, notes, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        patientId,
        appointmentId,
        channel,
        outcome,
        entry.notes || null,
        entry.created_by ? toNumber(entry.created_by) : null,
        new Date().toISOString()
      );

    if (outcome === 'confirmed' && appointmentId) {
      db.prepare('UPDATE appointments SET confirmed = 1 WHERE id = ?').run(appointmentId);
    }

    return { logged: true, id: result.lastInsertRowid };
  })();
}

/**
 * Give money back to whoever paid it.
 *
 * Not the same as removing a payment. Removing says the payment never happened
 * — a mistyped figure — and erases it. A refund says it did happen and then
 * came back: both are true, the patient's history should show both, and the
 * money leaving the till has its own date, which is the date the accounts care
 * about.
 *
 * Clamped to what that payer has actually paid and not already had back, so a
 * bill cannot be refunded twice over.
 */
function refundPayment(paymentId, refund = {}) {
  const id = toNumber(paymentId);
  return db.transaction(() => {
    const original = db.prepare('SELECT * FROM payments WHERE id = ?').get(id);
    if (!original) return { refunded: 0, notFound: true };
    if (original.kind === 'refund') return { refunded: 0, alreadyRefund: true };

    const { given } = db
      .prepare(
        `SELECT COALESCE(SUM(amount), 0) AS given FROM payments
         WHERE refund_of = ? AND kind = 'refund'`
      )
      .get(id);
    const refundable = round2(original.amount - given);
    const requested = refund.amount === undefined ? refundable : Number(refund.amount) || 0;
    const accepted = round2(Math.max(0, Math.min(requested, refundable)));

    if (accepted > 0) {
      db.prepare(
        `INSERT INTO payments
           (billing_id, patient_id, amount, paid_at, method, reference, notes, payer, kind,
            refund_of, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'refund', ?, ?, ?)`
      ).run(
        original.billing_id,
        original.patient_id,
        accepted,
        refund.paid_at || localDateStr(),
        refund.method || original.method || null,
        refund.reference || null,
        refund.reason || refund.notes || null,
        original.payer || 'patient',
        id,
        refund.created_by ? toNumber(refund.created_by) : null,
        new Date().toISOString()
      );
    }

    return { ...syncBillingFromPayments(original.billing_id), refunded: accepted };
  })();
}

/** What is still refundable on one payment. */
function refundableAmount(paymentId) {
  const id = toNumber(paymentId);
  const row = db
    .prepare(
      `SELECT p.amount - COALESCE(
         (SELECT SUM(amount) FROM payments r WHERE r.refund_of = p.id AND r.kind = 'refund'), 0
       ) AS refundable
       FROM payments p WHERE p.id = ? AND p.kind = 'payment'`
    )
    .get(id);
  return row ? round2(Math.max(0, row.refundable)) : 0;
}

/**
 * Cancel a charge without destroying it.
 *
 * A voided bill stops counting anywhere money is counted — balances, reports,
 * the overdue list — while staying visible with who cancelled it, when and why.
 * Deleting would answer "it is not owed" and lose "it existed", and a clinic's
 * financial history is not ours to erase.
 *
 * Money on the bill has to be dealt with first. Cancelling a charge somebody
 * has paid, and saying nothing about their money, is how a patient ends up out
 * of pocket with no record of it.
 */
function voidBillingItem(id, options = {}) {
  const billingId = toNumber(id);
  return db.transaction(() => {
    const item = db.prepare('SELECT * FROM billing WHERE id = ?').get(billingId);
    if (!item) return { voided: false, notFound: true };
    if (item.voided_at) return { voided: false, alreadyVoided: true };

    const held = round2((Number(item.paid_amount) || 0) + (Number(item.claim_paid_amount) || 0));
    if (held > 0 && !options.refundFirst) {
      return { voided: false, outstandingPayments: held };
    }

    if (held > 0 && options.refundFirst) {
      const paid = db
        .prepare("SELECT id FROM payments WHERE billing_id = ? AND kind = 'payment'")
        .all(billingId);
      for (const payment of paid) {
        refundPayment(payment.id, {
          reason: options.reason ? `Bill cancelled: ${options.reason}` : 'Bill cancelled',
          created_by: options.created_by,
          paid_at: options.voided_at || localDateStr(),
        });
      }
    }

    db.prepare('UPDATE billing SET voided_at = ?, voided_by = ?, void_reason = ? WHERE id = ?').run(
      options.voided_at || new Date().toISOString(),
      options.created_by ? toNumber(options.created_by) : null,
      options.reason || null,
      billingId
    );

    return { voided: true, refunded: held > 0 };
  })();
}

/** Undo a cancellation — the charge counts again. */
function unvoidBillingItem(id) {
  const billingId = toNumber(id);
  db.prepare(
    'UPDATE billing SET voided_at = NULL, voided_by = NULL, void_reason = NULL WHERE id = ?'
  ).run(billingId);
  return db.prepare('SELECT * FROM billing WHERE id = ?').get(billingId);
}

/** Cancelled charges for one patient, most recently cancelled first. */
function getVoidedBillingItems(patientId) {
  return db
    .prepare(
      `SELECT billing.*, COALESCE(users.name, users.username) AS voided_by_name
       FROM billing
       LEFT JOIN users ON billing.voided_by = users.id
       WHERE billing.patient_id = ? AND billing.voided_at IS NOT NULL
       ORDER BY billing.voided_at DESC`
    )
    .all(toNumber(patientId));
}

/** Every attempt on one appointment, most recent first. */
function getContactLog(appointmentId) {
  return db
    .prepare(
      `SELECT contact_log.*,
              COALESCE(users.name, users.username) AS logged_by
       FROM contact_log
       LEFT JOIN users ON contact_log.created_by = users.id
       WHERE contact_log.appointment_id = ?
       -- id breaks the tie: two attempts logged in the same second (send the
       -- WhatsApp, patient replies, confirm) otherwise come back in whichever
       -- order SQLite feels like, and the newest is what the row shows.
       ORDER BY contact_log.created_at DESC, contact_log.id DESC`
    )
    .all(toNumber(appointmentId));
}

/** Every attempt on any of this patient's bookings, most recent first. */
function getContactLogByPatient(patientId, limit = 50) {
  return db
    .prepare(
      `SELECT contact_log.*,
              COALESCE(users.name, users.username) AS logged_by
       FROM contact_log
       LEFT JOIN users ON contact_log.created_by = users.id
       WHERE contact_log.patient_id = ?
       ORDER BY contact_log.created_at DESC, contact_log.id DESC
       LIMIT ?`
    )
    .all(toNumber(patientId), toNumber(limit) || 50);
}

/**
 * The day's chasing list: everyone booked and still coming, confirmed or not.
 *
 * Confirmed bookings stay on the list. Dropping them the moment they were
 * confirmed meant the desk lost sight of the day as they worked through it, and
 * an accidental confirm could not be seen, let alone undone. The screen shows
 * them separately; only the unconfirmed drive the badge.
 *
 * The phone number travels with the row. It lives only in the patient record
 * today, so confirming a day of appointments meant opening each patient in turn
 * just to read a number off the screen.
 *
 * The last attempt travels with it too, so the desk can tell at a glance who
 * has already been tried and how it went.
 */
function getAppointmentsToConfirm(date) {
  const day = date || localDateStr();
  return db
    .prepare(
      `SELECT appointments.*,
              patients.first_name,
              patients.last_name,
              patients.phone,
              (patients.first_name || ' ' || patients.last_name) AS patient_name,
              providers.name AS provider_name,
              providers.color AS provider_color,
              last_try.channel    AS last_channel,
              last_try.outcome    AS last_outcome,
              last_try.created_at AS last_attempt_at,
              COALESCE(last_user.name, last_user.username) AS last_attempt_by,
              (SELECT COUNT(*) FROM contact_log
                WHERE contact_log.appointment_id = appointments.id) AS attempts
       FROM appointments
       JOIN patients ON appointments.patient_id = patients.id
       LEFT JOIN providers ON appointments.provider_id = providers.id
       LEFT JOIN contact_log AS last_try
              ON last_try.id = (
                   SELECT id FROM contact_log
                   WHERE contact_log.appointment_id = appointments.id
                   ORDER BY created_at DESC, id DESC
                   LIMIT 1
                 )
       LEFT JOIN users AS last_user ON last_try.created_by = last_user.id
       WHERE appointments.appointment_date = ?
         AND appointments.status = 'scheduled'
         AND patients.archived_at IS NULL
       ORDER BY appointments.appointment_time`
    )
    .all(day);
}

/** How many are still to be confirmed on a day — for the sidebar badge. */
function countAppointmentsToConfirm(date) {
  const day = date || localDateStr();
  return db
    .prepare(
      `SELECT COUNT(*) AS count
       FROM appointments
       JOIN patients ON appointments.patient_id = patients.id
       WHERE appointments.appointment_date = ?
         AND appointments.status = 'scheduled'
         AND COALESCE(appointments.confirmed, 0) = 0
         AND patients.archived_at IS NULL`
    )
    .get(day).count;
}

/**
 * Move a lab request to its next state, and stamp the date that state happened.
 *
 * The screen offered all six statuses in a dropdown on every row, which made a
 * mis-click a silent data change and left the dating to the caller — so
 * "delivered" recorded no date at all while sent and received did. One function
 * decides now: the status and its date move together, and clearing a state
 * clears its date rather than leaving a stamp for something that did not
 * happen.
 */
const LAB_STATUSES = ['pending', 'sent', 'received', 'delivered'];

function setLabRequestStatus(id, status, when) {
  if (!LAB_STATUSES.includes(status)) {
    throw new Error(`Unknown lab request status: ${status}`);
  }
  const requestId = toNumber(id);
  const date = when || localDateStr();
  const reached = LAB_STATUSES.indexOf(status);

  db.prepare(
    `UPDATE lab_requests
     SET status = ?,
         sent_date      = CASE WHEN ? >= 1 THEN COALESCE(sent_date, ?)     ELSE NULL END,
         received_date  = CASE WHEN ? >= 2 THEN COALESCE(received_date, ?) ELSE NULL END,
         delivered_date = CASE WHEN ? >= 3 THEN COALESCE(delivered_date, ?) ELSE NULL END
     WHERE id = ?`
  ).run(status, reached, date, reached, date, reached, date, requestId);

  return db.prepare('SELECT * FROM lab_requests WHERE id = ?').get(requestId);
}

// ─── Insurance companies ────────────────────────────────────────────────────

function getInsurers(includeInactive = false) {
  return db
    .prepare(`SELECT * FROM insurers ${includeInactive ? '' : 'WHERE is_active = 1'} ORDER BY name`)
    .all();
}

function getInsurerById(id) {
  return db.prepare('SELECT * FROM insurers WHERE id = ?').get(toNumber(id)) || null;
}

function addInsurer(insurer) {
  if (!insurer || !insurer.name) throw new Error('An insurer needs a name');
  const { columns, values } = collectFields('insurers', {
    is_active: 1,
    default_coverage_percent: 0,
    ...insurer,
    name: String(insurer.name).trim(),
    created_at: new Date().toISOString(),
  });
  const result = db
    .prepare(
      `INSERT INTO insurers (${columns.join(', ')})
       VALUES (${columns.map(() => '?').join(', ')})`
    )
    .run(...values);
  return result.lastInsertRowid;
}

function updateInsurer(id, insurer) {
  if (!insurer || typeof insurer !== 'object') return 0;
  const { columns, values } = collectFields('insurers', insurer, ['created_at']);
  if (columns.length === 0) return 0;
  return db
    .prepare(`UPDATE insurers SET ${columns.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`)
    .run(...values, toNumber(id)).changes;
}

/**
 * Retiring an insurer keeps the history intact.
 *
 * Claims already raised against them are still owed, and last year's figures
 * still name them, so the row cannot simply go. Deactivating takes them off the
 * pickers while leaving every charge that points at them readable.
 */
function deleteInsurer(id) {
  const insurerId = toNumber(id);
  const inUse = db
    .prepare('SELECT COUNT(*) AS count FROM billing WHERE insurer_id = ?')
    .get(insurerId).count;
  if (inUse > 0) {
    db.prepare('UPDATE insurers SET is_active = 0 WHERE id = ?').run(insurerId);
    return { deactivated: true, claims: inUse };
  }
  db.prepare('UPDATE patients SET insurer_id = NULL WHERE insurer_id = ?').run(insurerId);
  db.prepare('DELETE FROM insurers WHERE id = ?').run(insurerId);
  return { deleted: true };
}

/**
 * What every insurer has been billed, has paid, and still owes.
 *
 * The clinic-wide question the app could not answer: one tile showed a single
 * outstanding total across all companies, which is no use when chasing a
 * particular one.
 */
function getInsurerTotals(range = {}) {
  const { start, end } = range;
  const clauses = ['billing.insurance_portion > 0', 'billing.voided_at IS NULL'];
  const params = [];
  // Qualified: insurers has a created_at too, and the shared fragment names the
  // column bare, which is ambiguous once the two tables are joined.
  const chargeDate = SQL_CHARGE_DATE.replace(/service_date/g, 'billing.service_date').replace(
    /created_at/g,
    'billing.created_at'
  );
  if (start) {
    clauses.push(`${chargeDate} >= ?`);
    params.push(start);
  }
  if (end) {
    clauses.push(`${chargeDate} <= ?`);
    params.push(end);
  }

  return db
    .prepare(
      `SELECT insurers.id AS insurer_id,
              COALESCE(insurers.name, 'No company recorded') AS insurer_name,
              COUNT(*) AS claims,
              COALESCE(SUM(billing.insurance_portion), 0) AS billed,
              COALESCE(SUM(COALESCE(billing.claim_paid_amount, 0)), 0) AS paid,
              COALESCE(SUM(MAX(0, billing.insurance_portion
                - COALESCE(billing.claim_paid_amount, 0))), 0) AS outstanding
       FROM billing
       LEFT JOIN insurers ON billing.insurer_id = insurers.id
       WHERE ${clauses.join(' AND ')}
       GROUP BY insurers.id, insurers.name
       ORDER BY outstanding DESC, billed DESC`
    )
    .all(...params);
}

// ─── Lab price lists ────────────────────────────────────────────────────────

/** What this lab charges, dearest first. */
function getLabPrices(labId) {
  return db
    .prepare('SELECT * FROM lab_prices WHERE lab_id = ? ORDER BY request_type')
    .all(toNumber(labId));
}

/** What this lab charges for one kind of work, or null if they have not said. */
function getLabPrice(labId, requestType) {
  if (!labId || !requestType) return null;
  const row = db
    .prepare('SELECT price FROM lab_prices WHERE lab_id = ? AND request_type = ?')
    .get(toNumber(labId), String(requestType));
  return row ? row.price : null;
}

/** Set or replace one price. Same lab and type twice is an edit, not a second row. */
function setLabPrice(labId, requestType, price) {
  if (!labId || !requestType) throw new Error('A lab price needs a lab and a type');
  const result = db
    .prepare(
      `INSERT INTO lab_prices (lab_id, request_type, price, created_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT (lab_id, request_type) DO UPDATE SET price = excluded.price`
    )
    .run(toNumber(labId), String(requestType), Number(price) || 0, new Date().toISOString());
  return result.lastInsertRowid;
}

function deleteLabPrice(id) {
  db.prepare('DELETE FROM lab_prices WHERE id = ?').run(toNumber(id));
}

// ============================================
// Global Search Function
// ============================================

function globalSearch(query, limit = 20) {
  const results = {
    patients: [],
    appointments: [],
    billing: [],
  };

  // Search patients
  results.patients = db
    .prepare(
      `SELECT id, patient_code, first_name, last_name, phone, email
     FROM patients
     WHERE search_match(?, first_name, last_name, first_name || last_name, patient_code, phone, email)
     LIMIT ?`
    )
    .all(query, limit);

  // Search appointments (with patient info)
  results.appointments = db
    .prepare(
      `SELECT appointments.*,
            patients.first_name, patients.last_name,
            (patients.first_name || ' ' || patients.last_name) as patient_name
     FROM appointments
     LEFT JOIN patients ON appointments.patient_id = patients.id
     WHERE search_match(?, appointments.type, appointments.notes, patients.first_name, patients.last_name)
     ORDER BY appointments.appointment_date DESC
     LIMIT ?`
    )
    .all(query, limit);

  // Search billing
  results.billing = db
    .prepare(
      `SELECT billing.*,
            patients.first_name, patients.last_name,
            (patients.first_name || ' ' || patients.last_name) as patient_name
     FROM billing
     LEFT JOIN patients ON billing.patient_id = patients.id
     WHERE search_match(?, billing.description, patients.first_name, patients.last_name)
     ORDER BY billing.created_at DESC
     LIMIT ?`
    )
    .all(query, limit);

  return results;
}

// Export all functions
module.exports = {
  initDatabase,
  isDatabaseAvailable,
  getDatabasePath,
  backupDatabaseTo,
  openDatabaseFile,
  closeDatabase,
  getAllPayments,
  importBackupData,
  getDatabaseTableCounts,
  getSchemaVersion,
  getRememberedDevices,
  forgetDeviceByHash,
  saveServerSession,
  findServerSession,
  touchServerSession,
  deleteServerSession,
  purgeExpiredServerSessions,
  forgetDevice,
  findRememberedDevice,
  rememberDevice,
  generatePatientCode,
  findDuplicatePatients,
  getPatients,
  getPatientById,
  addPatient,
  tablesReferencing,
  earliestActivityFor,
  backfillRegisteredAt,
  updatePatient,
  deletePatient,
  getArchivedPatients,
  restorePatient,
  archivePatient,
  ...dentistPay,
  ...patientExtras,
  getDentalChart,
  getAllDentalCharts,
  upsertDentalChart,
  getTreatmentPlans,
  getAllTreatmentPlans,
  addTreatmentPlan,
  updateTreatmentPlan,
  deleteTreatmentPlan,
  getPrescriptions,
  getAllPrescriptions,
  addPrescription,
  updatePrescription,
  deletePrescription,
  getBillingItems,
  addBillingItem,
  updateBillingItem,
  updateBillingStatus,
  getRevenueTotal,
  getRevenueByDate,
  getPaymentBreakdown,
  deletePayment,
  getPaymentsByPatient,
  getPaymentsInRange,
  getPayments,
  recordPayment,
  issueDocumentNumber,
  getIssuedDocuments,
  getProductionByProcedure,
  getUnbilledTreatments,
  getBillingForTreatment,
  getMonthlyFinancials,
  getRecentActivity,
  getLapsedPatients,
  getLabExpenseOverlap,
  deleteBillingItem,
  getBillingBalance,
  getPatientImages,
  savePatientImageFile,
  getPatientImageData,
  getAllPatientImages,
  addPatientImage,
  updatePatientImage,
  deletePatientImage,
  getAppointments,
  getAppointmentsByPatient,
  addAppointment,
  addAppointmentSeries,
  updateAppointment,
  toggleAppointmentConfirmed,
  setAppointmentArrival,
  finishVisit,
  finishVisitWithBilling,
  getWaitingRoom,
  getPatientsDueForRecall,
  createRecallReminders,
  getCompletedAppointmentsToday,
  getWeeklyRevenue,
  getInsuranceClaims,
  getInsuranceClaimSummary,
  updateClaimStatus,
  getConsentForms,
  getConsentFormById,
  addConsentForm,
  updateConsentForm,
  deleteConsentForm,
  getWaitlist,
  getWaitlistCount,
  setLabRequestStatus,
  LAB_STATUSES,
  getInsurers,
  getInsurerById,
  addInsurer,
  updateInsurer,
  deleteInsurer,
  getInsurerTotals,
  refundPayment,
  refundableAmount,
  voidBillingItem,
  unvoidBillingItem,
  getVoidedBillingItems,
  getLabPrices,
  getLabPrice,
  setLabPrice,
  deleteLabPrice,
  addToWaitlist,
  updateWaitlistEntry,
  resolveWaitlistEntry,
  deleteWaitlistEntry,
  deleteAppointment,
  getAppointmentsBySeries,
  updateAppointmentSeries,
  deleteAppointmentSeries,
  checkAppointmentConflict,
  getPatientNotes,
  addPatientNote,
  updatePatientNote,
  deletePatientNote,
  getPatientInstructions,
  addPatientInstruction,
  deletePatientInstruction,
  getPatientReminders,
  getAllPendingReminders,
  getPendingReminderCount,
  addPatientReminder,
  updateReminderStatus,
  updateReminder,
  deleteReminder,
  getPatientCount,
  getTodayAppointmentCount,
  getPendingBillingTotal,
  getUpcomingAppointments,
  getRecentPatients,
  getAllBillingItems,
  getBillingStats,
  getAppointmentStats,
  getTreatmentStats,
  getProcedureTemplates,
  getProcedureTemplateByCode,
  addProcedureTemplate,
  updateProcedureTemplate,
  deleteProcedureTemplate,
  getProcedureTemplateCount,
  // Inventory
  getInventoryItems,
  getInventoryItemById,
  addInventoryItem,
  updateInventoryItem,
  deleteInventoryItem,
  adjustInventoryStock,
  getLowStockItems,
  // Expense Categories
  getExpenseCategories,
  addExpenseCategory,
  updateExpenseCategory,
  deleteExpenseCategory,
  // Expenses
  getExpenses,
  getExpenseById,
  addExpense,
  updateExpense,
  deleteExpense,
  getExpensesByCategory,
  getExpenseSummary,
  getTotalExpenses,
  // Labs
  getLabs,
  getLabById,
  addLab,
  updateLab,
  deleteLab,
  // Lab Requests
  getLabRequests,
  getLabRequestById,
  addLabRequest,
  updateLabRequest,
  deleteLabRequest,
  getLabRequestsByStatus,
  getPendingLabRequests,
  getLabRequestCount,
  getPendingLabRequestCount,
  // Settings
  getSetting,
  setSetting,
  getClinicInfo,
  setClinicInfo,
  // Users
  getUsers,
  getUserById,
  getUserByUsername,
  authenticateUser,
  changePassword,
  addUser,
  updateUser,
  deleteUser,
  // Activity Log
  logActivity,
  getActivityLog,
  countActivityLog,
  getOverdueBillingPatients,
  // Providers
  getProviders,
  getProviderById,
  addProvider,
  updateProvider,
  deleteProvider,
  // Payment Plans
  getPaymentPlans,
  getPaymentPlanById,
  addPaymentPlan,
  updatePaymentPlan,
  deletePaymentPlan,
  getPaymentInstallments,
  addPaymentInstallment,
  updatePaymentInstallment,
  addContactLog,
  getContactLog,
  getContactLogByPatient,
  getAppointmentsToConfirm,
  countAppointmentsToConfirm,
  payInstallment,
  unpayInstallment,
  // Search
  globalSearch,
};
