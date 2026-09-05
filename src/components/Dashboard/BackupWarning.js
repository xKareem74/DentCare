import React, { useEffect, useState } from 'react';
import { Alert, Button } from '@mui/material';
import { useNavigate } from 'react-router-dom';
import { differenceInDays, parseISO } from 'date-fns';

/**
 * Say, on the screen everyone opens, when nothing is being backed up.
 *
 * The warning already existed inside Settings, which is the one place someone
 * who has never set up backups is least likely to look. It also read the date
 * of the last MANUAL backup out of localStorage, so it knew nothing about the
 * automatic schedule and nothing about backups taken on another machine.
 *
 * This asks the main process what the schedule actually is: whether it is on,
 * and when it last ran. Two different problems, worded differently, because
 * "you never set this up" and "this has quietly stopped working" need
 * different reactions from the reader.
 */

// A backup that has not run in this long is treated as stalled — the schedule
// runs daily by default, so a week's silence means something is wrong.
const STALE_DAYS = 7;

function BackupWarning() {
  const navigate = useNavigate();
  const [state, setState] = useState(null);

  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      try {
        const schedule = await window.electronAPI?.getBackupSchedule?.();
        if (!cancelled) setState(schedule || null);
      } catch {
        // If the question cannot be answered, say nothing rather than crying
        // wolf about backups that may well be running.
      }
    };
    check();
    // Re-check after a backup runs, so the warning clears itself.
    const off = window.electronAPI?.onBackupCompleted?.(check);
    return () => {
      cancelled = true;
      if (typeof off === 'function') off();
    };
  }, []);

  if (!state) return null;

  const configured = Boolean(state.enabled && state.folder);
  const daysSince = state.lastAt ? differenceInDays(new Date(), parseISO(state.lastAt)) : null;
  const stalled = configured && (daysSince === null || daysSince >= STALE_DAYS);

  if (!configured) {
    return (
      <Alert
        severity="warning"
        sx={{ borderRadius: 2, mb: 2 }}
        action={
          <Button
            color="inherit"
            size="small"
            onClick={() => navigate('/settings')}
            sx={{ textTransform: 'none', fontWeight: 700 }}
          >
            Set up backups
          </Button>
        }
      >
        <strong>Nothing is being backed up.</strong> If this computer fails, the patient records on
        it are gone. Choose a backup folder in Settings — somewhere off this computer, like a USB
        drive or a synced folder.
      </Alert>
    );
  }

  if (stalled) {
    return (
      <Alert
        severity="error"
        sx={{ borderRadius: 2, mb: 2 }}
        action={
          <Button
            color="inherit"
            size="small"
            onClick={() => navigate('/settings')}
            sx={{ textTransform: 'none', fontWeight: 700 }}
          >
            Check backups
          </Button>
        }
      >
        <strong>Backups have stopped.</strong>{' '}
        {daysSince === null
          ? 'A schedule is set, but no backup has ever completed.'
          : `The last one finished ${daysSince} days ago.`}{' '}
        The backup folder may be unplugged or full.
      </Alert>
    );
  }

  return null;
}

export default BackupWarning;
