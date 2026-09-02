import { useState, useRef, useCallback, useEffect } from 'react';
import { differenceInDays, parseISO } from 'date-fns';
import {
  downloadBackup,
  getLastBackupDate,
  readBackupFile,
  restoreBackup,
  getLastRestoreDate,
} from '../services/backup';
import { reportReadFailure, reportWriteFailure } from '../services/database';
import type { BackupStats, RestoreResults } from '../types';

interface Message {
  type: 'success' | 'error' | 'info' | 'warning';
  text: string;
}

interface UseBackupManagementReturn {
  // State
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  backupStats: BackupStats | null;
  pendingBackup: unknown | null;
  restoreDialogOpen: boolean;
  restoreResults: RestoreResults | null;
  isRestoring: boolean;
  backupReminderDays: number;
  lastBackup: string | null;
  lastRestore: string | null;
  daysSinceBackup: number | null;
  showBackupWarning: boolean;

  // Actions
  handleBackup: () => Promise<Message>;
  handleRestoreClick: () => void;
  handleFileSelect: (event: React.ChangeEvent<HTMLInputElement>) => Promise<Message | null>;
  handleRestoreConfirm: () => Promise<Message>;
  handleRestoreCancel: () => void;
  handleBackupReminderChange: (value: number) => void;
}

export function useBackupManagement(): UseBackupManagementReturn {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [backupStats, setBackupStats] = useState<BackupStats | null>(null);
  const [pendingBackup, setPendingBackup] = useState<unknown | null>(null);
  const [restoreDialogOpen, setRestoreDialogOpen] = useState(false);
  const [restoreResults, setRestoreResults] = useState<RestoreResults | null>(null);
  const [isRestoring, setIsRestoring] = useState(false);
  const [backupReminderDays, setBackupReminderDays] = useState(7);

  // Load reminder setting from DB on mount
  useEffect(() => {
    const ipc = (window as any).electronAPI?.database;
    if (!ipc) return;
    ipc
      .getSetting('backup_reminder_days')
      .then((val: string | null) => {
        if (val !== null && val !== undefined) {
          const parsed = parseInt(val, 10);
          if (!isNaN(parsed)) setBackupReminderDays(parsed);
        }
      })
      .catch((e: unknown) => reportReadFailure('getSetting', e));
  }, []);

  const lastBackup = getLastBackupDate();
  const lastRestore = getLastRestoreDate();

  // Calculate days since last backup
  const daysSinceBackup = lastBackup ? differenceInDays(new Date(), parseISO(lastBackup)) : null;

  // Check if backup reminder should be shown
  const showBackupWarning =
    backupReminderDays > 0 && (daysSinceBackup === null || daysSinceBackup >= backupReminderDays);

  const handleBackup = useCallback(async (): Promise<Message> => {
    try {
      await downloadBackup();
      return { type: 'success', text: 'Backup downloaded successfully!' };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      return { type: 'error', text: 'Failed to create backup: ' + message };
    }
  }, []);

  const handleRestoreClick = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const handleFileSelect = useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>): Promise<Message | null> => {
      const file = event.target.files?.[0];
      if (!file) return null;

      try {
        const { backup, stats } = await readBackupFile(file);
        setBackupStats(stats);
        setPendingBackup(backup);
        setRestoreDialogOpen(true);
        return null;
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Unknown error';
        return { type: 'error', text: message };
      } finally {
        event.target.value = '';
      }
    },
    []
  );

  const handleRestoreConfirm = useCallback(async (): Promise<Message> => {
    if (!pendingBackup) {
      return { type: 'error', text: 'No backup file selected' };
    }

    setIsRestoring(true);
    try {
      const results = await restoreBackup(pendingBackup, 'merge');
      setRestoreResults(results);
      return {
        type: 'success',
        text: `Restore completed! Added ${results.patients.added} patients, ${results.appointments.added} appointments, ${results.billing.added} billing items.`,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      return { type: 'error', text: 'Restore failed: ' + message };
    } finally {
      setIsRestoring(false);
      setRestoreDialogOpen(false);
      setPendingBackup(null);
      setBackupStats(null);
    }
  }, [pendingBackup]);

  const handleRestoreCancel = useCallback(() => {
    setRestoreDialogOpen(false);
    setPendingBackup(null);
    setBackupStats(null);
  }, []);

  const handleBackupReminderChange = useCallback((value: number) => {
    setBackupReminderDays(value);
    const ipc = (window as any).electronAPI?.database;
    if (ipc) {
      ipc
        .setSetting('backup_reminder_days', value.toString())
        .catch((e: unknown) => reportWriteFailure('setSetting', e));
    }
  }, []);

  return {
    fileInputRef,
    backupStats,
    pendingBackup,
    restoreDialogOpen,
    restoreResults,
    isRestoring,
    backupReminderDays,
    lastBackup,
    lastRestore,
    daysSinceBackup,
    showBackupWarning,
    handleBackup,
    handleRestoreClick,
    handleFileSelect,
    handleRestoreConfirm,
    handleRestoreCancel,
    handleBackupReminderChange,
  };
}

export default useBackupManagement;
