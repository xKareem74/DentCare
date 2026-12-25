import { useCallback, useEffect, useState } from 'react';
import { differenceInCalendarDays, isValid, parseISO } from 'date-fns';

const DAYS_WITHOUT = 7;

/**
 * What is wrong with the backups, in one sentence, or nothing.
 *
 * Failures count as much as never having set it up: a USB stick taken home in
 * March is only found out in June, by which time it is too late.
 */
export function backupProblem(status, now = new Date()) {
  if (!status) return '';
  const last = status.lastBackupAt ? parseISO(status.lastBackupAt) : null;
  const days = last && isValid(last) ? differenceInCalendarDays(now, last) : null;
  if (status.enabled && status.lastError) {
    return `The last automatic backup did not work. ${status.lastError}`;
  }
  // A copy made by hand is a backup too, for a while.
  const allowed = status.enabled ? Number(status.everyDays || 1) + 2 : DAYS_WITHOUT;
  if (days !== null && days <= allowed) return '';
  if (days !== null) return `The last backup was ${days} days ago.`;
  return status.enabled
    ? ''
    : 'If this computer breaks or is stolen, every patient record on it is lost.';
}

/** Backups are taken by the clinic's main computer, so elsewhere this is null. */
export function useBackupStatus() {
  const [status, setStatus] = useState(null);
  const refresh = useCallback(async () => {
    try {
      setStatus((await window.electronAPI?.getBackupSchedule?.()) || null);
    } catch {
      setStatus(null);
    }
  }, []);
  useEffect(() => {
    refresh();
    return window.electronAPI?.onBackupCompleted?.(refresh);
  }, [refresh]);

  const save = async (next) => {
    const merged = { ...status, ...next };
    setStatus(merged);
    await window.electronAPI.setBackupSchedule(merged);
    // The first backup is taken straight away. Show how it went.
    setTimeout(refresh, 4000);
  };

  /** Choosing a folder is the whole setup, so it turns backups on as well. */
  const chooseFolder = async () => {
    const chosen = await window.electronAPI.chooseBackupFolder();
    if (!chosen || chosen.canceled) return false;
    await save({ folder: chosen.path, enabled: true });
    return true;
  };

  return { status, refresh, save, chooseFolder };
}
