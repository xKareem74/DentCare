import React from 'react';
import { Button, Stack } from '@mui/material';
import { format } from 'date-fns';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import PersonOffIcon from '@mui/icons-material/PersonOff';
import CancelIcon from '@mui/icons-material/Cancel';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import EventRepeatIcon from '@mui/icons-material/EventRepeat';
import EditIcon from '@mui/icons-material/Edit';
import MeetingRoomIcon from '@mui/icons-material/MeetingRoom';

/**
 * The one definition of what you can do to an appointment.
 *
 * These buttons used to be written out separately on the agenda list, the
 * calendar day list and the dashboard, and they drifted: No-Show, Remind and
 * Book Follow-Up only ever existed on the agenda, which is not the view the
 * app opens on, so in practice they could not be reached. Confirmation was the
 * same — a checkbox in the editor with nothing on the card to show or change
 * it.
 *
 * A screen opts into an action by passing its handler. Passing nothing hides
 * the button, so a screen with no appointment editor simply leaves out
 * `onEdit` rather than rendering a button that cannot work. Adding an action
 * here makes it appear on every screen at once, which is the point.
 */
function AppointmentActions({
  appointment: apt,
  patient,
  onRemind,
  onStatusChange,
  onBookFollowUp,
  onCheckIn,
  onEdit,
  onOpenPatient,
  dense = false,
}) {
  if (!apt) return null;

  const live = apt.status === 'scheduled' || apt.status === 'in-progress';
  const isToday = apt.appointment_date === format(new Date(), 'yyyy-MM-dd');

  // The day list and the dashboard put these under a narrow card, so they run
  // at a smaller size than the full-width agenda rows.
  const icon = dense ? 14 : 16;
  const base = {
    borderRadius: 5,
    px: dense ? 1 : 1.5,
    py: dense ? 0.25 : 0.5,
    fontSize: dense ? 10 : 12,
    fontWeight: 600,
    textTransform: 'none',
    minWidth: 0,
  };

  const stop = (handler) => (e) => {
    e.stopPropagation();
    handler(e);
  };

  return (
    <Stack
      direction="row"
      spacing={dense ? 0.5 : 0.75}
      alignItems="center"
      flexWrap="wrap"
      useFlexGap
    >
      {/* Reminder — only while the booking is still going ahead, and only if
          there is a number to send it to. */}
      {live && patient?.phone && onRemind && (
        <Button
          size="small"
          startIcon={<WhatsAppIcon sx={{ fontSize: icon }} />}
          onClick={stop((e) => onRemind(apt, patient, e))}
          sx={{
            ...base,
            bgcolor: 'success.soft',
            color: 'success.dark',
            '&:hover': { bgcolor: 'success.softBorder' },
          }}
        >
          Remind
        </Button>
      )}

      {/* Arrival, so the front desk does not have to leave the day's schedule
          to say someone has walked in. Only today, and only once. */}
      {apt.status === 'scheduled' && isToday && !apt.checked_in_at && onCheckIn && (
        <Button
          size="small"
          startIcon={<MeetingRoomIcon sx={{ fontSize: icon }} />}
          onClick={stop((e) => onCheckIn(apt, 'waiting', e))}
          sx={{
            ...base,
            bgcolor: 'primary.soft',
            color: 'primary.dark',
            '&:hover': { bgcolor: 'primary.soft' },
          }}
        >
          Check In
        </Button>
      )}

      {apt.status === 'scheduled' && onStatusChange && (
        <>
          <Button
            size="small"
            startIcon={<CheckCircleIcon sx={{ fontSize: icon }} />}
            onClick={stop((e) => onStatusChange(apt, 'completed', e))}
            sx={{
              ...base,
              bgcolor: 'success.soft',
              color: 'success.dark',
              '&:hover': { bgcolor: 'success.softBorder' },
            }}
          >
            Complete
          </Button>
          <Button
            size="small"
            startIcon={<PersonOffIcon sx={{ fontSize: icon }} />}
            onClick={stop((e) => onStatusChange(apt, 'no-show', e))}
            sx={{
              ...base,
              bgcolor: 'warning.soft',
              color: 'warning.dark',
              '&:hover': { bgcolor: 'warning.softBorder' },
            }}
          >
            No-Show
          </Button>
          <Button
            size="small"
            startIcon={<CancelIcon sx={{ fontSize: icon }} />}
            onClick={stop((e) => onStatusChange(apt, 'cancelled', e))}
            sx={{
              ...base,
              bgcolor: 'error.soft',
              color: 'error.main',
              '&:hover': { bgcolor: 'error.softBorder' },
            }}
          >
            Cancel
          </Button>
        </>
      )}

      {(apt.status === 'cancelled' || apt.status === 'no-show') && onStatusChange && (
        <Button
          size="small"
          startIcon={<PlayArrowIcon sx={{ fontSize: icon }} />}
          onClick={stop((e) => onStatusChange(apt, 'scheduled', e))}
          sx={{
            ...base,
            bgcolor: 'info.soft',
            color: 'info.main',
            '&:hover': { bgcolor: 'info.softBorder' },
          }}
        >
          Reschedule
        </Button>
      )}

      {apt.status === 'completed' && onBookFollowUp && (
        <Button
          size="small"
          startIcon={<EventRepeatIcon sx={{ fontSize: icon }} />}
          onClick={stop((e) => onBookFollowUp(apt, e))}
          sx={{
            ...base,
            bgcolor: 'success.soft',
            color: 'success.dark',
            '&:hover': { bgcolor: 'success.softBorder' },
          }}
        >
          Book Follow-Up
        </Button>
      )}

      {onEdit && (
        <Button
          size="small"
          startIcon={<EditIcon sx={{ fontSize: icon }} />}
          onClick={stop((e) => onEdit(apt, e))}
          sx={{
            ...base,
            bgcolor: 'action.hover',
            color: 'text.secondary',
            '&:hover': { bgcolor: 'divider' },
          }}
        >
          Edit
        </Button>
      )}

      {patient && onOpenPatient && (
        <Button
          size="small"
          onClick={stop((e) => onOpenPatient(apt, e))}
          sx={{
            ...base,
            bgcolor: 'primary.soft',
            color: 'primary.dark',
            '&:hover': { bgcolor: 'primary.soft' },
          }}
        >
          Patient
        </Button>
      )}
    </Stack>
  );
}

export default AppointmentActions;
