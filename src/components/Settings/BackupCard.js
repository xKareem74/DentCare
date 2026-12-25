import React, { useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Collapse,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  MenuItem,
  Stack,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import { format, parseISO } from 'date-fns';
import { backupProblem, useBackupStatus } from '../../hooks/useBackupStatus';
import ConfirmDialog from '../Common/ConfirmDialog';
import Section from '../PatientDetail/Section';
import BackupPasswordDialog from './BackupPasswordDialog';

const when = (iso) => format(parseISO(iso), 'd MMMM yyyy, h:mm a');

/** Automatic backups, their password, and putting one back. */
function BackupCard({ onMessage, onExport, onImport }) {
  const { status, refresh, save, chooseFolder } = useBackupStatus();
  const [busy, setBusy] = useState(false);
  const [settingPassword, setSettingPassword] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [more, setMore] = useState(false);
  // A backup waiting for its password, then one waiting for a yes.
  const [asking, setAsking] = useState(null);
  const [restore, setRestore] = useState(null);

  const attempt = async (action) => {
    setBusy(true);
    try {
      await action();
    } catch (e) {
      onMessage({ type: 'error', text: e.message });
    }
    setBusy(false);
  };

  const backUpNow = () =>
    attempt(async () => {
      const result = await window.electronAPI.backupDatabase();
      if (result.canceled) return;
      onMessage(
        result.success
          ? {
              type: 'success',
              text: `Backup saved to ${result.path}, with ${result.photoFiles || 0} photos.`,
            }
          : { type: 'error', text: `Backup failed: ${result.error}` }
      );
      refresh();
    });

  const opened = (result) => {
    if (result.canceled) return;
    if (result.needsPassword) {
      setAsking({ password: '', error: result.error });
      return;
    }
    setAsking(null);
    if (result.success) setRestore(result);
    else onMessage({ type: 'error', text: result.error });
  };

  const confirmRestore = () =>
    attempt(async () => {
      const result = await window.electronAPI.restoreChosenBackup();
      setRestore(null);
      if (!result.success) throw new Error(`Restore failed: ${result.error}`);
      // Every screen is holding the old records. Start again from sign-in.
      window.location.reload();
    });

  const problem = backupProblem(status);

  return (
    <Section title="Backups" hint="A complete copy: every record, photo and setting.">
      {!status && (
        <Typography color="text.secondary">
          Backups are made on the clinic&apos;s main computer. Open Settings there.
        </Typography>
      )}
      {status && (
        <Stack spacing={2}>
          {problem && <Alert severity="warning">{problem}</Alert>}
          {status.lastBackupAt && (
            <Typography>
              Last backup: <strong>{when(status.lastBackupAt)}</strong>
            </Typography>
          )}

          {status.folder ? (
            <>
              <Box>
                <FormControlLabel
                  control={
                    <Switch
                      checked={status.enabled}
                      onChange={(e) => attempt(() => save({ enabled: e.target.checked }))}
                    />
                  }
                  label="Back up automatically"
                />
                <Typography
                  sx={{ fontSize: 14, color: 'text.secondary', overflowWrap: 'anywhere' }}
                >
                  Into {status.folder}
                </Typography>
              </Box>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                <TextField
                  select
                  fullWidth
                  size="small"
                  label="How often"
                  value={status.everyDays}
                  onChange={(e) => attempt(() => save({ everyDays: Number(e.target.value) }))}
                >
                  <MenuItem value={1}>Every day</MenuItem>
                  <MenuItem value={3}>Every 3 days</MenuItem>
                  <MenuItem value={7}>Every week</MenuItem>
                </TextField>
                <TextField
                  select
                  fullWidth
                  size="small"
                  label="Keep"
                  value={status.keep}
                  onChange={(e) => attempt(() => save({ keep: Number(e.target.value) }))}
                >
                  {[3, 7, 14, 30].map((n) => (
                    <MenuItem key={n} value={n}>
                      The last {n}
                    </MenuItem>
                  ))}
                </TextField>
              </Stack>
            </>
          ) : (
            <Typography>
              Choose a folder once and DentCare backs itself up every day. Use a USB stick or a
              synced folder, not this computer&apos;s own disk.
            </Typography>
          )}

          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
            <Button
              variant={status.folder ? 'outlined' : 'contained'}
              onClick={() => attempt(chooseFolder)}
              disabled={busy}
            >
              {status.folder ? 'Change folder' : 'Choose backup folder'}
            </Button>
            <Button variant="outlined" onClick={backUpNow} disabled={busy}>
              Back up now
            </Button>
          </Stack>

          <Box sx={{ pt: 2, borderTop: '1px solid', borderColor: 'divider' }}>
            <Typography sx={{ fontWeight: 600 }}>
              {status.locked ? 'Protected with a password' : 'Not protected'}
            </Typography>
            <Typography sx={{ fontSize: 14, color: 'text.secondary', mb: 1 }}>
              {status.locked
                ? 'New backups can only be opened with it. You will need it to restore on another computer.'
                : 'Anyone who finds a backup can read your patients’ records.'}
            </Typography>
            <Stack direction="row" spacing={1}>
              <Button variant="outlined" onClick={() => setSettingPassword(true)}>
                {status.locked ? 'Change password' : 'Set a password'}
              </Button>
              {status.locked && <Button onClick={() => setRemoving(true)}>Remove</Button>}
            </Stack>
          </Box>

          <Box sx={{ pt: 1, borderTop: '1px solid', borderColor: 'divider' }}>
            <Button onClick={() => setMore(!more)} aria-expanded={more}>
              {more ? 'Hide' : 'Restore or move data'}
            </Button>
            <Collapse in={more} unmountOnExit>
              <Stack spacing={1} alignItems="flex-start" sx={{ mt: 1 }}>
                <Button
                  variant="outlined"
                  disabled={busy}
                  onClick={() =>
                    attempt(async () => opened(await window.electronAPI.chooseBackupToRestore()))
                  }
                >
                  Restore a backup
                </Button>
                <Typography sx={{ fontSize: 14, color: 'text.secondary', pt: 1 }}>
                  A data file (JSON) moves patients and bills between systems. It leaves out photos
                  and is never protected by the password, so it is not a backup.
                </Typography>
                <Stack direction="row" spacing={1}>
                  <Button onClick={onExport}>Export data file</Button>
                  <Button onClick={onImport}>Import data file</Button>
                </Stack>
              </Stack>
            </Collapse>
          </Box>
        </Stack>
      )}

      {settingPassword && (
        <BackupPasswordDialog
          locked={status.locked}
          onClose={() => setSettingPassword(false)}
          onSaved={() => {
            setSettingPassword(false);
            refresh();
            onMessage({
              type: 'success',
              text: 'New backups are protected. Older ones in the folder are not, so delete them once a new one is made.',
            });
          }}
        />
      )}
      <ConfirmDialog
        open={removing}
        onClose={() => setRemoving(false)}
        onConfirm={() => {
          setRemoving(false);
          attempt(async () => {
            await window.electronAPI.setBackupPassword(null);
            refresh();
          });
        }}
        title="Remove the backup password?"
        message="New backups could be read by anyone who finds them. Backups you already have still need the password."
        confirmText="Remove"
        variant="warning"
      />

      <Dialog open={Boolean(asking)} onClose={() => setAsking(null)} fullWidth maxWidth="xs">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            attempt(async () =>
              opened(await window.electronAPI.unlockChosenBackup(asking.password))
            );
          }}
        >
          <DialogTitle>This backup is protected</DialogTitle>
          <DialogContent>
            <TextField
              autoFocus
              fullWidth
              type="password"
              label="Backup password"
              value={asking?.password || ''}
              onChange={(e) => setAsking({ password: e.target.value, error: '' })}
              error={Boolean(asking?.error)}
              helperText={asking?.error || 'The one set when this backup was made'}
              sx={{ mt: 1 }}
            />
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2.5 }}>
            <Button onClick={() => setAsking(null)}>Cancel</Button>
            <Button type="submit" variant="contained" disabled={busy || !asking?.password}>
              Open
            </Button>
          </DialogActions>
        </form>
      </Dialog>

      {/* Replaces everything, so say what goes and what comes back. */}
      <Dialog
        open={Boolean(restore)}
        onClose={() => !busy && setRestore(null)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>Restore this backup?</DialogTitle>
        <DialogContent>
          {restore && (
            <Stack spacing={2}>
              <Typography>
                Backup from <strong>{when(restore.createdAt)}</strong>: {restore.patients} patients,{' '}
                {restore.appointments} appointments, {restore.billing} charges, {restore.payments}{' '}
                payments and {restore.photoFiles} photos.
              </Typography>
              <Alert severity="warning">
                Everything in DentCare now will be replaced, including anything added since this
                backup. A copy of the current data is saved first. Everyone will need to sign in
                again, with the passwords from the backup.
              </Alert>
              {restore.photoFiles < restore.photos && (
                <Alert severity="error">
                  This backup is missing {restore.photos - restore.photoFiles} of its{' '}
                  {restore.photos} photos. Backups made before version 1.5.1 did not include them.
                </Alert>
              )}
            </Stack>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Button onClick={() => setRestore(null)} disabled={busy}>
            Cancel
          </Button>
          <Button variant="contained" color="error" onClick={confirmRestore} disabled={busy}>
            {busy ? 'Restoring' : 'Replace and restore'}
          </Button>
        </DialogActions>
      </Dialog>
    </Section>
  );
}

export default BackupCard;
