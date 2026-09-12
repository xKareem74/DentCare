/**
 * Money in against money out, month by month.
 *
 * Every chart in the app was a horizontal bar whose width was a percentage —
 * fine for "top five procedures", and incapable of showing a trend. So the app
 * held years of takings and could not answer "are we growing?" except by making
 * someone read a table of days and hold last month in their head.
 *
 * Drawn by hand rather than with a charting library: two series over twelve
 * points needs an axis, a grid and a hover readout, not 400KB of dependency on
 * top of a bundle that is already large.
 *
 * Colours come from the theme, so they follow light and dark mode instead of
 * being frozen as literals — and the two hues were checked for colour-blind
 * separation against both surfaces rather than picked by eye. Identity is never
 * carried by colour alone: the legend names both series and the last point of
 * each is labelled directly.
 */

import React, { useMemo, useState } from 'react';
import { Box, Stack, Typography, useTheme } from '@mui/material';
import { currencySymbol } from '../../utils/currency';

// A fixed drawing space scaled to the container, so the geometry can be
// reasoned about in one coordinate system.
const W = 800;
const H = 260;
const PAD = { top: 18, right: 16, bottom: 34, left: 56 };
const PLOT_W = W - PAD.left - PAD.right;
const PLOT_H = H - PAD.top - PAD.bottom;

/** Axis labels: 1240 -> 1.2k, so the gutter stays narrow at any scale. */
const compact = (value) => {
  const n = Math.abs(value);
  if (n >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}m`;
  if (n >= 1000) return `${(value / 1000).toFixed(n >= 10_000 ? 0 : 1)}k`;
  return String(Math.round(value));
};

const full = (value) => `${currencySymbol()}${(Number(value) || 0).toFixed(2)}`;

/** 'YYYY-MM' -> 'Mar 26'. Parsed by hand: a bare month has no timezone. */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthLabel = (key) => {
  const [year, month] = String(key || '').split('-');
  const index = Number(month) - 1;
  return MONTHS[index] ? `${MONTHS[index]} ${String(year).slice(2)}` : key;
};

/**
 * A "nice" upper bound and a step that lands on round numbers, so the gridlines
 * read as 0 / 500 / 1,000 rather than 0 / 437 / 874.
 */
function niceScale(max) {
  if (!Number.isFinite(max) || max <= 0) return { top: 100, step: 25 };
  const rough = max / 4;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step =
    [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => s >= rough) || magnitude * 10;
  return { top: Math.ceil(max / step) * step, step };
}

function TrendChart({ rows = [] }) {
  const theme = useTheme();
  const [hover, setHover] = useState(null);

  // Validated for colour-blind separation against both the light and the dark
  // chart surface. The dark theme resolves these to its own lighter steps,
  // which were checked separately.
  const inColor = theme.palette.primary.main;
  const outColor = theme.palette.warning.main;
  const ink = theme.palette.text.primary;
  const muted = theme.palette.text.secondary;
  const grid = theme.palette.divider;

  const model = useMemo(() => {
    const points = rows.map((row) => ({
      month: row.month,
      moneyIn: Number(row.collected) || 0,
      moneyOut: (Number(row.expenses) || 0) + (Number(row.labCosts) || 0),
      net: Number(row.net) || 0,
    }));
    const peak = points.reduce((max, p) => Math.max(max, p.moneyIn, p.moneyOut), 0);
    const { top, step } = niceScale(peak);

    // A single month has no line to draw, so it is spaced as if it were the
    // middle of the plot rather than pinned to the left edge.
    const x = (i) =>
      points.length <= 1 ? PAD.left + PLOT_W / 2 : PAD.left + (i * PLOT_W) / (points.length - 1);
    const y = (value) => PAD.top + PLOT_H - (value / top) * PLOT_H;

    const path = (key) => points.map((p, i) => `${x(i)},${y(p[key])}`).join(' ');

    const ticks = [];
    for (let value = 0; value <= top + 0.001; value += step) ticks.push(value);

    return { points, top, ticks, x, y, path };
  }, [rows]);

  if (model.points.length === 0) {
    return (
      <Box sx={{ py: 5, textAlign: 'center' }}>
        <Typography color="text.secondary" variant="body2">
          No money has moved in this period yet.
        </Typography>
      </Box>
    );
  }

  const { points, ticks, x, y, path } = model;
  const last = points.length - 1;

  // Month labels thin out rather than overlap once the period is long.
  const labelEvery = Math.ceil(points.length / 12);

  const handleMove = (event) => {
    const box = event.currentTarget.getBoundingClientRect();
    if (!box.width) return;
    const at = ((event.clientX - box.left) / box.width) * W;
    let nearest = 0;
    points.forEach((_, i) => {
      if (Math.abs(x(i) - at) < Math.abs(x(nearest) - at)) nearest = i;
    });
    setHover(nearest);
  };

  const active = hover === null ? null : points[hover];

  return (
    <Box sx={{ position: 'relative' }}>
      {/* Legend. Always present: two series must never be told apart by
          colour alone. */}
      <Stack direction="row" spacing={2.5} sx={{ mb: 1, px: 0.5 }} flexWrap="wrap">
        {[
          { label: 'Money in', color: inColor },
          { label: 'Money out', color: outColor },
        ].map((series) => (
          <Stack key={series.label} direction="row" spacing={0.75} alignItems="center">
            <Box
              sx={{
                width: 10,
                height: 10,
                borderRadius: '50%',
                bgcolor: series.color,
                flexShrink: 0,
              }}
            />
            <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 600 }}>
              {series.label}
            </Typography>
          </Stack>
        ))}
      </Stack>

      <Box
        component="svg"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Money in and money out by month, ${monthLabel(points[0].month)} to ${monthLabel(points[last].month)}`}
        sx={{ width: '100%', height: 'auto', display: 'block', overflow: 'visible' }}
        onMouseMove={handleMove}
        onMouseLeave={() => setHover(null)}
      >
        {/* Grid and value axis. Recessive on purpose: it is scaffolding. */}
        {ticks.map((value) => (
          <g key={value}>
            <line
              x1={PAD.left}
              x2={W - PAD.right}
              y1={y(value)}
              y2={y(value)}
              stroke={grid}
              strokeWidth={1}
              fill="none"
            />
            <text
              x={PAD.left - 8}
              y={y(value) + 4}
              textAnchor="end"
              fontSize={11}
              fill={muted}
              style={{ fontVariantNumeric: 'tabular-nums' }}
            >
              {compact(value)}
            </text>
          </g>
        ))}

        {/* Month axis */}
        {points.map((p, i) =>
          i % labelEvery === 0 || i === last ? (
            <text
              key={p.month}
              x={x(i)}
              y={H - PAD.bottom + 18}
              textAnchor={i === last && points.length > 1 ? 'end' : i === 0 ? 'start' : 'middle'}
              fontSize={11}
              fill={muted}
            >
              {monthLabel(p.month)}
            </text>
          ) : null
        )}

        {/* Crosshair sits under the marks so it never cuts across them. */}
        {active && (
          <line
            x1={x(hover)}
            x2={x(hover)}
            y1={PAD.top}
            y2={PAD.top + PLOT_H}
            stroke={grid}
            strokeWidth={2}
            fill="none"
          />
        )}

        {[
          { key: 'moneyOut', color: outColor },
          { key: 'moneyIn', color: inColor },
        ].map((series) => (
          <g key={series.key}>
            <polyline
              points={path(series.key)}
              fill="none"
              stroke={series.color}
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            {points.map((p, i) => (
              <circle
                key={p.month}
                cx={x(i)}
                cy={y(p[series.key])}
                r={hover === i ? 5.5 : 4}
                fill={series.color}
                // A ring in the surface colour keeps two points that land on
                // the same value from merging into one blob.
                stroke={theme.palette.background.paper}
                strokeWidth={2}
              />
            ))}
          </g>
        ))}

        {/* Direct labels on the final point only. A number on every point is
            noise; the latest figure is the one being looked for. */}
        {points.length > 1 &&
          [
            { key: 'moneyIn', color: inColor },
            { key: 'moneyOut', color: outColor },
          ].map((series) => (
            <text
              key={series.key}
              x={x(last)}
              y={y(points[last][series.key]) - 10}
              textAnchor="end"
              fontSize={11}
              fontWeight={700}
              fill={ink}
              style={{ fontVariantNumeric: 'tabular-nums' }}
            >
              {compact(points[last][series.key])}
            </text>
          ))}
      </Box>

      {/* Readout. An HTML panel rather than SVG text so it can wrap and stay
          legible in both themes. */}
      {active && (
        <Box
          sx={{
            position: 'absolute',
            top: 0,
            right: 0,
            px: 1.5,
            py: 1,
            borderRadius: 1.5,
            bgcolor: 'background.paper',
            border: '1px solid',
            borderColor: 'divider',
            pointerEvents: 'none',
            minWidth: 168,
          }}
        >
          <Typography variant="caption" fontWeight={700} sx={{ display: 'block', mb: 0.5 }}>
            {monthLabel(active.month)}
          </Typography>
          {[
            { label: 'Money in', value: active.moneyIn, color: inColor },
            { label: 'Money out', value: active.moneyOut, color: outColor },
          ].map((line) => (
            <Stack key={line.label} direction="row" alignItems="center" spacing={0.75}>
              <Box
                sx={{
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  bgcolor: line.color,
                  flexShrink: 0,
                }}
              />
              <Typography variant="caption" sx={{ color: 'text.secondary', flex: 1 }}>
                {line.label}
              </Typography>
              <Typography
                variant="caption"
                fontWeight={600}
                sx={{ fontVariantNumeric: 'tabular-nums' }}
              >
                {full(line.value)}
              </Typography>
            </Stack>
          ))}
          <Stack
            direction="row"
            alignItems="center"
            spacing={0.75}
            sx={{ mt: 0.5, pt: 0.5, borderTop: '1px solid', borderColor: 'divider' }}
          >
            <Typography variant="caption" sx={{ color: 'text.secondary', flex: 1 }}>
              Left over
            </Typography>
            <Typography
              variant="caption"
              fontWeight={700}
              sx={{
                fontVariantNumeric: 'tabular-nums',
                color: active.net < 0 ? 'error.main' : 'success.main',
              }}
            >
              {full(active.net)}
            </Typography>
          </Stack>
        </Box>
      )}
    </Box>
  );
}

export default TrendChart;
