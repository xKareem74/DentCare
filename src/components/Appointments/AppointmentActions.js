import React, { useState } from 'react';
import {
  Button,
  Divider,
  IconButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Stack,
  Tooltip,
} from '@mui/material';
import { format } from 'date-fns';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import PersonOffIcon from '@mui/icons-material/PersonOff';
import CancelIcon from '@mui/icons-material/Cancel';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import EventRepeatIcon from '@mui/icons-material/EventRepeat';
import EditIcon from '@mui/icons-material/Edit';
import MeetingRoomIcon from '@mui/icons-material/MeetingRoom';
import PersonIcon from '@mui/icons-material/Person';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import HowToRegIcon from '@mui/icons-material/HowToReg';

/**
 * The one definition of what you can do to an appointment.
 *
 * These buttons used to be written out separately on the agenda list, the
 * calendar day list and the dashboard, and they drifted: No-Show, Remind and
 * Book Follow-Up only ever existed on the agenda. Gathering them here means
 * adding an action makes it appear on every screen at once.
 *
 * A screen opts into an action by passing its handler. Passing nothing hides
 * it, so a screen with no appointment editor simply leaves out `onEdit`.
 *
 * They were also all shown at once: a scheduled booking for today put seven
 * pill buttons on the card - Remind, Check In, Complete, No-Show, Cancel,
 * Edit, Patient - each in a different pastel. Down a full agenda that is fifty
 * coloured pills, and the one you want is no easier to find for it. So there
 * is one button now, the obvious next thing for a booking in that state, and
 * everything else waits behind a quiet menu. Nothing was removed.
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
  onToggleConfirmed,
  dense = false,
  // For a card that already has its own main button: everything goes in the menu.
  menuOnly = false,
}) {
  const [anchor, setAnchor] = useState(null);

  if (!apt) return null;

  const isToday = apt.appointment_date === format(new Date(), 'yyyy-MM-dd');
  const scheduled = apt.status === 'scheduled';
  const dropped = apt.status === 'cancelled' || apt.status === 'no-show';
  const live = scheduled || apt.status === 'in-progress';

  // Card rows are clickable, so every action has to stop the click reaching
  // the card underneath it.
  const stop = (handler) => (e) => {
    e.stopPropagation();
    handler(e);
  };

  const closeMenu = (e) => {
    if (e) e.stopPropagation();
    setAnchor(null);
  };

  const fromMenu = (handler) => (e) => {
    e.stopPropagation();
    setAnchor(null);
    handler(e);
  };

  // The obvious next thing for a booking in this state, and only one.
  let primary = null;
  if (menuOnly) {
    primary = null;
  } else if (scheduled && isToday && !apt.checked_in_at && onCheckIn) {
    primary = {
      label: 'Check in',
      icon: <MeetingRoomIcon sx={{ fontSize: dense ? 14 : 16 }} />,
      onClick: stop((e) => onCheckIn(apt, 'waiting', e)),
    };
  } else if (scheduled && onStatusChange) {
    primary = {
      label: 'Finish visit',
      icon: <CheckCircleIcon sx={{ fontSize: dense ? 14 : 16 }} />,
      onClick: stop((e) => onStatusChange(apt, 'completed', e)),
    };
  } else if (dropped && onStatusChange) {
    primary = {
      label: 'Reschedule',
      icon: <PlayArrowIcon sx={{ fontSize: dense ? 14 : 16 }} />,
      onClick: stop((e) => onStatusChange(apt, 'scheduled', e)),
    };
  } else if (apt.status === 'completed' && onBookFollowUp) {
    primary = {
      label: 'Book follow-up',
      icon: <EventRepeatIcon sx={{ fontSize: dense ? 14 : 16 }} />,
      onClick: stop((e) => onBookFollowUp(apt, e)),
    };
  }

  // Whatever the primary did not take, in the order you would reach for it.
  const items = [];
  if (live && patient?.phone && onRemind) {
    items.push({
      key: 'remind',
      label: 'Send reminder',
      icon: <WhatsAppIcon fontSize="small" />,
      onClick: fromMenu((e) => onRemind(apt, patient, e)),
    });
  }
  if (scheduled && onToggleConfirmed) {
    items.push({
      key: 'confirm',
      label: apt.confirmed ? 'Mark not confirmed' : 'Patient confirmed',
      icon: <HowToRegIcon fontSize="small" />,
      onClick: fromMenu((e) => onToggleConfirmed(apt, e)),
    });
  }
  if (scheduled && onStatusChange && primary?.label !== 'Finish visit') {
    items.push({
      key: 'complete',
      label: 'Finish visit',
      icon: <CheckCircleIcon fontSize="small" />,
      onClick: fromMenu((e) => onStatusChange(apt, 'completed', e)),
    });
  }
  if (scheduled && onStatusChange) {
    items.push({
      key: 'noshow',
      label: 'Mark no-show',
      icon: <PersonOffIcon fontSize="small" />,
      onClick: fromMenu((e) => onStatusChange(apt, 'no-show', e)),
    });
  }
  if (apt.status === 'completed' && onBookFollowUp && primary?.label !== 'Book follow-up') {
    items.push({
      key: 'followup',
      label: 'Book follow-up',
      icon: <EventRepeatIcon fontSize="small" />,
      onClick: fromMenu((e) => onBookFollowUp(apt, e)),
    });
  }
  if (patient && onOpenPatient) {
    items.push({
      key: 'patient',
      label: 'Open patient',
      icon: <PersonIcon fontSize="small" />,
      onClick: fromMenu((e) => onOpenPatient(apt, e)),
    });
  }
  if (onEdit) {
    items.push({
      key: 'edit',
      label: 'Edit appointment',
      icon: <EditIcon fontSize="small" />,
      onClick: fromMenu((e) => onEdit(apt, e)),
    });
  }
  // Cancelling is the one destructive thing here, so it sits last, after a
  // rule, and is the only coloured item in the menu.
  if (scheduled && onStatusChange) {
    items.push({
      key: 'cancel',
      label: 'Cancel appointment',
      icon: <CancelIcon fontSize="small" sx={{ color: 'error.main' }} />,
      onClick: fromMenu((e) => onStatusChange(apt, 'cancelled', e)),
      danger: true,
    });
  }

  if (!primary && items.length === 0) return null;

  return (
    <Stack direction="row" spacing={0.5} alignItems="center" flexWrap="nowrap">
      {primary && (
        <Button
          size="small"
          variant="outlined"
          startIcon={primary.icon}
          onClick={primary.onClick}
          sx={{
            px: dense ? 1 : 1.5,
            py: dense ? 0.25 : 0.5,
            fontSize: dense ? 11 : 12,
            fontWeight: 600,
            textTransform: 'none',
            whiteSpace: 'nowrap',
            minWidth: 0,
          }}
        >
          {primary.label}
        </Button>
      )}

      {items.length > 0 && (
        <>
          <Tooltip title="More">
            <IconButton
              size="small"
              onClick={stop((e) => setAnchor(e.currentTarget))}
              aria-label="More actions"
            >
              <MoreVertIcon sx={{ fontSize: dense ? 16 : 18 }} />
            </IconButton>
          </Tooltip>
          <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={closeMenu}>
            {items.map((item, index) => [
              item.danger && index > 0 ? <Divider key={`${item.key}-rule`} /> : null,
              <MenuItem
                key={item.key}
                onClick={item.onClick}
                sx={item.danger ? { color: 'error.main' } : undefined}
              >
                <ListItemIcon>{item.icon}</ListItemIcon>
                <ListItemText>{item.label}</ListItemText>
              </MenuItem>,
            ])}
          </Menu>
        </>
      )}
    </Stack>
  );
}

export default AppointmentActions;
