import React, { useState } from 'react';
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  TextField,
  Typography,
} from '@mui/material';

/** Choose the password that locks every backup from now on. */
function BackupPasswordDialog({ locked, onClose, onSaved }) {
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async (event) => {
    event.preventDefault();
    if (password !== again) {
      setError('The two passwords are not the same.');
      return;
    }
    setBusy(true);
    try {
      const result = await window.electronAPI.setBackupPassword(password);
      if (result.success) {
        onSaved();
        return;
      }
      setError(result.error);
    } catch (e) {
      setError(e.message);
    }
    setBusy(false);
  };

  return (
    <Dialog open onClose={busy ? undefined : onClose} fullWidth maxWidth="xs">
      <form onSubmit={save}>
        <DialogTitle>{locked ? 'Change backup password' : 'Protect backups'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2}>
            <Typography>
              Nobody can open a backup without this password, even if the USB stick is lost.
            </Typography>
            <TextField
              autoFocus
              type="password"
              label="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              helperText="At least 8 characters"
              autoComplete="new-password"
            />
            <TextField
              type="password"
              label="Type it again"
              value={again}
              onChange={(e) => setAgain(e.target.value)}
              autoComplete="new-password"
            />
            <Alert severity="warning">
              Write it down and keep it away from the backups. If it is forgotten, nobody can open
              them, not even the people who made DentCare.
              {locked && ' Backups you already have still open with the old password.'}
            </Alert>
            {error && <Alert severity="error">{error}</Alert>}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Button onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" variant="contained" disabled={busy || !password || !again}>
            Save password
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}

export default BackupPasswordDialog;
