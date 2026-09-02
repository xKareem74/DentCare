import React from 'react';
import { Button, CircularProgress, styled } from '@mui/material';
import { motion } from 'framer-motion';
import { gradients, shadows, colors } from '../../theme';

const StyledButton = styled(Button)(({ theme, variant: btnVariant, color: btnColor, size }) => {
  const isSmall = size === 'small';
  const isLarge = size === 'large';

  const baseStyles = {
    fontWeight: 600,
    borderRadius: isSmall ? 8 : 10,
    padding: isSmall ? '6px 14px' : isLarge ? '12px 28px' : '10px 22px',
    fontSize: isSmall ? 13 : isLarge ? 16 : 14,
    textTransform: 'none',
    transition: 'all 0.2s ease',
    position: 'relative',
    overflow: 'hidden',
  };

  // Gradient variant styles
  const gradientStyles = {
    primary: {
      background: gradients.primary,
      color: '#ffffff',
      boxShadow: shadows.primary,
      '&:hover': {
        background: gradients.primaryHover,
        boxShadow: shadows.primaryHover,
        transform: 'translateY(-2px)',
      },
      '&:active': {
        transform: 'translateY(0)',
      },
      '&.Mui-disabled': {
        background: colors.neutral[300],
        color: colors.neutral[500],
        boxShadow: 'none',
      },
    },
    secondary: {
      background: gradients.secondary,
      color: '#ffffff',
      boxShadow: shadows.secondary,
      '&:hover': {
        background: gradients.secondaryHover,
        boxShadow: '0 6px 20px rgba(6, 182, 212, 0.5)',
        transform: 'translateY(-2px)',
      },
      '&:active': {
        transform: 'translateY(0)',
      },
    },
    success: {
      background: gradients.success,
      color: '#ffffff',
      boxShadow: '0 4px 15px rgba(16, 185, 129, 0.4)',
      '&:hover': {
        boxShadow: '0 6px 20px rgba(16, 185, 129, 0.5)',
        transform: 'translateY(-2px)',
      },
    },
    warning: {
      background: gradients.warning,
      color: '#ffffff',
      boxShadow: '0 4px 15px rgba(245, 158, 11, 0.4)',
      '&:hover': {
        boxShadow: '0 6px 20px rgba(245, 158, 11, 0.5)',
        transform: 'translateY(-2px)',
      },
    },
    error: {
      background: gradients.error,
      color: '#ffffff',
      boxShadow: '0 4px 15px rgba(239, 68, 68, 0.4)',
      '&:hover': {
        boxShadow: '0 6px 20px rgba(239, 68, 68, 0.5)',
        transform: 'translateY(-2px)',
      },
    },
    accent: {
      background: gradients.accent,
      color: '#ffffff',
      boxShadow: '0 4px 15px rgba(168, 85, 247, 0.4)',
      '&:hover': {
        boxShadow: '0 6px 20px rgba(168, 85, 247, 0.5)',
        transform: 'translateY(-2px)',
      },
    },
  };

  // Soft variant styles (light background, colored text)
  const softStyles = {
    primary: {
      backgroundColor: colors.primary[50],
      color: colors.primary.main,
      '&:hover': {
        backgroundColor: colors.primary[100],
      },
    },
    secondary: {
      backgroundColor: colors.secondary[50],
      color: colors.secondary.main,
      '&:hover': {
        backgroundColor: colors.secondary[100],
      },
    },
    success: {
      backgroundColor: colors.success[50],
      color: colors.success.dark,
      '&:hover': {
        backgroundColor: colors.success[100],
      },
    },
    warning: {
      backgroundColor: colors.warning[50],
      color: colors.warning.dark,
      '&:hover': {
        backgroundColor: colors.warning[100],
      },
    },
    error: {
      backgroundColor: colors.error[50],
      color: colors.error.dark,
      '&:hover': {
        backgroundColor: colors.error[100],
      },
    },
  };

  // Glass variant styles
  const glassStyles = {
    background: 'rgba(255, 255, 255, 0.15)',
    backdropFilter: 'blur(12px)',
    WebkitBackdropFilter: 'blur(12px)',
    border: '1px solid rgba(255, 255, 255, 0.2)',
    color: '#ffffff',
    '&:hover': {
      background: 'rgba(255, 255, 255, 0.25)',
      border: '1px solid rgba(255, 255, 255, 0.3)',
    },
  };

  if (btnVariant === 'gradient') {
    return {
      ...baseStyles,
      ...(gradientStyles[btnColor] || gradientStyles.primary),
    };
  }

  if (btnVariant === 'soft') {
    return {
      ...baseStyles,
      ...(softStyles[btnColor] || softStyles.primary),
    };
  }

  if (btnVariant === 'glass') {
    return {
      ...baseStyles,
      ...glassStyles,
    };
  }

  return baseStyles;
});

const MotionButton = motion(StyledButton);

function GradientButton({
  children,
  variant = 'gradient',
  color = 'primary',
  size = 'medium',
  loading = false,
  startIcon,
  endIcon,
  fullWidth = false,
  disabled = false,
  onClick,
  ...props
}) {
  return (
    <MotionButton
      variant={variant}
      color={color}
      size={size}
      fullWidth={fullWidth}
      disabled={disabled || loading}
      onClick={onClick}
      startIcon={loading ? null : startIcon}
      endIcon={loading ? null : endIcon}
      whileTap={{ scale: disabled ? 1 : 0.98 }}
      {...props}
    >
      {loading ? (
        <CircularProgress
          size={size === 'small' ? 16 : size === 'large' ? 24 : 20}
          sx={{ color: 'inherit' }}
        />
      ) : (
        children
      )}
    </MotionButton>
  );
}

export default GradientButton;
