import { useReducedMotion } from 'framer-motion';
import React, { useEffect, useState } from 'react';
import { clickable } from '../../utils/clickable';
import { Box, Card, CardContent, Typography, Stack } from '@mui/material';
import { motion } from 'framer-motion';
import { colors } from '../../theme';
import TrendingUpIcon from '@mui/icons-material/TrendingUp';
import TrendingDownIcon from '@mui/icons-material/TrendingDown';

// Mini sparkline component
function Sparkline({ data = [], color = colors.primary.main, height = 30 }) {
  if (!data || data.length < 2) return null;

  const max = Math.max(...data);
  const min = Math.min(...data);
  const range = max - min || 1;

  const points = data
    .map((value, index) => {
      const x = (index / (data.length - 1)) * 100;
      const y = height - ((value - min) / range) * height;
      return `${x},${y}`;
    })
    .join(' ');

  // Create area path
  const areaPoints = `0,${height} ${points} 100,${height}`;

  return (
    <svg width="100%" height={height} viewBox={`0 0 100 ${height}`} preserveAspectRatio="none">
      {/* Gradient fill */}
      <defs>
        <linearGradient
          id={`sparkline-gradient-${color.replace('#', '')}`}
          x1="0%"
          y1="0%"
          x2="0%"
          y2="100%"
        >
          <stop offset="0%" stopColor={color} stopOpacity="0.3" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      {/* Area */}
      <polygon points={areaPoints} fill={`url(#sparkline-gradient-${color.replace('#', '')})`} />
      {/* Line */}
      <polyline
        points={points}
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

// Per-tone colours for the card and its figure.
const gradientConfig = {
  primary: {
    color: colors.primary.main,
    lightBg: colors.primary[50],
  },
  secondary: {
    color: colors.secondary.main,
    lightBg: colors.secondary[50],
  },
  success: {
    color: colors.success.main,
    lightBg: colors.success[50],
  },
  warning: {
    color: colors.warning.main,
    lightBg: colors.warning[50],
  },
  error: {
    color: colors.error.main,
    lightBg: colors.error[50],
  },
  info: {
    color: colors.info.main,
    lightBg: colors.info[50],
  },
  accent: {
    color: colors.accent.main,
    lightBg: colors.accent[50],
  },
};

function StatCard({
  title,
  value,
  icon,
  color = 'primary',
  subtitle,
  gradient = false,
  change,
  changeLabel,
  sparklineData,
  onClick,
}) {
  const reduceMotion = useReducedMotion();
  const [displayValue, setDisplayValue] = useState(0);
  const numericValue = typeof value === 'number' ? value : parseInt(value) || 0;
  const isNumeric = typeof value === 'number' || !isNaN(parseInt(value));

  // Animated count-up effect
  useEffect(() => {
    if (!isNumeric) return;

    // Counting up costs twenty renders per card, and the dashboard has several.
    // On a slow device that is the first thing it does on every visit, and it
    // shows. Where motion is turned down, put the number straight up.
    if (reduceMotion) {
      setDisplayValue(numericValue);
      return;
    }

    const duration = 800;
    const steps = 20;
    const increment = numericValue / steps;
    let current = 0;

    const timer = setInterval(() => {
      current += increment;
      if (current >= numericValue) {
        setDisplayValue(numericValue);
        clearInterval(timer);
      } else {
        setDisplayValue(Math.floor(current));
      }
    }, duration / steps);

    return () => clearInterval(timer);
  }, [numericValue, isNumeric, reduceMotion]);

  const config = gradientConfig[color] || gradientConfig.primary;

  // Gradient variant - for colorful stat cards
  if (gradient) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        style={{ height: '100%' }}
      >
        <Card
          {...(onClick ? clickable(onClick, title) : {})}
          sx={{
            height: '100%',
            // Flat rather than a gradient: these are the four largest blocks
            // of colour on the screen someone opens every morning.
            backgroundColor: config.color,
            color: 'white',
            position: 'relative',
            overflow: 'hidden',
            cursor: onClick ? 'pointer' : 'default',
            border: 'none',
            transition: 'all 0.3s ease',
            '&:hover': {
              transform: 'translateY(-4px)',
              boxShadow: `0 20px 40px -10px ${config.color}50`,
            },
          }}
        >
          {/* Decorative elements */}
          <Box
            sx={{
              position: 'absolute',
              top: -30,
              right: -30,
              width: 120,
              height: 120,
              borderRadius: '50%',
              backgroundColor: 'rgba(255, 255, 255, 0.1)',
            }}
          />
          <Box
            sx={{
              position: 'absolute',
              bottom: -40,
              right: 40,
              width: 80,
              height: 80,
              borderRadius: '50%',
              backgroundColor: 'rgba(255, 255, 255, 0.08)',
            }}
          />

          <CardContent
            sx={{ position: 'relative', zIndex: 1, p: 2.5, '&:last-child': { pb: 2.5 } }}
          >
            <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
              <Box sx={{ flex: 1 }}>
                <Typography
                  variant="body2"
                  sx={{ opacity: 0.9, mb: 0.5, fontWeight: 500, fontSize: 13 }}
                >
                  {title}
                </Typography>
                <Typography variant="h3" sx={{ fontWeight: 700, mb: 0.5, lineHeight: 1.2 }}>
                  {isNumeric ? displayValue.toLocaleString() : value}
                </Typography>

                {/* Change indicator */}
                {change !== undefined && (
                  <Stack direction="row" spacing={0.5} alignItems="center" sx={{ mt: 1 }}>
                    {change >= 0 ? (
                      <TrendingUpIcon sx={{ fontSize: 16, opacity: 0.9 }} />
                    ) : (
                      <TrendingDownIcon sx={{ fontSize: 16, opacity: 0.9 }} />
                    )}
                    <Typography variant="caption" sx={{ fontWeight: 600, opacity: 0.9 }}>
                      {change >= 0 ? '+' : ''}
                      {change}%
                    </Typography>
                    {changeLabel && (
                      <Typography variant="caption" sx={{ opacity: 0.7 }}>
                        {changeLabel}
                      </Typography>
                    )}
                  </Stack>
                )}

                {subtitle && !change && (
                  <Typography variant="caption" sx={{ opacity: 0.8 }}>
                    {subtitle}
                  </Typography>
                )}
              </Box>

              <Box
                sx={{
                  backgroundColor: 'rgba(255, 255, 255, 0.2)',
                  backdropFilter: 'blur(10px)',
                  borderRadius: 2.5,
                  p: 1.5,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {React.cloneElement(icon, { sx: { color: 'white', fontSize: 26 } })}
              </Box>
            </Stack>

            {/* Sparkline */}
            {sparklineData && sparklineData.length > 1 && (
              <Box sx={{ mt: 2, opacity: 0.8 }}>
                <Sparkline data={sparklineData} color="rgba(255,255,255,0.8)" height={35} />
              </Box>
            )}
          </CardContent>
        </Card>
      </motion.div>
    );
  }

  // Default card variant - white background with accent color
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4 }}
      style={{ height: '100%' }}
    >
      <Card
        {...(onClick ? clickable(onClick, title) : {})}
        sx={{
          height: '100%',
          borderRadius: 3,
          cursor: onClick ? 'pointer' : 'default',
          transition: 'all 0.2s ease',
          '&:hover': {
            transform: 'translateY(-4px)',
            boxShadow: '0 12px 24px -8px rgba(0, 0, 0, 0.15)',
          },
        }}
      >
        <CardContent sx={{ p: 2.5, '&:last-child': { pb: 2.5 } }}>
          <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
            <Box sx={{ flex: 1 }}>
              <Typography
                variant="body2"
                color="text.secondary"
                sx={{ mb: 0.5, fontWeight: 500, fontSize: 13 }}
              >
                {title}
              </Typography>
              <Typography
                variant="h4"
                sx={{
                  fontWeight: 700,
                  lineHeight: 1.2,
                  // The number was painted as gradient-clipped text, which
                  // fades it towards the lighter stop and disappears entirely
                  // where background-clip is unsupported. It is the single
                  // most-read figure on the card; it gets a solid colour.
                  color: config.color,
                }}
              >
                {isNumeric ? displayValue.toLocaleString() : value}
              </Typography>

              {/* Change indicator */}
              {change !== undefined && (
                <Stack direction="row" spacing={0.5} alignItems="center" sx={{ mt: 1 }}>
                  <Box
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      px: 0.75,
                      py: 0.25,
                      borderRadius: 1,
                      bgcolor: change >= 0 ? colors.success[50] : colors.error[50],
                    }}
                  >
                    {change >= 0 ? (
                      <TrendingUpIcon sx={{ fontSize: 14, color: colors.success.main, mr: 0.25 }} />
                    ) : (
                      <TrendingDownIcon sx={{ fontSize: 14, color: colors.error.main, mr: 0.25 }} />
                    )}
                    <Typography
                      variant="caption"
                      sx={{
                        fontWeight: 600,
                        color: change >= 0 ? colors.success.main : colors.error.main,
                      }}
                    >
                      {change >= 0 ? '+' : ''}
                      {change}%
                    </Typography>
                  </Box>
                  {changeLabel && (
                    <Typography variant="caption" color="text.secondary">
                      {changeLabel}
                    </Typography>
                  )}
                </Stack>
              )}

              {subtitle && !change && (
                <Typography
                  variant="caption"
                  color="text.secondary"
                  sx={{ mt: 0.5, display: 'block' }}
                >
                  {subtitle}
                </Typography>
              )}
            </Box>

            <Box
              sx={{
                backgroundColor: config.lightBg,
                borderRadius: 2.5,
                p: 1.5,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {React.cloneElement(icon, {
                sx: {
                  fontSize: 26,
                  color: config.color,
                },
              })}
            </Box>
          </Stack>

          {/* Sparkline */}
          {sparklineData && sparklineData.length > 1 && (
            <Box sx={{ mt: 2 }}>
              <Sparkline data={sparklineData} color={config.color} height={35} />
            </Box>
          )}
        </CardContent>
      </Card>
    </motion.div>
  );
}

export default StatCard;
