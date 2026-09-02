import React from 'react';
import { Box, useTheme } from '@mui/material';
import { motion } from 'framer-motion';
import { colors, shadows, gradients } from '../../theme';

const MotionBox = motion(Box);

function GlassCard({
  children,
  variant = 'default', // 'default', 'elevated', 'glass', 'gradient', 'outlined'
  gradient: gradientProp, // Custom gradient for gradient variant
  color = 'primary', // For gradient variant: 'primary', 'secondary', 'success', etc.
  hover = true,
  padding = 3,
  borderRadius = 4,
  onClick,
  sx = {},
  ...props
}) {
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';

  // Gradient mapping for gradient variant
  const gradientMap = {
    primary: gradients.cardPrimary,
    secondary: gradients.cardSecondary,
    accent: gradients.cardAccent,
    success: gradients.cardSuccess,
    warning: gradients.cardWarning,
    error: gradients.cardError,
    info: gradients.cardInfo,
  };

  // Base styles
  const baseStyles = {
    borderRadius: borderRadius * 4, // Convert to px (4 = 16px)
    padding: padding * 8, // Convert to px
    transition: 'all 0.2s ease',
    position: 'relative',
    overflow: 'hidden',
  };

  // Variant styles
  const variantStyles = {
    default: {
      backgroundColor: isDark ? colors.neutral[800] : '#ffffff',
      border: `1px solid ${isDark ? colors.neutral[700] : colors.neutral[100]}`,
      boxShadow: shadows.card,
      ...(hover && {
        '&:hover': {
          transform: 'translateY(-2px)',
          boxShadow: shadows.cardHover,
        },
      }),
    },
    elevated: {
      backgroundColor: isDark ? colors.neutral[800] : '#ffffff',
      border: `1px solid ${isDark ? colors.neutral[700] : colors.neutral[100]}`,
      boxShadow: shadows.elevated,
      ...(hover && {
        '&:hover': {
          transform: 'translateY(-4px)',
          boxShadow: shadows.lg,
        },
      }),
    },
    glass: {
      background: isDark
        ? 'rgba(30, 41, 59, 0.7)'
        : 'rgba(255, 255, 255, 0.7)',
      backdropFilter: 'blur(12px)',
      WebkitBackdropFilter: 'blur(12px)',
      border: `1px solid ${isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(255, 255, 255, 0.5)'}`,
      boxShadow: isDark
        ? '0 8px 32px rgba(0, 0, 0, 0.3)'
        : '0 8px 32px rgba(0, 0, 0, 0.1)',
      ...(hover && {
        '&:hover': {
          transform: 'translateY(-2px)',
          background: isDark
            ? 'rgba(30, 41, 59, 0.8)'
            : 'rgba(255, 255, 255, 0.85)',
        },
      }),
    },
    gradient: {
      background: gradientProp || gradientMap[color] || gradientMap.primary,
      color: '#ffffff',
      border: 'none',
      boxShadow: `0 4px 20px ${
        color === 'primary'
          ? 'rgba(99, 102, 241, 0.3)'
          : color === 'secondary'
          ? 'rgba(6, 182, 212, 0.3)'
          : color === 'success'
          ? 'rgba(16, 185, 129, 0.3)'
          : color === 'warning'
          ? 'rgba(245, 158, 11, 0.3)'
          : color === 'error'
          ? 'rgba(239, 68, 68, 0.3)'
          : 'rgba(99, 102, 241, 0.3)'
      }`,
      ...(hover && {
        '&:hover': {
          transform: 'translateY(-2px)',
          boxShadow: `0 8px 30px ${
            color === 'primary'
              ? 'rgba(99, 102, 241, 0.4)'
              : color === 'secondary'
              ? 'rgba(6, 182, 212, 0.4)'
              : color === 'success'
              ? 'rgba(16, 185, 129, 0.4)'
              : color === 'warning'
              ? 'rgba(245, 158, 11, 0.4)'
              : color === 'error'
              ? 'rgba(239, 68, 68, 0.4)'
              : 'rgba(99, 102, 241, 0.4)'
          }`,
        },
      }),
    },
    outlined: {
      backgroundColor: 'transparent',
      border: `2px solid ${isDark ? colors.neutral[600] : colors.neutral[200]}`,
      boxShadow: 'none',
      ...(hover && {
        '&:hover': {
          borderColor: colors.primary.main,
          backgroundColor: isDark ? 'rgba(99, 102, 241, 0.08)' : 'rgba(99, 102, 241, 0.04)',
        },
      }),
    },
  };

  return (
    <MotionBox
      onClick={onClick}
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      sx={{
        ...baseStyles,
        ...variantStyles[variant],
        cursor: onClick ? 'pointer' : 'default',
        ...sx,
      }}
      {...props}
    >
      {children}
    </MotionBox>
  );
}

export default GlassCard;
