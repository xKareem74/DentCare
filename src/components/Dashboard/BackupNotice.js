import React, { useState } from 'react';
import { Alert, AlertTitle, Button } from '@mui/material';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { backupProblem, useBackupStatus } from '../../hooks/useBackupStatus';

/**
 * Backups are off, or have stopped working.
 *
 * Shown to whoever can do something about it, on the first screen they see, and
 * with no way to hide it: a warning kept in Settings is one nobody reads until
 * the disk has already failed.
 */
function BackupNotice() {
  const { status, chooseFolder } = useBackupStatus();
  const { hasPermission } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const problem = error || backupProblem(status);
  if (!problem || !hasPermission('manage_settings')) return null;

  const setUp = !status.folder;
  return (
    <Alert
      severity="warning"
      sx={{ mb: 3, alignItems: 'center' }}
      action={
        <Button
          variant="contained"
          onClick={() =>
            setUp
              ? chooseFolder().catch((e) => setError(e.message))
              : navigate('/settings', { state: { section: 0 } })
          }
          sx={{ whiteSpace: 'nowrap', mr: 1 }}
        >
          {setUp ? 'Choose a folder' : 'Open backups'}
        </Button>
      }
    >
      <AlertTitle sx={{ mb: 0 }}>
        {status.enabled ? 'Backups need attention' : 'Automatic backups are off'}
      </AlertTitle>
      {problem}
    </Alert>
  );
}

export default BackupNotice;
