import React from 'react';
import { Box, Button, Stack, Typography } from '@mui/material';
import { motion } from 'framer-motion';

// SVG Illustrations with updated colors
const illustrations = {
  patients: (
    <svg width="140" height="140" viewBox="0 0 140 140" fill="none">
      <circle cx="70" cy="70" r="60" fill="url(#grad1)" fillOpacity="0.08" />
      <circle cx="70" cy="50" r="20" fill="url(#grad1)" fillOpacity="0.15" />
      <path
        d="M35 105C35 80 50 65 70 65C90 65 105 80 105 105"
        stroke="url(#grad1)"
        strokeWidth="3"
        strokeLinecap="round"
        fill="none"
        strokeOpacity="0.4"
      />
      <circle cx="100" cy="90" r="18" fill="#059669" fillOpacity="0.15" />
      <path d="M94 90H106M100 84V96" stroke="#059669" strokeWidth="2.5" strokeLinecap="round" />
      <defs>
        <linearGradient id="grad1" x1="0" y1="0" x2="140" y2="140">
          <stop stopColor="#4338CA" />
          <stop offset="1" stopColor="#14b8a6" />
        </linearGradient>
      </defs>
    </svg>
  ),
  appointments: (
    <svg width="140" height="140" viewBox="0 0 140 140" fill="none">
      <rect x="25" y="30" width="90" height="85" rx="10" fill="url(#grad2)" fillOpacity="0.08" />
      <rect x="25" y="30" width="90" height="22" rx="10" fill="url(#grad2)" fillOpacity="0.12" />
      <circle cx="42" cy="18" r="6" fill="url(#grad2)" fillOpacity="0.2" />
      <circle cx="98" cy="18" r="6" fill="url(#grad2)" fillOpacity="0.2" />
      <rect x="40" y="62" width="18" height="18" rx="4" fill="url(#grad2)" fillOpacity="0.12" />
      <rect x="62" y="62" width="18" height="18" rx="4" fill="url(#grad2)" fillOpacity="0.12" />
      <rect x="84" y="62" width="18" height="18" rx="4" fill="url(#grad2)" fillOpacity="0.12" />
      <rect x="40" y="84" width="18" height="18" rx="4" fill="url(#grad2)" fillOpacity="0.12" />
      <rect x="62" y="84" width="18" height="18" rx="4" fill="#4338CA" fillOpacity="0.25" />
      <defs>
        <linearGradient id="grad2" x1="0" y1="0" x2="140" y2="140">
          <stop stopColor="#4338CA" />
          <stop offset="1" stopColor="#4338CA" />
        </linearGradient>
      </defs>
    </svg>
  ),
  billing: (
    <svg width="140" height="140" viewBox="0 0 140 140" fill="none">
      <rect x="30" y="22" width="80" height="100" rx="8" fill="url(#grad3)" fillOpacity="0.08" />
      <rect x="42" y="40" width="56" height="5" rx="2.5" fill="url(#grad3)" fillOpacity="0.15" />
      <rect x="42" y="52" width="40" height="5" rx="2.5" fill="url(#grad3)" fillOpacity="0.1" />
      <rect x="42" y="68" width="56" height="5" rx="2.5" fill="url(#grad3)" fillOpacity="0.15" />
      <rect x="42" y="80" width="45" height="5" rx="2.5" fill="url(#grad3)" fillOpacity="0.1" />
      <circle cx="70" cy="105" r="15" fill="#059669" fillOpacity="0.2" />
      <text x="63" y="112" fill="#059669" fontSize="16" fontWeight="bold">
        $
      </text>
      <defs>
        <linearGradient id="grad3" x1="0" y1="0" x2="140" y2="140">
          <stop stopColor="#059669" />
          <stop offset="1" stopColor="#14b8a6" />
        </linearGradient>
      </defs>
    </svg>
  ),
  prescriptions: (
    <svg width="140" height="140" viewBox="0 0 140 140" fill="none">
      <rect x="35" y="28" width="70" height="88" rx="10" fill="url(#grad4)" fillOpacity="0.08" />
      <rect x="48" y="42" width="44" height="8" rx="3" fill="url(#grad4)" fillOpacity="0.15" />
      <rect x="48" y="58" width="32" height="5" rx="2" fill="url(#grad4)" fillOpacity="0.1" />
      <rect x="48" y="70" width="38" height="5" rx="2" fill="url(#grad4)" fillOpacity="0.1" />
      <rect x="48" y="82" width="28" height="5" rx="2" fill="url(#grad4)" fillOpacity="0.1" />
      <circle cx="100" cy="95" r="20" fill="#B45309" fillOpacity="0.15" />
      <path d="M94 95H106M100 89V101" stroke="#B45309" strokeWidth="2.5" strokeLinecap="round" />
      <defs>
        <linearGradient id="grad4" x1="0" y1="0" x2="140" y2="140">
          <stop stopColor="#B45309" />
          <stop offset="1" stopColor="#B45309" />
        </linearGradient>
      </defs>
    </svg>
  ),
  treatments: (
    <svg width="140" height="140" viewBox="0 0 140 140" fill="none">
      <circle cx="70" cy="58" r="35" fill="url(#grad5)" fillOpacity="0.08" />
      <path d="M58 48 L70 36 L82 48 L82 68 L70 80 L58 68 Z" fill="url(#grad5)" fillOpacity="0.15" />
      <circle cx="70" cy="58" r="12" fill="white" />
      <path
        d="M50 100 H90"
        stroke="url(#grad5)"
        strokeWidth="4"
        strokeLinecap="round"
        strokeOpacity="0.3"
      />
      <path
        d="M44 112 H96"
        stroke="url(#grad5)"
        strokeWidth="4"
        strokeLinecap="round"
        strokeOpacity="0.15"
      />
      <defs>
        <linearGradient id="grad5" x1="0" y1="0" x2="140" y2="140">
          <stop stopColor="#4338CA" />
          <stop offset="1" stopColor="#4338CA" />
        </linearGradient>
      </defs>
    </svg>
  ),
  images: (
    <svg width="140" height="140" viewBox="0 0 140 140" fill="none">
      <rect x="22" y="35" width="96" height="70" rx="10" fill="url(#grad6)" fillOpacity="0.08" />
      <circle cx="52" cy="58" r="12" fill="url(#grad6)" fillOpacity="0.15" />
      <path
        d="M32 95 L58 68 L82 88 L108 62 L108 95 L32 95 Z"
        fill="url(#grad6)"
        fillOpacity="0.12"
      />
      <circle cx="108" cy="48" r="18" fill="#4338CA" fillOpacity="0.15" />
      <path d="M102 48H114M108 42V54" stroke="#4338CA" strokeWidth="2.5" strokeLinecap="round" />
      <defs>
        <linearGradient id="grad6" x1="0" y1="0" x2="140" y2="140">
          <stop stopColor="#4338CA" />
          <stop offset="1" stopColor="#4338CA" />
        </linearGradient>
      </defs>
    </svg>
  ),
  default: (
    <svg width="140" height="140" viewBox="0 0 140 140" fill="none">
      <circle cx="70" cy="70" r="48" fill="url(#grad7)" fillOpacity="0.08" />
      <path
        d="M70 40 L70 75 L88 93"
        stroke="url(#grad7)"
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
        strokeOpacity="0.3"
      />
      <circle
        cx="70"
        cy="70"
        r="30"
        stroke="url(#grad7)"
        strokeWidth="3"
        fill="none"
        strokeOpacity="0.15"
      />
      <defs>
        <linearGradient id="grad7" x1="0" y1="0" x2="140" y2="140">
          <stop stopColor="#4338CA" />
          <stop offset="1" stopColor="#14b8a6" />
        </linearGradient>
      </defs>
    </svg>
  ),
};

const defaultMessages = {
  patients: {
    title: 'No patients yet',
    subtitle: 'Add your first patient to get started with their dental care journey',
  },
  appointments: {
    title: 'No appointments scheduled',
    subtitle: 'Schedule an appointment to see it here',
  },
  billing: {
    title: 'No billing items',
    subtitle: 'Billing records will appear here once services are recorded',
  },
  prescriptions: {
    title: 'No prescriptions',
    subtitle: 'Prescriptions will be listed here when added',
  },
  treatments: {
    title: 'No treatment plans',
    subtitle: 'Create a treatment plan to track dental procedures',
  },
  images: { title: 'No images uploaded', subtitle: 'Upload X-rays or photos to view them here' },
  default: { title: 'Nothing here yet', subtitle: 'Items will appear here once added' },
};

function EmptyState({
  type = 'default',
  title,
  subtitle,
  description, // alias for subtitle
  actionLabel,
  onAction,
  icon,
  action, // Custom action element (takes precedence over actionLabel/onAction)
}) {
  const illustration = illustrations[type] || illustrations.default;
  const messages = defaultMessages[type] || defaultMessages.default;
  const displaySubtitle = subtitle || description || messages.subtitle;

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18, ease: 'easeOut' }}
    >
      <Stack
        alignItems="center"
        justifyContent="center"
        spacing={2.5}
        sx={{
          py: 8,
          px: 4,
          textAlign: 'center',
        }}
      >
        <motion.div
          initial={{ scale: 0.8, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.2, type: 'tween', ease: 'easeOut' }}
        >
          <Box sx={{ mb: 1 }}>{icon || illustration}</Box>
        </motion.div>

        <Typography
          variant="h6"
          fontWeight={700}
          color="text.primary"
          sx={{ letterSpacing: '-0.01em' }}
        >
          {title || messages.title}
        </Typography>

        <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 300, lineHeight: 1.6 }}>
          {displaySubtitle}
        </Typography>

        {/* Custom action element */}
        {action && (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.08 }}
          >
            {action}
          </motion.div>
        )}

        {/* Legacy actionLabel/onAction support */}
        {!action && actionLabel && onAction && (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.08 }}
          >
            <Button variant="contained" onClick={onAction} sx={{ mt: 1, px: 3 }}>
              {actionLabel}
            </Button>
          </motion.div>
        )}
      </Stack>
    </motion.div>
  );
}

export default EmptyState;
