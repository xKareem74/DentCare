import React from 'react';
import { Box, Typography, styled, keyframes } from '@mui/material';
import { colors, gradients } from '../../theme';

// Pulse animation
const pulse = keyframes`
  0%, 100% {
    opacity: 1;
    transform: scale(1);
  }
  50% {
    opacity: 0.7;
    transform: scale(1.2);
  }
`;

// Glow animation
const glow = keyframes`
  0%, 100% {
    box-shadow: 0 0 5px currentColor;
  }
  50% {
    box-shadow: 0 0 15px currentColor, 0 0 25px currentColor;
  }
`;

// Status configuration
const statusConfig = {
  // General statuses
  active: { color: colors.success.main, bg: colors.success[50], label: 'Active' },
  inactive: { color: colors.neutral[400], bg: colors.neutral[100], label: 'Inactive' },
  pending: { color: colors.warning.main, bg: colors.warning[50], label: 'Pending' },
  completed: { color: colors.success.main, bg: colors.success[50], label: 'Completed' },
  cancelled: { color: colors.error.main, bg: colors.error[50], label: 'Cancelled' },

  // Appointment statuses
  scheduled: { color: colors.info.main, bg: colors.info[50], label: 'Scheduled' },
  confirmed: { color: colors.success.main, bg: colors.success[50], label: 'Confirmed' },
  'in-progress': { color: colors.primary.main, bg: colors.primary[50], label: 'In Progress' },
  'no-show': { color: colors.error.main, bg: colors.error[50], label: 'No Show' },

  // Payment statuses
  paid: { color: colors.success.main, bg: colors.success[50], label: 'Paid' },
  unpaid: { color: colors.error.main, bg: colors.error[50], label: 'Unpaid' },
  partial: { color: colors.warning.main, bg: colors.warning[50], label: 'Partial' },
  overdue: { color: colors.error.main, bg: colors.error[50], label: 'Overdue' },

  // Lab request statuses
  sent: { color: colors.info.main, bg: colors.info[50], label: 'Sent' },
  received: { color: colors.success.main, bg: colors.success[50], label: 'Received' },
  processing: { color: colors.primary.main, bg: colors.primary[50], label: 'Processing' },

  // Treatment statuses
  needs: { color: colors.error.main, bg: colors.error[50], label: 'Needs Treatment' },
  progress: { color: colors.warning.main, bg: colors.warning[50], label: 'In Progress' },
  done: { color: colors.success.main, bg: colors.success[50], label: 'Completed' },

  // Inventory statuses
  'in-stock': { color: colors.success.main, bg: colors.success[50], label: 'In Stock' },
  'low-stock': { color: colors.warning.main, bg: colors.warning[50], label: 'Low Stock' },
  'out-of-stock': { color: colors.error.main, bg: colors.error[50], label: 'Out of Stock' },

  // Online/Offline
  online: { color: colors.success.main, bg: colors.success[50], label: 'Online' },
  offline: { color: colors.neutral[400], bg: colors.neutral[100], label: 'Offline' },
  busy: { color: colors.error.main, bg: colors.error[50], label: 'Busy' },
  away: { color: colors.warning.main, bg: colors.warning[50], label: 'Away' },
};

const StatusDot = styled(Box, {
  shouldForwardProp: (prop) => !['statusColor', 'animate', 'size'].includes(prop),
})(({ statusColor, animate, size }) => ({
  width: size === 'small' ? 6 : size === 'large' ? 12 : 8,
  height: size === 'small' ? 6 : size === 'large' ? 12 : 8,
  borderRadius: '50%',
  backgroundColor: statusColor,
  flexShrink: 0,
  ...(animate && {
    animation: `${pulse} 2s ease-in-out infinite`,
    color: statusColor, // For glow animation
  }),
}));

const BadgeContainer = styled(Box, {
  shouldForwardProp: (prop) => !['bgColor', 'size', 'variant'].includes(prop),
})(({ bgColor, size, variant }) => ({
  display: 'inline-flex',
  alignItems: 'center',
  gap: size === 'small' ? 4 : 6,
  padding: variant === 'dot'
    ? 0
    : size === 'small'
      ? '2px 8px'
      : size === 'large'
        ? '6px 14px'
        : '4px 10px',
  borderRadius: variant === 'dot' ? 0 : 9999,
  backgroundColor: variant === 'dot' ? 'transparent' : bgColor,
  transition: 'all 0.2s ease',
}));

function StatusBadge({
  status,
  label: customLabel,
  pulse: animatePulse = false,
  variant = 'badge', // 'badge', 'dot', 'outline'
  size = 'medium', // 'small', 'medium', 'large'
  showLabel = true,
  showDot = true,
  sx = {},
}) {
  // Get config for status, fallback to custom styling
  const config = statusConfig[status?.toLowerCase()] || {
    color: colors.neutral[500],
    bg: colors.neutral[100],
    label: status || 'Unknown',
  };

  const displayLabel = customLabel || config.label;

  // Outline variant styling
  const outlineStyle = variant === 'outline' ? {
    backgroundColor: 'transparent',
    border: `1.5px solid ${config.color}`,
    '& .MuiTypography-root': {
      color: config.color,
    },
  } : {};

  return (
    <BadgeContainer
      bgColor={config.bg}
      size={size}
      variant={variant}
      sx={{ ...outlineStyle, ...sx }}
    >
      {showDot && (
        <StatusDot
          statusColor={config.color}
          animate={animatePulse}
          size={size}
        />
      )}
      {showLabel && variant !== 'dot' && (
        <Typography
          sx={{
            fontSize: size === 'small' ? 11 : size === 'large' ? 14 : 12,
            fontWeight: 600,
            color: config.color,
            lineHeight: 1,
            whiteSpace: 'nowrap',
          }}
        >
          {displayLabel}
        </Typography>
      )}
    </BadgeContainer>
  );
}

// Additional component for just the dot with optional tooltip
export function StatusDotIndicator({
  status,
  pulse: animatePulse = false,
  size = 'medium',
  sx = {},
}) {
  const config = statusConfig[status?.toLowerCase()] || {
    color: colors.neutral[500],
  };

  return (
    <StatusDot
      statusColor={config.color}
      animate={animatePulse}
      size={size}
      sx={sx}
    />
  );
}

export default StatusBadge;
