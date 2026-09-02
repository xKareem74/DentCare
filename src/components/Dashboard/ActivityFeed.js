import React from 'react';
import {
  Avatar,
  Box,
  Card,
  CardContent,
  Divider,
  Stack,
  Typography,
  useTheme,
} from '@mui/material';
import PersonAddIcon from '@mui/icons-material/PersonAdd';
import EventIcon from '@mui/icons-material/Event';
import PaymentIcon from '@mui/icons-material/Payment';
import MedicalServicesIcon from '@mui/icons-material/MedicalServices';
import NoteAddIcon from '@mui/icons-material/NoteAdd';
import ImageIcon from '@mui/icons-material/Image';
import ScienceIcon from '@mui/icons-material/Science';
import { motion, AnimatePresence } from 'framer-motion';
import { formatDistanceToNow, parseISO, isValid } from 'date-fns';
import { colors, gradients } from '../../theme';

// Activity type configurations
const activityConfig = {
  patient_added: {
    icon: PersonAddIcon,
    color: colors.primary.main,
    bg: colors.primary[50],
    label: 'New patient',
  },
  appointment_scheduled: {
    icon: EventIcon,
    color: colors.accent.main,
    bg: colors.accent[50],
    label: 'Appointment scheduled',
  },
  appointment_completed: {
    icon: EventIcon,
    color: colors.success.main,
    bg: colors.success[50],
    label: 'Appointment completed',
  },
  payment_received: {
    icon: PaymentIcon,
    color: colors.success.main,
    bg: colors.success[50],
    label: 'Payment received',
  },
  treatment_added: {
    icon: MedicalServicesIcon,
    color: colors.secondary.main,
    bg: colors.secondary[50],
    label: 'Treatment added',
  },
  note_added: {
    icon: NoteAddIcon,
    color: colors.info.main,
    bg: colors.info[50],
    label: 'Note added',
  },
  image_uploaded: {
    icon: ImageIcon,
    color: colors.warning.main,
    bg: colors.warning[50],
    label: 'Image uploaded',
  },
  lab_request: {
    icon: ScienceIcon,
    color: colors.accent.main,
    bg: colors.accent[50],
    label: 'Lab request',
  },
};

function ActivityItem({ activity, index }) {
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';

  const config = activityConfig[activity.type] || {
    icon: NoteAddIcon,
    color: colors.neutral[500],
    bg: colors.neutral[100],
    label: 'Activity',
  };

  const Icon = config.icon;

  // Format time
  const getTimeAgo = () => {
    if (!activity.timestamp) return '';
    try {
      const date = typeof activity.timestamp === 'string'
        ? parseISO(activity.timestamp)
        : activity.timestamp;
      if (!isValid(date)) return '';
      return formatDistanceToNow(date, { addSuffix: true });
    } catch {
      return '';
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, x: -20 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ delay: index * 0.05, duration: 0.3 }}
    >
      <Box
        sx={{
          display: 'flex',
          gap: 2,
          py: 1.5,
          px: 1,
          borderRadius: 2,
          transition: 'background-color 0.2s ease',
          '&:hover': {
            bgcolor: isDark ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.02)',
          },
        }}
      >
        {/* Timeline dot and line */}
        <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 0.5 }}>
          <Box
            sx={{
              width: 36,
              height: 36,
              borderRadius: 2,
              bgcolor: config.bg,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Icon sx={{ color: config.color, fontSize: 18 }} />
          </Box>
        </Box>

        {/* Content */}
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1}>
            <Box sx={{ minWidth: 0 }}>
              <Typography
                variant="body2"
                sx={{
                  fontWeight: 600,
                  color: 'text.primary',
                  lineHeight: 1.4,
                }}
              >
                {activity.title}
              </Typography>
              {activity.description && (
                <Typography
                  variant="caption"
                  color="text.secondary"
                  sx={{
                    display: 'block',
                    mt: 0.25,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {activity.description}
                </Typography>
              )}
            </Box>
            <Typography
              variant="caption"
              sx={{
                color: 'text.secondary',
                whiteSpace: 'nowrap',
                flexShrink: 0,
                fontSize: 11,
              }}
            >
              {getTimeAgo()}
            </Typography>
          </Stack>

          {/* Actor */}
          {activity.actor && (
            <Stack direction="row" alignItems="center" spacing={0.75} sx={{ mt: 1 }}>
              <Avatar
                sx={{
                  width: 20,
                  height: 20,
                  fontSize: 10,
                  fontWeight: 600,
                  background: gradients.primary,
                }}
              >
                {activity.actor.charAt(0).toUpperCase()}
              </Avatar>
              <Typography variant="caption" color="text.secondary">
                {activity.actor}
              </Typography>
            </Stack>
          )}
        </Box>
      </Box>
    </motion.div>
  );
}

function ActivityFeed({ activities = [], title = 'Recent Activity', maxItems = 5, showViewAll, onViewAll }) {
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';

  const displayActivities = activities.slice(0, maxItems);

  return (
    <Card sx={{ height: '100%', borderRadius: 3 }}>
      <CardContent sx={{ p: 0, '&:last-child': { pb: 0 } }}>
        {/* Header */}
        <Stack
          direction="row"
          justifyContent="space-between"
          alignItems="center"
          sx={{ p: 2.5, pb: 0 }}
        >
          <Stack direction="row" spacing={1.5} alignItems="center">
            <Box
              sx={{
                width: 36,
                height: 36,
                borderRadius: 2,
                background: gradients.accent,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <NoteAddIcon sx={{ color: 'white', fontSize: 18 }} />
            </Box>
            <Box>
              <Typography variant="subtitle1" fontWeight={600}>
                {title}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                Latest updates
              </Typography>
            </Box>
          </Stack>
          {showViewAll && onViewAll && (
            <Typography
              variant="body2"
              onClick={onViewAll}
              sx={{
                color: colors.primary.main,
                fontWeight: 600,
                cursor: 'pointer',
                '&:hover': { textDecoration: 'underline' },
              }}
            >
              View all
            </Typography>
          )}
        </Stack>

        <Divider sx={{ mt: 2 }} />

        {/* Activity List */}
        {displayActivities.length === 0 ? (
          <Box sx={{ p: 4, textAlign: 'center' }}>
            <Typography color="text.secondary">No recent activity</Typography>
          </Box>
        ) : (
          <Box sx={{ p: 1.5 }}>
            <AnimatePresence>
              {displayActivities.map((activity, index) => (
                <ActivityItem
                  key={activity.id || index}
                  activity={activity}
                  index={index}
                />
              ))}
            </AnimatePresence>
          </Box>
        )}
      </CardContent>
    </Card>
  );
}

export default ActivityFeed;
