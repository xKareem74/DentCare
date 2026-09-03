/**
 * Guards against the ARCH-1 regression.
 *
 * `hasIPC`, `ipcDbAvailable` and `toNumber` were declared next to the
 * renderer's in-memory shadow store. Deleting the store deleted them too, but
 * left the 129 call sites that guard on them — so every exported function threw
 * `ReferenceError: ipcDbAvailable is not defined` on its first line, and the
 * app could not read or write anything.
 *
 * Nothing caught it. The file carried an `eslint-disable no-undef` header, and
 * every other test of this module replaces it with `jest.mock`, so the real
 * code never ran. This suite deliberately does NOT mock it.
 */
import * as db from '../database';

describe('database service module scope', () => {
  it('resolves its module-scope identifiers', () => {
    // Reads hasIPC and ipcDbAvailable on its first line.
    expect(() => db.isDatabaseAvailable()).not.toThrow();
  });

  it('does not throw a ReferenceError from any exported read', async () => {
    const reads = [
      'getPatientsAsync',
      'getAppointmentsAsync',
      'getPatientByIdAsync',
      'getTodayAppointmentCountAsync',
      'getPendingBillingTotalAsync',
      'getPatientCountAsync',
      'getAppointmentsByPatientAsync',
      'getProcedureTemplateByCodeAsync',
    ];

    for (const name of reads) {
      expect(typeof db[name]).toBe('function');
      // A missing mock method is fine — these wrappers are built to degrade.
      // A ReferenceError is not: it means an identifier went missing again.
      await expect(db[name](1)).resolves.not.toBeUndefined();
    }
  });
});
