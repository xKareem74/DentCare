import React, { useEffect, useState } from 'react';
import { Alert, Button, Typography } from '@mui/material';
import Section from '../PatientDetail/Section';

/** Whether a stolen computer would give up its patients' records. */
function DiskProtection() {
  const [state, setState] = useState('checking');
  const available = Boolean(window.electronAPI?.getDiskProtection);
  useEffect(() => {
    if (!available) return;
    window.electronAPI
      .getDiskProtection()
      .then(setState)
      .catch(() => setState('unknown'));
  }, [available]);
  if (!available) return null;

  const open = (
    <Button
      color="inherit"
      onClick={() => window.electronAPI.openDiskProtection().catch(() => {})}
      sx={{ whiteSpace: 'nowrap' }}
    >
      Open Windows settings
    </Button>
  );
  return (
    <Section title="If this computer is stolen">
      {state === 'checking' && <Typography color="text.secondary">Checking the disk</Typography>}
      {state === 'on' && (
        <Alert severity="success">
          The disk is encrypted, so the records on it cannot be read without signing in to Windows.
        </Alert>
      )}
      {state === 'off' && (
        <Alert severity="warning" action={open}>
          The disk is not encrypted. Someone who takes this computer could read every record on it
          without a password. Turn on Device encryption in Windows.
        </Alert>
      )}
      {state === 'unknown' && (
        <Alert severity="info" action={open}>
          DentCare could not tell whether the disk is encrypted. Check that Device encryption or
          BitLocker is on.
        </Alert>
      )}
    </Section>
  );
}

export default DiskProtection;
