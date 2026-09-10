import { useReducedMotion } from 'framer-motion';
import React, { useEffect, useState } from 'react';
import { clickable } from '../../utils/clickable';
import { Box, Card, CardContent, Typography, Stack } from '@mui/material';
import { motion } from 'framer-motion';
import { colors } from '../../theme';
import TrendingUpIcon from '@mui/icons-material/TrendingUp';
import TrendingDownIcon from '@mui/icons-material/TrendingDown';

/**
 * A figure, its label, and how it is moving.
 *
 * This card used to come in two variants: a white one whose number was painted
 * in a tone colour behind a tinted icon tile, and a `gradient` one that filled
 * the whole card with colour and floated two decorative circles behind it. Four
 * of the second kind sat across the top of the dashboard, which made the first
 * thing anyone saw each morning four large blocks of competing colour with the
 * actual numbers written on top of them.
 *
 * Now there is one card. The number is the content, so it is set in ink and
 * given the room to be read; the label and icon are quiet around it. The only
 * colour left is the change indicator, because up and down is genuinely a
 * status and is the one thing on the card worth a glance of its own.
 *
 * `gradient` is still accepted so no caller has to change, and deliberately
 * does nothing.
 */

// Mini sparkline component
function Sparkline({ data = [], color = colors.neutral[300], height = 30 }) {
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

  // A line, with no filled area beneath it. The gradient fill read as another
  // block of colour on a card whose whole point is now the number.
  return (
    <svg width="100%" height={height} viewBox={`0 0 100 ${height}`} preserveAspectRatio="none">
      <polyline
        points={points}
        fill="none"
        stroke={color}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

// Which palette a toned figure draws from. Only money gets one.
const TONES = {
  success: colors.success.main,
  warning: colors.warning.main,
  error: colors.error.main,
  primary: colors.primary.main,
};

// `color` is opt-in and colours the figure only.
//
// Every card used to take a tone, so a row of four was four different colours
// and none of them meant anything. A figure earns colour when the colour says
// something a glance can use - money owed is a problem, money taken is not.
// Cards that are counts pass nothing and stay in ink.
//
// `gradient` is still accepted from older callers and deliberately ignored.
function StatCard({
  title,
  value,
  icon,
  color,
  subtitle,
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

  const rising = change >= 0;
  const changeColor = rising ? colors.success.main : colors.error.main;

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      style={{ height: '100%' }}
    >
      <Card
        {...(onClick ? clickable(onClick, title) : {})}
        sx={{
          height: '100%',
          cursor: onClick ? 'pointer' : 'default',
          '&:hover': onClick ? { borderColor: colors.neutral[300] } : {},
        }}
      >
        <CardContent sx={{ p: 3, '&:last-child': { pb: 3 } }}>
          <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={2}>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography
                variant="body2"
                color="text.secondary"
                sx={{ fontWeight: 500, fontSize: 13 }}
              >
                {title}
              </Typography>
              <Typography
                variant="h4"
                sx={{
                  fontWeight: 700,
                  lineHeight: 1.15,
                  mt: 1,
                  // Ink unless the caller says this figure is a status.
                  color: TONES[color] || 'text.primary',
                }}
              >
                {isNumeric ? displayValue.toLocaleString() : value}
              </Typography>

              {change !== undefined && (
                <Stack direction="row" spacing={0.75} alignItems="center" sx={{ mt: 1.5 }}>
                  {rising ? (
                    <TrendingUpIcon sx={{ fontSize: 15, color: changeColor }} />
                  ) : (
                    <TrendingDownIcon sx={{ fontSize: 15, color: changeColor }} />
                  )}
                  <Typography variant="caption" sx={{ fontWeight: 600, color: changeColor }}>
                    {rising ? '+' : ''}
                    {change}%
                  </Typography>
                  {changeLabel && (
                    <Typography variant="caption" color="text.secondary">
                      {changeLabel}
                    </Typography>
                  )}
                </Stack>
              )}

              {subtitle && change === undefined && (
                <Typography
                  variant="caption"
                  color="text.secondary"
                  sx={{ mt: 1, display: 'block' }}
                >
                  {subtitle}
                </Typography>
              )}
            </Box>

            {/* The icon labels the card; it is not the card. No tinted tile
                behind it, and it sits back in grey so the figure leads. */}
            {icon &&
              React.cloneElement(icon, {
                sx: { fontSize: 20, color: colors.neutral[400], flexShrink: 0 },
              })}
          </Stack>

          {sparklineData && sparklineData.length > 1 && (
            <Box sx={{ mt: 2 }}>
              <Sparkline data={sparklineData} color={colors.neutral[300]} height={28} />
            </Box>
          )}
        </CardContent>
      </Card>
    </motion.div>
  );
}

export default StatCard;
