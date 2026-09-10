import React, { useEffect, useState, useCallback } from 'react';
import { currencySymbol } from '../../utils/currency';
import { Box, Card, Chip, CircularProgress, Stack, Typography } from '@mui/material';
import { motion, AnimatePresence } from 'framer-motion';
import { format, parseISO, isValid } from 'date-fns';

// Icons
import EventIcon from '@mui/icons-material/Event';
import MedicalServicesIcon from '@mui/icons-material/MedicalServices';
import ReceiptLongIcon from '@mui/icons-material/ReceiptLong';
import MedicationIcon from '@mui/icons-material/Medication';
import NoteAltIcon from '@mui/icons-material/NoteAlt';
import ImageIcon from '@mui/icons-material/Image';
import ScienceIcon from '@mui/icons-material/Science';
import PaymentIcon from '@mui/icons-material/Payment';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import CancelIcon from '@mui/icons-material/Cancel';
import ScheduleIcon from '@mui/icons-material/Schedule';
import FilterListIcon from '@mui/icons-material/FilterList';
import TimelineIcon from '@mui/icons-material/Timeline';

import {
  getAppointmentsByPatientAsync,
  getTreatmentPlansAsync,
  getBillingItemsAsync,
  getPrescriptionsAsync,
  getPatientNotesAsync,
  getPatientImagesAsync,
  getLabRequestsAsync,
  getPaymentsByPatientAsync,
} from '../../services/database';
import { colors } from '../../theme';
import EmptyState from '../Common/EmptyState';

// Timeline event types configuration
const eventTypeConfig = {
  appointment: {
    icon: EventIcon,
    color: colors.primary.main,
    bgColor: colors.primary[50],
    label: 'Appointment',
  },
  treatment: {
    icon: MedicalServicesIcon,
    color: colors.secondary.main,
    bgColor: colors.secondary[50],
    label: 'Treatment',
  },
  billing: {
    icon: ReceiptLongIcon,
    color: colors.warning.main,
    bgColor: colors.warning[50],
    label: 'Billing',
  },
  payment: {
    icon: PaymentIcon,
    color: colors.success.main,
    bgColor: colors.success[50],
    label: 'Payment',
  },
  prescription: {
    icon: MedicationIcon,
    color: colors.accent.main,
    bgColor: colors.accent[50],
    label: 'Prescription',
  },
  note: {
    icon: NoteAltIcon,
    color: colors.neutral[500],
    bgColor: colors.neutral[100],
    label: 'Note',
  },
  image: {
    icon: ImageIcon,
    color: '#ec4899',
    bgColor: '#fdf2f8',
    label: 'Image',
  },
  lab_request: {
    icon: ScienceIcon,
    color: '#4F46E5',
    bgColor: '#EEF2FF',
    label: 'Lab Request',
  },
};

// Status badge configurations
const getStatusConfig = (status) => {
  const configs = {
    scheduled: { icon: ScheduleIcon, color: 'primary', label: 'Scheduled' },
    completed: { icon: CheckCircleIcon, color: 'success', label: 'Completed' },
    cancelled: { icon: CancelIcon, color: 'error', label: 'Cancelled' },
    pending: { icon: ScheduleIcon, color: 'warning', label: 'Pending' },
    paid: { icon: CheckCircleIcon, color: 'success', label: 'Paid' },
    partial: { icon: ScheduleIcon, color: 'warning', label: 'Partial' },
    sent: { icon: CheckCircleIcon, color: 'primary', label: 'Sent' },
    received: { icon: CheckCircleIcon, color: 'success', label: 'Received' },
    delivered: { icon: CheckCircleIcon, color: 'success', label: 'Delivered' },
  };
  return configs[status] || { icon: ScheduleIcon, color: 'default', label: status };
};

// Animation variants
const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.02,
      delayChildren: 0.02,
    },
  },
};

const itemVariants = {
  hidden: { opacity: 0, x: -10 },
  visible: {
    opacity: 1,
    x: 0,
    transition: { duration: 0.15, ease: [0.25, 0.1, 0.25, 1] },
  },
};

// Timeline Event Card Component
function TimelineEventCard({ event, isLast }) {
  const config = eventTypeConfig[event.type] || eventTypeConfig.note;
  const IconComponent = config.icon;
  const statusConfig = event.status ? getStatusConfig(event.status) : null;

  const formatDate = (dateStr) => {
    if (!dateStr) return '';
    try {
      const date = parseISO(dateStr);
      return isValid(date) ? format(date, 'dd/MM/yyyy') : dateStr;
    } catch {
      return dateStr;
    }
  };

  const formatTime = (timeStr) => {
    if (!timeStr) return '';
    try {
      const [hours, minutes] = timeStr.split(':');
      const date = new Date();
      date.setHours(parseInt(hours), parseInt(minutes));
      return format(date, 'h:mm a');
    } catch {
      return timeStr;
    }
  };

  return (
    <motion.div variants={itemVariants}>
      <Box sx={{ display: 'flex', gap: 2, position: 'relative' }}>
        {/* Timeline line */}
        <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: 48 }}>
          {/* Icon container */}
          <Box
            sx={{
              width: 40,
              height: 40,
              borderRadius: '50%',
              bgcolor: config.bgColor,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              border: `2px solid ${config.color}`,
              zIndex: 1,
              flexShrink: 0,
            }}
          >
            <IconComponent sx={{ fontSize: 20, color: config.color }} />
          </Box>
          {/* Vertical line */}
          {!isLast && (
            <Box
              sx={{
                width: 2,
                flex: 1,
                bgcolor: colors.neutral[200],
                minHeight: 20,
              }}
            />
          )}
        </Box>

        {/* Content */}
        <Card
          elevation={0}
          sx={{
            flex: 1,
            mb: 2,
            p: 2,
            border: `1px solid ${colors.neutral[200]}`,
            borderRadius: 3,
            transition: 'all 0.2s ease',
            '&:hover': {
              borderColor: config.color,
              boxShadow: `0 4px 12px ${config.color}15`,
            },
          }}
        >
          <Stack direction="row" justifyContent="space-between" alignItems="flex-start" mb={1}>
            <Box>
              <Stack direction="row" spacing={1} alignItems="center" mb={0.5}>
                <Chip
                  size="small"
                  label={config.label}
                  sx={{
                    bgcolor: config.bgColor,
                    color: config.color,
                    fontWeight: 600,
                    fontSize: 11,
                    height: 22,
                  }}
                />
                {statusConfig && (
                  <Chip
                    size="small"
                    icon={<statusConfig.icon sx={{ fontSize: '14px !important' }} />}
                    label={statusConfig.label}
                    color={statusConfig.color}
                    variant="outlined"
                    sx={{ height: 22, fontSize: 11 }}
                  />
                )}
              </Stack>
              <Typography variant="subtitle2" fontWeight={600} color="text.primary">
                {event.title}
              </Typography>
            </Box>
            <Typography variant="caption" color="text.secondary" sx={{ whiteSpace: 'nowrap' }}>
              {formatDate(event.date)}
              {event.time && ` at ${formatTime(event.time)}`}
            </Typography>
          </Stack>

          {event.description && (
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              {event.description}
            </Typography>
          )}

          {event.amount !== undefined && (
            <Typography variant="body2" fontWeight={600} color={config.color} sx={{ mt: 1 }}>
              {currencySymbol()}
              {parseFloat(event.amount).toFixed(2)}
              {event.paidAmount > 0 && event.paidAmount < event.amount && (
                <Typography
                  component="span"
                  variant="caption"
                  color="text.secondary"
                  sx={{ ml: 1 }}
                >
                  ({currencySymbol()}
                  {parseFloat(event.paidAmount).toFixed(2)} paid)
                </Typography>
              )}
            </Typography>
          )}

          {event.metadata && Object.keys(event.metadata).length > 0 && (
            <Stack direction="row" spacing={1} flexWrap="wrap" sx={{ mt: 1 }}>
              {Object.entries(event.metadata).map(
                ([key, value]) =>
                  value && (
                    <Chip
                      key={key}
                      size="small"
                      label={`${key}: ${value}`}
                      sx={{
                        bgcolor: colors.neutral[100],
                        fontSize: 10,
                        height: 20,
                      }}
                    />
                  )
              )}
            </Stack>
          )}
        </Card>
      </Box>
    </motion.div>
  );
}

// Filter button component
function FilterButton({ label, active, onClick, count }) {
  return (
    <Chip
      label={count !== undefined ? `${label} (${count})` : label}
      onClick={onClick}
      variant={active ? 'filled' : 'outlined'}
      sx={{
        borderRadius: 2,
        fontWeight: 500,
        transition: 'all 0.2s ease',
        ...(active && {
          bgcolor: colors.primary.main,
          color: 'white',
          '&:hover': {
            bgcolor: colors.primary.dark,
          },
        }),
      }}
    />
  );
}

function Timeline({ patientId }) {
  const [events, setEvents] = useState([]);
  const [filteredEvents, setFilteredEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeFilters, setActiveFilters] = useState(['all']);
  const [eventCounts, setEventCounts] = useState({});

  const loadTimelineData = useCallback(async () => {
    setLoading(true);
    try {
      const [
        appointments,
        treatments,
        billing,
        prescriptions,
        notes,
        images,
        labRequests,
        payments,
      ] = await Promise.all([
        getAppointmentsByPatientAsync(patientId),
        getTreatmentPlansAsync(patientId),
        getBillingItemsAsync(patientId),
        getPrescriptionsAsync(patientId),
        getPatientNotesAsync(patientId),
        getPatientImagesAsync(patientId),
        getLabRequestsAsync(patientId),
        getPaymentsByPatientAsync(patientId),
      ]);

      const timelineEvents = [];

      // Process appointments
      (appointments || []).forEach((apt) => {
        timelineEvents.push({
          id: `apt-${apt.id}`,
          type: 'appointment',
          title: apt.type || 'Appointment',
          description: apt.notes,
          date: apt.appointment_date,
          time: apt.appointment_time,
          status: apt.status,
          rawDate: apt.appointment_date,
          metadata: {
            Duration: apt.duration ? `${apt.duration} min` : null,
          },
        });
      });

      // Process treatments
      (treatments || []).forEach((treatment) => {
        timelineEvents.push({
          id: `treatment-${treatment.id}`,
          type: 'treatment',
          title: treatment.procedure_name || 'Treatment',
          description: treatment.notes,
          date: treatment.date_performed || treatment.planned_date || treatment.created_at,
          status: treatment.status,
          rawDate: treatment.date_performed || treatment.planned_date || treatment.created_at,
          amount: treatment.cost,
          metadata: {
            Code: treatment.procedure_code,
            Teeth: treatment.teeth,
          },
        });
      });

      // A charge, dated when the work was done rather than when it was typed in.
      (billing || []).forEach((bill) => {
        timelineEvents.push({
          id: `bill-${bill.id}`,
          type: 'billing',
          title: bill.description || 'Invoice',
          date: bill.service_date || bill.created_at,
          status: bill.status,
          rawDate: bill.service_date || bill.created_at,
          amount: bill.amount,
          paidAmount: bill.paid_amount,
        });
      });

      // Payments are their own events, on the day the money actually arrived.
      // A paid invoice used to be relabelled "Payment" and left sitting on the
      // date the charge was raised — so a March invoice settled in September
      // showed a payment in March — and a part payment produced no event at
      // all. The payments table records what was taken and when; read it.
      (payments || []).forEach((payment) => {
        timelineEvents.push({
          id: `payment-${payment.id}`,
          type: 'payment',
          title: payment.billing_description
            ? `Payment — ${payment.billing_description}`
            : 'Payment',
          date: payment.paid_at,
          rawDate: payment.paid_at,
          amount: payment.amount,
          metadata: {
            Method: payment.method,
            Reference: payment.reference,
          },
        });
      });

      // Process prescriptions
      (prescriptions || []).forEach((rx) => {
        timelineEvents.push({
          id: `rx-${rx.id}`,
          type: 'prescription',
          title: rx.medication || 'Prescription',
          description: rx.instructions,
          date: rx.start_date || rx.created_at,
          rawDate: rx.start_date || rx.created_at,
          metadata: {
            Dosage: rx.dosage,
            Frequency: rx.frequency,
          },
        });
      });

      // Process notes
      (notes || []).forEach((note) => {
        timelineEvents.push({
          id: `note-${note.id}`,
          type: 'note',
          title: note.note_type
            ? `${note.note_type.charAt(0).toUpperCase()}${note.note_type.slice(1)} Note`
            : 'Note',
          description: note.note,
          date: note.created_at,
          rawDate: note.created_at,
        });
      });

      // Process images
      (images || []).forEach((img) => {
        timelineEvents.push({
          id: `img-${img.id}`,
          type: 'image',
          title: img.category || 'Image',
          description: img.file_name,
          date: img.created_at,
          rawDate: img.created_at,
        });
      });

      // Process lab requests
      (labRequests || []).forEach((lab) => {
        timelineEvents.push({
          id: `lab-${lab.id}`,
          type: 'lab_request',
          title: lab.request_type || 'Lab Request',
          description: lab.special_instructions,
          date: lab.created_at,
          status: lab.status,
          rawDate: lab.created_at,
          amount: lab.cost,
          metadata: {
            Lab: lab.lab_name,
            Material: lab.material,
            Shade: lab.shade,
            Teeth: lab.teeth,
          },
        });
      });

      // Sort with the same parse the cards display with. `new Date('2026-09-06')`
      // is UTC midnight while `new Date(created_at)` is a real instant, so
      // mixing them shuffled same-day entries by the timezone offset.
      const sortKey = (value) => {
        if (!value) return 0;
        const parsed = parseISO(value);
        return isValid(parsed) ? parsed.getTime() : 0;
      };
      timelineEvents.sort((a, b) => sortKey(b.rawDate) - sortKey(a.rawDate));

      // Calculate counts by type
      const counts = {};
      timelineEvents.forEach((event) => {
        counts[event.type] = (counts[event.type] || 0) + 1;
      });
      counts.all = timelineEvents.length;

      setEvents(timelineEvents);
      setFilteredEvents(timelineEvents);
      setEventCounts(counts);
    } catch (error) {
      console.error('Failed to load timeline data:', error);
    } finally {
      setLoading(false);
    }
  }, [patientId]);

  useEffect(() => {
    loadTimelineData();
  }, [loadTimelineData]);

  // Apply filters
  useEffect(() => {
    if (activeFilters.includes('all')) {
      setFilteredEvents(events);
    } else {
      setFilteredEvents(events.filter((event) => activeFilters.includes(event.type)));
    }
  }, [activeFilters, events]);

  const handleFilterClick = (filter) => {
    if (filter === 'all') {
      setActiveFilters(['all']);
    } else {
      setActiveFilters((prev) => {
        const newFilters = prev.filter((f) => f !== 'all');
        if (newFilters.includes(filter)) {
          const result = newFilters.filter((f) => f !== filter);
          return result.length === 0 ? ['all'] : result;
        } else {
          return [...newFilters, filter];
        }
      });
    }
  };

  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', py: 8 }}>
        <CircularProgress />
      </Box>
    );
  }

  if (events.length === 0) {
    return (
      <EmptyState
        icon={<TimelineIcon sx={{ fontSize: 48, color: colors.neutral[400] }} />}
        title="No Activity Yet"
        description="This patient's timeline will show appointments, treatments, billing, prescriptions, notes, images, and lab requests as they are added."
      />
    );
  }

  return (
    <Box>
      {/* Filters */}
      <Card
        elevation={0}
        sx={{
          p: 2,
          mb: 3,
          border: `1px solid ${colors.neutral[200]}`,
          borderRadius: 3,
        }}
      >
        <Stack direction="row" alignItems="center" spacing={1} mb={2}>
          <FilterListIcon sx={{ color: colors.neutral[500], fontSize: 20 }} />
          <Typography variant="subtitle2" fontWeight={600}>
            Filter Timeline
          </Typography>
        </Stack>
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
          <FilterButton
            label="All"
            active={activeFilters.includes('all')}
            onClick={() => handleFilterClick('all')}
            count={eventCounts.all}
          />
          {Object.entries(eventTypeConfig).map(
            ([type, config]) =>
              eventCounts[type] > 0 && (
                <FilterButton
                  key={type}
                  label={config.label}
                  active={activeFilters.includes(type)}
                  onClick={() => handleFilterClick(type)}
                  count={eventCounts[type]}
                />
              )
          )}
        </Stack>
      </Card>

      {/* Timeline */}
      <motion.div variants={containerVariants} initial="hidden" animate="visible">
        <AnimatePresence mode="wait">
          {filteredEvents.length === 0 ? (
            <Box sx={{ textAlign: 'center', py: 4 }}>
              <Typography color="text.secondary">No events match the selected filters.</Typography>
            </Box>
          ) : (
            filteredEvents.map((event, index) => (
              <TimelineEventCard
                key={event.id}
                event={event}
                isFirst={index === 0}
                isLast={index === filteredEvents.length - 1}
              />
            ))
          )}
        </AnimatePresence>
      </motion.div>

      {/* Summary footer */}
      <Box
        sx={{
          mt: 3,
          p: 2,
          borderRadius: 2,
          bgcolor: 'background.paper',
          border: '1px solid',
          borderColor: 'divider',
          textAlign: 'center',
        }}
      >
        <Typography variant="body2" color="text.secondary">
          Showing {filteredEvents.length} of {events.length} events
        </Typography>
      </Box>
    </Box>
  );
}

export default Timeline;
