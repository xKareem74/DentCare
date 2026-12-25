import React from 'react';
import { Box, Button, Popover, Stack, Typography } from '@mui/material';
import { useNavigate } from 'react-router-dom';
import AppointmentActions from './AppointmentActions';
import MedicalAlertBanner from '../Common/MedicalAlertBanner';
import { timeLabel } from '../../utils/clinicHours';
import { stageOf } from './DayView';

/** What you can do with a booking, opened from its block on the calendar. */
function AppointmentPopover({
  target,
  patient,
  onClose,
  onCheckIn,
  onStatusChange,
  onEdit,
  onBookFollowUp,
  onRemind,
  onToggleConfirmed,
}) {
  const navigate = useNavigate();
  const apt = target?.apt;
  if (!apt) return null;

  // Every choice leads somewhere else, so the card gets out of the way first.
  const then =
    (fn) =>
    (...args) => {
      onClose();
      fn(...args);
    };

  const today = new Date();
  const isToday =
    apt.appointment_date ===
    `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(
      today.getDate()
    ).padStart(2, '0')}`;

  const stage = stageOf(apt);
  const main = {
    booked: isToday && { label: 'Check in', run: () => onCheckIn(apt, 'waiting') },
    waiting: { label: 'Seat patient', run: () => onCheckIn(apt, 'seated') },
    chair: { label: 'Finish visit', run: () => onStatusChange(apt, 'completed') },
    done: { label: 'Book next visit', run: () => onBookFollowUp(apt) },
    noshow: { label: 'Book again', run: () => onBookFollowUp(apt) },
  }[stage];

  return (
    <Popover
      open
      anchorEl={target.anchor}
      onClose={onClose}
      anchorOrigin={{ vertical: 'top', horizontal: 'right' }}
      transformOrigin={{ vertical: 'top', horizontal: 'left' }}
      slotProps={{ paper: { sx: { width: 320, maxWidth: 'calc(100vw - 32px)', p: 2.25, ml: 1 } } }}
    >
      <Typography dir="auto" sx={{ fontSize: 17, fontWeight: 600 }}>
        {apt.patient_name}
      </Typography>
      <Typography sx={{ fontSize: 14, color: 'text.secondary' }}>
        {[
          timeLabel(apt.appointment_time),
          `${apt.duration || 30} minutes`,
          apt.procedure_name || apt.type,
          apt.provider_name,
        ]
          .filter(Boolean)
          .join(', ')}
      </Typography>
      {patient?.phone && (
        <Typography sx={{ fontSize: 14, color: 'text.secondary' }}>{patient.phone}</Typography>
      )}
      {stage === 'booked' && (
        <Typography sx={{ fontSize: 14, color: apt.confirmed ? 'success.main' : 'text.secondary' }}>
          {apt.confirmed ? 'Confirmed' : 'Not confirmed yet'}
        </Typography>
      )}
      {apt.notes && (
        <Typography dir="auto" sx={{ mt: 1, fontSize: 14 }}>
          {apt.notes}
        </Typography>
      )}
      {patient && (
        <Box sx={{ mt: 1.25 }}>
          <MedicalAlertBanner patient={patient} dense />
        </Box>
      )}
      <Stack spacing={1} sx={{ mt: 1.75 }}>
        {main && (
          <Button variant="contained" onClick={then(main.run)}>
            {main.label}
          </Button>
        )}
        <Stack direction="row" spacing={1} alignItems="center">
          <Button
            fullWidth
            variant="outlined"
            onClick={() => navigate(`/patients/${apt.patient_id}`)}
            sx={{ whiteSpace: 'nowrap', px: 1, flexShrink: 0, width: 'auto', flexGrow: 1 }}
          >
            Open patient
          </Button>
          <Button fullWidth variant="outlined" onClick={then(() => onEdit(apt))}>
            Change
          </Button>
          <AppointmentActions
            menuOnly
            appointment={apt}
            patient={patient}
            onRemind={then(onRemind)}
            onStatusChange={then(onStatusChange)}
            onToggleConfirmed={then(onToggleConfirmed)}
          />
        </Stack>
      </Stack>
    </Popover>
  );
}

export default AppointmentPopover;
