/**
 * Price quotes, gum charts and signed consent pages.
 */
const { round2 } = require('./billing-math.js');

module.exports = function createPatientExtras({
  getDb,
  toNumber,
  localDateStr,
  addTreatmentPlan,
  savePatientImageFile,
}) {
  // ---- quotes --------------------------------------------------------------

  const readQuote = (row) => ({ ...row, items: JSON.parse(row.items || '[]') });
  const quoteById = (id) => {
    const row = getDb().prepare('SELECT * FROM quotes WHERE id = ?').get(toNumber(id));
    if (!row) throw new Error('This quote no longer exists.');
    return readQuote(row);
  };

  function getQuotes(patientId) {
    return getDb()
      .prepare('SELECT * FROM quotes WHERE patient_id = ? ORDER BY id DESC')
      .all(toNumber(patientId))
      .map(readQuote);
  }

  function saveQuote(quote = {}) {
    const items = (Array.isArray(quote.items) ? quote.items : [])
      .map((item) => ({
        procedure_code: item.procedure_code || '',
        procedure_name: String(item.procedure_name || '').trim(),
        teeth: item.teeth || '',
        cost: round2(item.cost),
      }))
      .filter((item) => item.procedure_name);
    if (items.length === 0) throw new Error('Add at least one treatment.');
    if (items.some((item) => item.cost < 0)) throw new Error('A price cannot be below zero.');
    const total = round2(items.reduce((sum, item) => sum + item.cost, 0));
    const discount = round2(quote.discount || 0);
    if (discount < 0 || discount > total) {
      throw new Error('The discount cannot be more than the total.');
    }
    const values = [
      JSON.stringify(items),
      discount,
      quote.valid_until || null,
      quote.notes || null,
    ];
    if (quote.id) {
      if (quoteById(quote.id).status !== 'open') {
        throw new Error('Only an open quote can be changed.');
      }
      getDb()
        .prepare(
          'UPDATE quotes SET items = ?, discount = ?, valid_until = ?, notes = ? WHERE id = ?'
        )
        .run(...values, toNumber(quote.id));
      return toNumber(quote.id);
    }
    return getDb()
      .prepare(
        `INSERT INTO quotes
           (items, discount, valid_until, notes, patient_id, status, quote_date, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, 'open', ?, ?, ?)`
      )
      .run(
        ...values,
        toNumber(quote.patient_id),
        localDateStr(),
        quote.created_by ? toNumber(quote.created_by) : null,
        new Date().toISOString()
      ).lastInsertRowid;
  }

  /**
   * The patient said yes: put the work on their treatment plan at the price
   * agreed. A discount is shared across the lines, because the plan has no
   * total of its own to take it off.
   */
  function acceptQuote(id) {
    const db = getDb();
    return db.transaction(() => {
      const quote = quoteById(id);
      if (quote.status === 'accepted') throw new Error('This quote is already accepted.');
      const total = quote.items.reduce((sum, item) => sum + item.cost, 0);
      let discountLeft = quote.discount;
      const { last } = db
        .prepare(
          'SELECT COALESCE(MAX(step_order), 0) AS last FROM treatment_plans WHERE patient_id = ?'
        )
        .get(quote.patient_id);
      const priced = quote.items.map((item) => ({
        ...item,
        off: total > 0 ? round2((quote.discount * item.cost) / total) : 0,
      }));
      const planIds = priced.map((item, index) => {
        // The last line takes whatever rounding left over, so it adds up.
        const off = index === priced.length - 1 ? round2(discountLeft) : item.off;
        discountLeft = round2(discountLeft - off);
        return addTreatmentPlan(quote.patient_id, {
          type: 'step',
          status: 'pending',
          procedure_code: item.procedure_code,
          procedure_name: item.procedure_name,
          teeth: item.teeth,
          cost: round2(item.cost - off),
          step_order: last + index + 1,
          notes: `From quote ${quote.id}`,
        });
      });
      db.prepare("UPDATE quotes SET status = 'accepted', decided_at = ? WHERE id = ?").run(
        localDateStr(),
        quote.id
      );
      return { planIds };
    })();
  }

  /** Said no, or changed their mind about saying no. */
  function setQuoteStatus(id, status) {
    if (!['open', 'declined'].includes(status)) throw new Error('Unknown quote status.');
    const quote = quoteById(id);
    if (quote.status === 'accepted') throw new Error('An accepted quote is on the treatment plan.');
    getDb()
      .prepare('UPDATE quotes SET status = ?, decided_at = ? WHERE id = ?')
      .run(status, status === 'open' ? null : localDateStr(), quote.id);
    return { updated: true };
  }

  function deleteQuote(id) {
    if (quoteById(id).status === 'accepted') {
      throw new Error('An accepted quote is a record of what was agreed, so it is kept.');
    }
    getDb().prepare('DELETE FROM quotes WHERE id = ?').run(toNumber(id));
    return { deleted: true };
  }

  // ---- gum charts ----------------------------------------------------------

  function getGumExams(patientId) {
    return getDb()
      .prepare('SELECT * FROM gum_exams WHERE patient_id = ? ORDER BY exam_date DESC, id DESC')
      .all(toNumber(patientId))
      .map((row) => ({ ...row, data: JSON.parse(row.data || '{}') }));
  }

  function saveGumExam(exam = {}) {
    const data = JSON.stringify(exam.data && typeof exam.data === 'object' ? exam.data : {});
    const date = exam.exam_date || localDateStr();
    if (exam.id) {
      const { changes } = getDb()
        .prepare('UPDATE gum_exams SET exam_date = ?, data = ?, notes = ? WHERE id = ?')
        .run(date, data, exam.notes || null, toNumber(exam.id));
      if (!changes) throw new Error('This gum chart no longer exists.');
      return toNumber(exam.id);
    }
    return getDb()
      .prepare(
        `INSERT INTO gum_exams (patient_id, exam_date, data, notes, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(
        toNumber(exam.patient_id),
        date,
        data,
        exam.notes || null,
        exam.created_by ? toNumber(exam.created_by) : null,
        new Date().toISOString()
      ).lastInsertRowid;
  }

  function deleteGumExam(id) {
    getDb().prepare('DELETE FROM gum_exams WHERE id = ?').run(toNumber(id));
    return { deleted: true };
  }

  // ---- consent -------------------------------------------------------------

  /**
   * Keep the page the patient signed. The photo and the form are saved
   * together: a form marked signed with nothing to show for it is worthless.
   */
  function attachSignedConsent(id, page = {}) {
    const db = getDb();
    const form = db.prepare('SELECT * FROM consent_forms WHERE id = ?').get(toNumber(id));
    if (!form) throw new Error('This consent form no longer exists.');
    if (form.signed_at) throw new Error('This form already has its signed page.');
    const stored = savePatientImageFile(form.patient_id, {
      name: page.name,
      category: 'consent',
      dataUrl: page.dataUrl,
    });
    return db.transaction(() => {
      const imageId = db
        .prepare(
          `INSERT INTO patient_images (patient_id, file_name, file_path, category, created_at)
           VALUES (?, ?, ?, ?, ?)`
        )
        .run(
          form.patient_id,
          `Signed: ${form.title}`,
          stored.file_path,
          'consent',
          new Date().toISOString()
        ).lastInsertRowid;
      db.prepare('UPDATE consent_forms SET signed_at = ?, signed_image_id = ? WHERE id = ?').run(
        page.signed_at || localDateStr(),
        imageId,
        form.id
      );
      return { imageId };
    })();
  }

  return {
    getQuotes,
    saveQuote,
    acceptQuote,
    setQuoteStatus,
    deleteQuote,
    getGumExams,
    saveGumExam,
    deleteGumExam,
    attachSignedConsent,
  };
};
