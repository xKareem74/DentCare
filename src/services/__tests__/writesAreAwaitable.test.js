/**
 * A write must be waitable, so a screen that reloads a list afterwards reads
 * the database after the write has landed rather than before it.
 *
 * Every one of these used to return undefined. A screen that called one and
 * reloaded on the next line read the old data, and the change was missing
 * until something else reloaded the list — which, on a screen that does not
 * refresh itself, meant until the user acted again.
 */

// A write that takes a moment, so "did the caller actually wait" is decidable.
let writeLanded;
const slowWrite = jest.fn(
  () =>
    new Promise((resolve) => {
      setTimeout(() => {
        writeLanded = true;
        resolve(1);
      }, 30);
    })
);

// setupTests defines window.electronAPI non-configurably and its mock does not
// list every method, so the database object itself is swapped for a proxy that
// answers to all of them.
beforeAll(() => {
  window.electronAPI.database = new Proxy(
    {},
    {
      get: (_t, prop) => {
        if (typeof prop === 'symbol' || prop === 'then') return undefined;
        return slowWrite;
      },
    }
  );
});

beforeEach(() => {
  writeLanded = false;
  slowWrite.mockClear();
});

// One per screen that reloads straight after saving.
const CASES = [
  ['addExpense', (db) => db.addExpense({ amount: 1 })],
  ['updateExpense', (db) => db.updateExpense(1, { amount: 2 })],
  ['deleteExpense', (db) => db.deleteExpense(1)],
  ['addInventoryItem', (db) => db.addInventoryItem({ name: 'x' })],
  ['deleteInventoryItem', (db) => db.deleteInventoryItem(1)],
  ['addLab', (db) => db.addLab({ name: 'x' })],
  ['updateLab', (db) => db.updateLab(1, { name: 'y' })],
  ['deleteLab', (db) => db.deleteLab(1)],
  ['addLabRequest', (db) => db.addLabRequest(1, {})],
  ['deleteLabRequest', (db) => db.deleteLabRequest(1)],
  ['addPatientNote', (db) => db.addPatientNote(1, {})],
  ['deletePatientNote', (db) => db.deletePatientNote(1)],
  ['addPrescription', (db) => db.addPrescription(1, {})],
  ['deletePrescription', (db) => db.deletePrescription(1)],
  ['addPatientImage', (db) => db.addPatientImage(1, {})],
  ['deletePatientImage', (db) => db.deletePatientImage(1)],
  ['addPatientInstruction', (db) => db.addPatientInstruction(1, {})],
  ['updateTreatmentPlan', (db) => db.updateTreatmentPlan(1, {})],
  ['addProcedureTemplate', (db) => db.addProcedureTemplate({})],
  ['deleteProcedureTemplate', (db) => db.deleteProcedureTemplate(1)],
  ['updatePatient', (db) => db.updatePatient(1, {})],
  ['deleteBillingItem', (db) => db.deleteBillingItem(1)],
  ['upsertDentalChart', (db) => db.upsertDentalChart(1, {})],
];

describe('writes can be waited on', () => {
  it.each(CASES)('%s resolves only once the write has landed', async (_name, call) => {
    const db = require('../database');
    const returned = call(db);

    expect(typeof returned?.then).toBe('function');
    // Not yet: the write takes 30ms and nothing has waited for it.
    expect(writeLanded).toBe(false);

    await returned;
    expect(writeLanded).toBe(true);
  });
});

describe('a caller that does not wait is unaffected', () => {
  it('does not throw when the write fails', async () => {
    const db = require('../database');
    slowWrite.mockImplementationOnce(() => Promise.reject(new Error('locked')));
    // Ignoring the return value must not produce an unhandled rejection.
    expect(() => db.addExpense({ amount: 1 })).not.toThrow();
    await Promise.resolve();
  });

  it('reports the failure rather than rejecting', async () => {
    const db = require('../database');
    slowWrite.mockImplementationOnce(() => Promise.reject(new Error('locked')));
    await expect(db.addExpense({ amount: 1 })).resolves.not.toThrow();
  });
});
