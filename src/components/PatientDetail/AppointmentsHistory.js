import React, { useState, useEffect, useCallback } from 'react';
import { currencySymbol } from '../../utils/currency';
import { useStatusStyles } from '../../theme/statusTokens';
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  IconButton,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';
import EventIcon from '@mui/icons-material/Event';
import AddIcon from '@mui/icons-material/Add';
import EventRepeatIcon from '@mui/icons-material/EventRepeat';
import NoteAltIcon from '@mui/icons-material/NoteAlt';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import CancelIcon from '@mui/icons-material/Cancel';
import PersonOffIcon from '@mui/icons-material/PersonOff';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import AccessTimeIcon from '@mui/icons-material/AccessTime';
import MedicalServicesIcon from '@mui/icons-material/MedicalServices';
import { format, parseISO, isPast, isToday, isFuture } from 'date-fns';
import { motion } from 'framer-motion';
import {
  getAppointmentsByPatientAsync,
  updateAppointmentAsync,
  updatePatient,
} from '../../services/database';

// Format 24-hour time to 12-hour format
const formatTime = (time24) => {
  if (!time24 || typeof time24 !== 'string') return time24;
  if (time24.includes('AM') || time24.includes('PM')) return time24;

  const [hours, minutes] = time24.split(':').map(Number);
  if (isNaN(hours) || isNaN(minutes)) return time24;

  const period = hours >= 12 ? 'PM' : 'AM';
  const hour12 = hours % 12 || 12;
  return `${hour12}:${minutes.toString().padStart(2, '0')} ${period}`;
};

function AppointmentsHistory({ patientId, onScheduleNew, onAddNote }) {
  // One shared definition — see src/theme/statusTokens.js.
  const getStatusColor = useStatusStyles().appointment;

  const [appointments, setAppointments] = useState([]);

  const loadAppointments = useCallback(async () => {
    // Asked for by patient, not filtered in the browser.
    //
    // This used to load every appointment in the clinic in order to show one
    // patient's — invisible at a few hundred rows, and seconds of stall on a
    // practice with five years of history, every time a patient record is
    // opened. The by-patient query and its index already existed.
    const patientAppointments = (await getAppointmentsByPatientAsync(patientId))
      .slice()
      .sort((a, b) => {
        // Sort by date descending (newest first), but upcoming first
        const dateA = parseISO(a.appointment_date);
        const dateB = parseISO(b.appointment_date);
        const aIsUpcoming = isFuture(dateA) || isToday(dateA);
        const bIsUpcoming = isFuture(dateB) || isToday(dateB);

        if (aIsUpcoming && !bIsUpcoming) return -1;
        if (!aIsUpcoming && bIsUpcoming) return 1;

        // Both upcoming: sort ascending (nearest first)
        if (aIsUpcoming && bIsUpcoming) {
          return dateA - dateB;
        }

        // Both past: sort descending (most recent first)
        return dateB - dateA;
      });
    setAppointments(patientAppointments);
  }, [patientId]);

  useEffect(() => {
    loadAppointments();
  }, [loadAppointments]);

  const handleQuickStatusChange = async (apt, newStatus) => {
    try {
      await updateAppointmentAsync(apt.id, { ...apt, status: newStatus });
      if (newStatus === 'completed') {
        await updatePatient(apt.patient_id, { last_visit: apt.appointment_date });
      }
      loadAppointments();
    } catch (e) {
      console.error('Failed to update status:', e);
    }
  };

  // How often this patient does not turn up. Free: the rows are already here.
  const attendance = appointments.reduce(
    (counts, apt) => ({
      noShows: counts.noShows + (apt.status === 'no-show' ? 1 : 0),
      cancellations: counts.cancellations + (apt.status === 'cancelled' ? 1 : 0),
    }),
    { noShows: 0, cancellations: 0 }
  );

  const upcomingAppointments = appointments.filter((apt) => {
    const date = parseISO(apt.appointment_date);
    return (isFuture(date) || isToday(date)) && apt.status === 'scheduled';
  });

  const pastAppointments = appointments.filter((apt) => {
    const date = parseISO(apt.appointment_date);
    return (isPast(date) && !isToday(date)) || apt.status !== 'scheduled';
  });

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
    >
      <Card sx={{ borderRadius: 3 }}>
        <CardContent sx={{ p: 0 }}>
          {/* Header */}
          <Box sx={{ p: 2.5, borderBottom: '1px solid', borderColor: 'divider' }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Stack direction="row" spacing={1.5} alignItems="center">
                <Box
                  sx={{
                    width: 36,
                    height: 36,
                    borderRadius: 2,
                    background: 'transparent',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <EventIcon sx={{ color: '#64748B', fontSize: 18 }} />
                </Box>
                <Box>
                  <Typography variant="subtitle1" fontWeight={700}>
                    Appointments History
                  </Typography>
                  <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
                    <Typography variant="caption" color="text.secondary">
                      {appointments.length} total appointments
                    </Typography>
                    {/* A pattern of missed appointments was recorded on every
                        row and summarised nowhere, so the desk had no way to
                        see it before offering someone a prime Saturday slot.
                        Counted from the rows already on screen. */}
                    {attendance.noShows > 0 && (
                      <Chip
                        size="small"
                        label={`${attendance.noShows} no-show${attendance.noShows === 1 ? '' : 's'}`}
                        sx={{
                          height: 18,
                          fontSize: 10,
                          fontWeight: 700,
                          bgcolor: 'warning.soft',
                          color: 'warning.dark',
                        }}
                      />
                    )}
                    {attendance.cancellations > 0 && (
                      <Chip
                        size="small"
                        label={`${attendance.cancellations} cancelled`}
                        sx={{
                          height: 18,
                          fontSize: 10,
                          fontWeight: 700,
                          bgcolor: 'action.hover',
                          color: 'text.secondary',
                        }}
                      />
                    )}
                  </Stack>
                </Box>
              </Stack>
              {onScheduleNew && (
                <Button
                  variant="contained"
                  size="small"
                  startIcon={<AddIcon />}
                  onClick={onScheduleNew}
                >
                  Schedule
                </Button>
              )}
            </Stack>
          </Box>

          {/* Content */}
          <Box sx={{ p: 2.5 }}>
            {appointments.length === 0 ? (
              <Box sx={{ textAlign: 'center', py: 4 }}>
                <EventIcon sx={{ fontSize: 48, color: 'divider', mb: 1 }} />
                <Typography color="text.secondary">No appointments found</Typography>
                {onScheduleNew && (
                  <Button
                    variant="outlined"
                    startIcon={<AddIcon />}
                    onClick={onScheduleNew}
                    sx={{ mt: 2 }}
                  >
                    Schedule First Appointment
                  </Button>
                )}
              </Box>
            ) : (
              <Stack spacing={3}>
                {/* Upcoming Appointments */}
                {upcomingAppointments.length > 0 && (
                  <Box>
                    <Typography
                      variant="caption"
                      color="primary"
                      sx={{ fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5 }}
                    >
                      Upcoming ({upcomingAppointments.length})
                    </Typography>
                    <Stack spacing={1.5} sx={{ mt: 1.5 }}>
                      {upcomingAppointments.map((apt) => {
                        const statusColors = getStatusColor(apt.status);
                        const aptDate = parseISO(apt.appointment_date);
                        const isAptToday = isToday(aptDate);

                        return (
                          <Box
                            key={apt.id}
                            sx={{
                              p: 2,
                              borderRadius: 2,
                              border: isAptToday ? '2px solid #8b5cf6' : '1px solid #e2e8f0',
                              bgcolor: isAptToday ? '#EEF2FF' : 'white',
                            }}
                          >
                            <Stack
                              direction="row"
                              justifyContent="space-between"
                              alignItems="flex-start"
                            >
                              <Box>
                                <Stack direction="row" spacing={1} alignItems="center">
                                  <Typography variant="subtitle2" fontWeight={700}>
                                    {isAptToday ? 'Today' : format(aptDate, 'EEE, MMM d, yyyy')}
                                  </Typography>
                                  {isAptToday && (
                                    <Chip
                                      label="Today"
                                      size="small"
                                      color="primary"
                                      sx={{ height: 20, fontSize: 10 }}
                                    />
                                  )}
                                </Stack>
                                <Stack
                                  direction="row"
                                  spacing={1}
                                  alignItems="center"
                                  sx={{ mt: 0.5 }}
                                >
                                  <AccessTimeIcon sx={{ fontSize: 14, color: 'text.disabled' }} />
                                  <Typography variant="body2" color="text.secondary">
                                    {formatTime(apt.appointment_time)}
                                    {apt.duration && ` • ${apt.duration} min`}
                                  </Typography>
                                </Stack>
                                {apt.type && (
                                  <Typography
                                    variant="caption"
                                    color="text.secondary"
                                    sx={{ display: 'block', mt: 0.5 }}
                                  >
                                    {apt.type}
                                  </Typography>
                                )}
                                {apt.procedure_name && (
                                  <Stack
                                    direction="row"
                                    spacing={0.5}
                                    alignItems="center"
                                    sx={{ mt: 0.5 }}
                                  >
                                    <MedicalServicesIcon
                                      sx={{ fontSize: 14, color: 'primary.main' }}
                                    />
                                    <Typography
                                      variant="body2"
                                      color="text.secondary"
                                      fontSize={13}
                                    >
                                      {apt.procedure_code && `${apt.procedure_code} - `}
                                      {apt.procedure_name}
                                    </Typography>
                                    {apt.procedure_cost > 0 && (
                                      <Chip
                                        label={`Est. ${currencySymbol()}${apt.procedure_cost}`}
                                        size="small"
                                        sx={{
                                          height: 18,
                                          fontSize: 10,
                                          bgcolor: 'success.soft',
                                          color: 'success.dark',
                                        }}
                                      />
                                    )}
                                  </Stack>
                                )}
                              </Box>
                              <Stack direction="row" spacing={0.5} alignItems="center">
                                <Chip
                                  label={apt.status}
                                  size="small"
                                  sx={{
                                    fontWeight: 600,
                                    bgcolor: statusColors.bg,
                                    color: statusColors.color,
                                  }}
                                />
                                <Tooltip title="Mark Completed">
                                  <IconButton
                                    size="small"
                                    onClick={() => handleQuickStatusChange(apt, 'completed')}
                                    sx={{ color: 'success.main' }}
                                  >
                                    <CheckCircleIcon fontSize="small" />
                                  </IconButton>
                                </Tooltip>
                                <Tooltip title="Mark No-Show">
                                  <IconButton
                                    size="small"
                                    onClick={() => handleQuickStatusChange(apt, 'no-show')}
                                    sx={{ color: 'warning.main' }}
                                  >
                                    <PersonOffIcon fontSize="small" />
                                  </IconButton>
                                </Tooltip>
                                <Tooltip title="Cancel">
                                  <IconButton
                                    size="small"
                                    onClick={() => handleQuickStatusChange(apt, 'cancelled')}
                                    sx={{ color: 'error.main' }}
                                  >
                                    <CancelIcon fontSize="small" />
                                  </IconButton>
                                </Tooltip>
                              </Stack>
                            </Stack>
                            {apt.notes && (
                              <Typography
                                variant="caption"
                                color="text.secondary"
                                sx={{ display: 'block', mt: 1 }}
                              >
                                Note: {apt.notes}
                              </Typography>
                            )}
                          </Box>
                        );
                      })}
                    </Stack>
                  </Box>
                )}

                {/* Past Appointments */}
                {pastAppointments.length > 0 && (
                  <Box>
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      sx={{ fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5 }}
                    >
                      Past ({pastAppointments.length})
                    </Typography>
                    <Stack spacing={1} sx={{ mt: 1.5 }}>
                      {pastAppointments.slice(0, 10).map((apt) => {
                        const statusColors = getStatusColor(apt.status);
                        const aptDate = parseISO(apt.appointment_date);

                        return (
                          <Box
                            key={apt.id}
                            sx={{
                              p: 1.5,
                              borderRadius: 2,
                              bgcolor: 'background.default',
                              border: '1px solid',
                              borderColor: 'divider',
                            }}
                          >
                            <Stack
                              direction="row"
                              justifyContent="space-between"
                              alignItems="center"
                            >
                              <Box>
                                <Typography variant="body2" fontWeight={600}>
                                  {format(aptDate, 'dd/MM/yyyy')} at{' '}
                                  {formatTime(apt.appointment_time)}
                                </Typography>
                                {apt.type && (
                                  <Typography variant="caption" color="text.secondary">
                                    {apt.type}
                                  </Typography>
                                )}
                                {apt.procedure_name && (
                                  <Typography
                                    variant="caption"
                                    color="text.secondary"
                                    sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}
                                  >
                                    <MedicalServicesIcon
                                      sx={{ fontSize: 12, color: 'primary.main' }}
                                    />
                                    {apt.procedure_code && `${apt.procedure_code} - `}
                                    {apt.procedure_name}
                                    {apt.procedure_cost > 0 &&
                                      ` (est. ${currencySymbol()}${apt.procedure_cost})`}
                                  </Typography>
                                )}
                              </Box>
                              <Stack direction="row" spacing={0.5} alignItems="center">
                                <Chip
                                  label={apt.status}
                                  size="small"
                                  sx={{
                                    height: 22,
                                    fontSize: 11,
                                    fontWeight: 600,
                                    bgcolor: statusColors.bg,
                                    color: statusColors.color,
                                  }}
                                />
                                {(apt.status === 'cancelled' || apt.status === 'no-show') && (
                                  <Tooltip title="Reschedule">
                                    <IconButton
                                      size="small"
                                      onClick={() => handleQuickStatusChange(apt, 'scheduled')}
                                      sx={{ color: 'info.main' }}
                                    >
                                      <PlayArrowIcon fontSize="small" />
                                    </IconButton>
                                  </Tooltip>
                                )}
                                {apt.status === 'completed' && onScheduleNew && (
                                  <Tooltip title="Book Follow-Up">
                                    <IconButton
                                      size="small"
                                      onClick={onScheduleNew}
                                      sx={{ color: 'success.dark' }}
                                    >
                                      <EventRepeatIcon fontSize="small" />
                                    </IconButton>
                                  </Tooltip>
                                )}
                                {apt.status === 'completed' && apt.procedure_code && onAddNote && (
                                  <Tooltip title="Add Clinical Note">
                                    <IconButton
                                      size="small"
                                      onClick={() => onAddNote(apt.procedure_code)}
                                      sx={{ color: 'primary.main' }}
                                    >
                                      <NoteAltIcon fontSize="small" />
                                    </IconButton>
                                  </Tooltip>
                                )}
                              </Stack>
                            </Stack>
                          </Box>
                        );
                      })}
                      {pastAppointments.length > 10 && (
                        <Typography
                          variant="caption"
                          color="text.secondary"
                          sx={{ textAlign: 'center', display: 'block' }}
                        >
                          + {pastAppointments.length - 10} more appointments
                        </Typography>
                      )}
                    </Stack>
                  </Box>
                )}
              </Stack>
            )}
          </Box>
        </CardContent>
      </Card>
    </motion.div>
  );
}

export default AppointmentsHistory;
