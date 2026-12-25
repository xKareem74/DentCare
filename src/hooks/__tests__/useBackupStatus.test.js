import { backupProblem } from '../useBackupStatus';

const now = new Date('2026-06-10T12:00:00');
const on = { enabled: true, everyDays: 1, folder: 'E:\\', lastBackupAt: '2026-06-10T08:00:00' };

test('nothing to say when backups are working, or are not made here', () => {
  expect(backupProblem(on, now)).toBe('');
  expect(backupProblem(null, now)).toBe('');
});

test('never set up is a problem', () => {
  expect(backupProblem({ enabled: false }, now)).toMatch(/every patient record/);
});

test('a failure is reported even when the last good backup is recent', () => {
  const failed = { ...on, lastError: 'The backup folder could not be found: E:\\' };
  expect(backupProblem(failed, now)).toMatch(/did not work.*could not be found/);
});

test('backups that quietly stopped are noticed', () => {
  expect(backupProblem({ ...on, lastBackupAt: '2026-06-01T08:00:00' }, now)).toMatch(/9 days ago/);
});

test('a weekly schedule is not late after five days', () => {
  const weekly = { ...on, everyDays: 7, lastBackupAt: '2026-06-05T08:00:00' };
  expect(backupProblem(weekly, now)).toBe('');
});
