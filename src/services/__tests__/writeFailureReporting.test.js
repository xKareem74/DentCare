import { reportWriteFailure, reportReadFailure } from '../database';

// These writes are fire-and-forget, so this reporting channel is the only
// thing standing between a failed write and the user believing it saved.
describe('write failure reporting', () => {
  let events;
  let handler;
  let consoleSpy;

  beforeEach(() => {
    events = [];
    handler = (e) => events.push(e.detail);
    window.addEventListener('db-write-failed', handler);
    consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    window.removeEventListener('db-write-failed', handler);
    consoleSpy.mockRestore();
  });

  it('announces a failed write so the UI can tell the user', () => {
    reportWriteFailure('addPatient', new Error('Not permitted'));
    expect(events).toHaveLength(1);
    expect(events[0]).toEqual({ operation: 'addPatient', message: 'Not permitted' });
  });

  it('logs the failure as well as announcing it', () => {
    reportWriteFailure('deletePatient', new Error('Unauthorized'));
    expect(consoleSpy).toHaveBeenCalledWith(
      expect.stringContaining('deletePatient failed: Unauthorized')
    );
  });

  describe('a failed read', () => {
    let reads;
    const onRead = (e) => reads.push(e.detail.operation);
    beforeEach(() => {
      reads = [];
      window.addEventListener('db-read-failed', onRead);
    });
    afterEach(() => window.removeEventListener('db-read-failed', onRead));

    it('is announced, but never as a lost change', () => {
      reportReadFailure('getPatients', new Error('offline'));
      expect(events).toHaveLength(0);
      expect(reads).toEqual(['getPatients']);
      expect(consoleSpy).toHaveBeenCalled();
    });

    it('is not announced when the role simply may not see it', () => {
      reportReadFailure('getExpenses', new Error('Not permitted'));
      expect(reads).toEqual([]);
    });
  });

  it('collapses a repeated failure so a bulk action raises one toast', () => {
    const err = new Error('Database is locked');
    for (let i = 0; i < 20; i++) reportWriteFailure('updateBillingStatus', err);
    expect(events).toHaveLength(1);
  });

  it('still reports a different failure of the same operation', () => {
    reportWriteFailure('addLab', new Error('first problem'));
    reportWriteFailure('addLab', new Error('second problem'));
    expect(events.map((e) => e.message)).toEqual(['first problem', 'second problem']);
  });

  it('copes with a rejection that is not an Error', () => {
    reportWriteFailure('addExpense', 'plain string rejection');
    expect(events[0].message).toBe('plain string rejection');
  });
});
