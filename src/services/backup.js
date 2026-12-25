import { importBackupDataAsync } from './database';

// Export data to a JSON object.
//
// Reads the database directly instead of through services/database.js: those
// readers turn a failure into an empty list, and an export with a silently
// empty section is worse than one that refuses to be written.
export const exportBackup = async () => {
  const db = window.electronAPI.database;
  const [
    activePatients,
    archivedPatients,
    appointments,
    billing,
    payments,
    treatmentPlans,
    prescriptions,
    patientImages,
    dentalCharts,
    allProcedures,
    providers,
    insurers,
  ] = await Promise.all([
    db.getPatients(),
    db.getArchivedPatients(),
    db.getAppointments(),
    db.getAllBillingItems(),
    db.getAllPayments(),
    db.getAllTreatmentPlans(),
    db.getAllPrescriptions(),
    db.getAllPatientImages(),
    db.getAllDentalCharts(),
    db.getProcedureTemplates(),
    db.getProviders(),
    db.getInsurers(true),
  ]);

  return {
    version: 3,
    exportedAt: new Date().toISOString(),
    data: {
      patients: [...activePatients, ...archivedPatients],
      appointments,
      billing,
      payments,
      treatmentPlans,
      prescriptions,
      patientImages,
      dentalCharts,
      // Only the clinic's own; the built-in ones are in every copy.
      procedureTemplates: allProcedures.filter((p) => p.is_custom),
      // Names only matter here: they match an id to the right person on import.
      providers: providers.map(({ id, name }) => ({ id, name })),
      insurers: insurers.map(({ id, name }) => ({ id, name })),
    },
  };
};

// Download backup as JSON file
export const downloadBackup = async () => {
  const backup = await exportBackup();
  const jsonStr = JSON.stringify(backup, null, 2);
  const blob = new Blob([jsonStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = url;
  link.download = `dentcare_backup_${new Date().toISOString().split('T')[0]}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  // Save last backup date
  localStorage.setItem('lastBackupDate', new Date().toISOString());

  return true;
};

// Validate backup file structure
export const validateBackup = (backup) => {
  if (!backup || typeof backup !== 'object') {
    return { valid: false, error: 'Invalid backup file format' };
  }

  if (!backup.version || !backup.data) {
    return { valid: false, error: 'Missing required backup fields' };
  }

  const requiredTables = ['patients'];
  for (const table of requiredTables) {
    if (!Array.isArray(backup.data[table])) {
      return { valid: false, error: `Missing or invalid ${table} data` };
    }
  }

  return {
    valid: true,
    stats: {
      patients: backup.data.patients?.length || 0,
      appointments: backup.data.appointments?.length || 0,
      billing: backup.data.billing?.length || 0,
      treatmentPlans: backup.data.treatmentPlans?.length || 0,
      prescriptions: backup.data.prescriptions?.length || 0,
      procedureTemplates: backup.data.procedureTemplates?.length || 0,
    },
  };
};

// Get last backup date from localStorage
export const getLastBackupDate = () => {
  return localStorage.getItem('lastBackupDate');
};

// Import backup from file - reads file and returns parsed data
export const readBackupFile = (file) => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const backup = JSON.parse(e.target.result);
        const validation = validateBackup(backup);
        if (!validation.valid) {
          reject(new Error(validation.error));
        } else {
          resolve({ backup, stats: validation.stats });
        }
      } catch (err) {
        reject(new Error('Failed to parse backup file: ' + err.message));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsText(file);
  });
};

// Add an exported file to the current data. Anything already here is skipped,
// so importing the same file twice changes nothing the second time.
export const importExportedData = async (backup) => {
  const results = await importBackupDataAsync(backup.data);
  localStorage.setItem('lastRestoreDate', new Date().toISOString());
  return results;
};

// Get last restore date
export const getLastRestoreDate = () => {
  return localStorage.getItem('lastRestoreDate');
};
