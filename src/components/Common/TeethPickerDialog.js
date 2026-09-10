import React, { useState, useEffect } from 'react';
import { useTheme } from '@mui/material/styles';
import {
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Stack,
  Typography,
} from '@mui/material';
import { TOOTH_PATHS, TOOTH_LABEL_POSITIONS } from '../PatientDetail/toothPathData';
import { ALL_TOOTH_DEFS, STATUS_COLORS } from '../../data/toothPatterns';
import Tooth, { toothState, toothOpacity, highlightPath } from './Tooth';

import {
  PERMANENT_TEETH,
  PRIMARY_TEETH,
  isPrimaryTooth,
  successorOf,
  toothLabel,
} from '../../data/teeth';

// One line for each arch, so the numbers read as a row rather than tracking
// the curve of the teeth.
const UPPER_LABEL_Y = 22;
const LOWER_LABEL_Y = 206; // clear of the LOWER JAW caption at y=218

function TeethPickerDialog({ open, onClose, selectedTeeth = '', onSelect, dentalChart = {} }) {
  // SVG cannot read a palette path, so the theme is resolved to real colours
  // here. The light-mode slate used for the numbers and outlines is almost
  // invisible against the dark panel.
  const isDark = useTheme().palette.mode === 'dark';
  const ink = {
    number: isDark ? '#cbd5e1' : '#475569',
    outline: isDark ? '#94a3b8' : '#64748b',
  };
  const [selected, setSelected] = useState(new Set());
  const [hoveredTooth, setHoveredTooth] = useState(null);
  // Adult or child teeth. Only the permanent set existed before, so a child's
  // treatment had to be recorded against teeth they did not have yet.
  const [showPrimary, setShowPrimary] = useState(false);

  useEffect(() => {
    if (selectedTeeth) {
      const teeth = selectedTeeth
        .split(',')
        .map((t) => t.trim())
        .filter((t) => t);
      setSelected(new Set(teeth));
      // Open on the arch the existing selection is actually drawn on, so
      // reopening a child's treatment does not show an empty adult chart.
      if (teeth.length > 0) setShowPrimary(teeth.every((t) => isPrimaryTooth(t)));
    } else {
      setSelected(new Set());
    }
  }, [selectedTeeth, open]);

  const handleToothClick = (tooth) => {
    const toothStr = tooth.toString();
    const newSelected = new Set(selected);
    if (newSelected.has(toothStr)) {
      newSelected.delete(toothStr);
    } else {
      newSelected.add(toothStr);
    }
    setSelected(newSelected);
  };

  const handleConfirm = () => {
    const teethString = Array.from(selected)
      .sort((a, b) => {
        return parseInt(a) - parseInt(b);
      })
      .join(', ');
    onSelect(teethString);
    onClose();
  };

  const handleClear = () => {
    setSelected(new Set());
  };

  const handleSelectQuadrant = (quadrant) => {
    const newSelected = new Set(selected);
    const base = showPrimary ? PRIMARY_TEETH : PERMANENT_TEETH;
    const lo = showPrimary ? [51, 61, 71, 81][quadrant - 1] : [11, 21, 31, 41][quadrant - 1];
    const teeth = base.filter((t) => t >= lo && t < lo + 10);
    teeth.forEach((t) => newSelected.add(t.toString()));
    setSelected(newSelected);
  };

  const renderTooth = (fdi) => {
    const paths = TOOTH_PATHS[fdi] || TOOTH_PATHS[successorOf(fdi)];
    if (!paths) return null;
    const isSelected = selected.has(fdi.toString());
    const isHovered = hoveredTooth === fdi;
    const toothData = dentalChart[fdi.toString()];
    const state = toothState(toothData);
    // What a tooth looks like is decided in one place now, shared with the
    // full dental chart. Only the picking behaviour lives here.
    const ringPath = highlightPath(state, paths);

    return (
      <g
        key={fdi}
        transform={paths.groupTransform}
        style={{ cursor: 'pointer' }}
        opacity={toothOpacity(state)}
        onClick={(e) => {
          e.stopPropagation();
          handleToothClick(fdi);
        }}
        onMouseEnter={() => setHoveredTooth(fdi)}
        onMouseLeave={() => setHoveredTooth(null)}
      >
        <g
          style={{
            transformBox: 'fill-box',
            transformOrigin: 'center',
            transform: isHovered ? 'scale(1.08)' : 'scale(1)',
            filter: isSelected
              ? 'drop-shadow(0 0 4px rgba(102, 126, 234, 0.6))'
              : isHovered
                ? 'drop-shadow(0 0 3px rgba(102, 126, 234, 0.3))'
                : 'none',
            transition: 'transform 0.15s ease, filter 0.15s ease',
          }}
        >
          <Tooth paths={paths} toothData={toothData} outline="stroke" outlineColor={ink.outline} />

          {/* Selection is a ring around the tooth, not a fill. Colour inside
              the tooth has to keep meaning "condition", or the two compete. */}
          {(isSelected || isHovered) && ringPath && (
            <path
              d={ringPath.d}
              transform={ringPath.transform || undefined}
              fill="none"
              stroke={isSelected ? '#4f46e5' : 'rgba(79,70,229,0.45)'}
              strokeWidth={isSelected ? '1.6' : '0.9'}
              strokeLinejoin="round"
              fillRule="evenodd"
              style={{ pointerEvents: 'none' }}
            />
          )}
        </g>
      </g>
    );
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle>
        <Stack direction="row" justifyContent="space-between" alignItems="center">
          <Box>
            <Typography variant="h6" fontWeight={600}>
              Select Teeth
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Click teeth on the chart to select. Selected:{' '}
              {selected.size > 0
                ? Array.from(selected)
                    .sort((a, b) => parseInt(a) - parseInt(b))
                    // A primary tooth is as often called by its Universal
                    // letter as by its number, so both are shown.
                    .map((t) => toothLabel(t))
                    .join(', ')
                : 'None'}
            </Typography>
          </Box>
          <Chip
            label={`${selected.size} selected`}
            color={selected.size > 0 ? 'primary' : 'default'}
            size="small"
          />
        </Stack>
      </DialogTitle>
      <DialogContent>
        <Box sx={{ textAlign: 'center', py: 1 }}>
          <Box sx={{ display: 'flex', gap: 0.5, justifyContent: 'center', mb: 1.5 }}>
            {[
              [false, 'Adult teeth'],
              [true, 'Child teeth'],
            ].map(([primary, label]) => (
              <Chip
                key={label}
                label={label}
                size="small"
                onClick={() => setShowPrimary(primary)}
                color={showPrimary === primary ? 'primary' : 'default'}
                variant={showPrimary === primary ? 'filled' : 'outlined'}
                sx={{ fontWeight: 600, cursor: 'pointer' }}
              />
            ))}
          </Box>

          {/* SVG Dental Chart */}
          <Box
            sx={{
              border: '1px solid',
              borderColor: 'divider',
              borderRadius: 3,
              p: 1,
              bgcolor: 'background.default',
              display: 'flex',
              justifyContent: 'center',
            }}
          >
            <svg
              // Was "6 24 568 200". Labels 18 and 28 sit at y=21.5 and were
              // clipped off the top entirely; 12 and 22 at y=24.2 were cut in
              // half. Ten units of headroom brings the whole number row inside.
              viewBox="6 14 568 210"
              width="100%"
              preserveAspectRatio="xMidYMid meet"
              style={{ maxHeight: 300, cursor: 'pointer' }}
            >
              {/* Includes the green crown patterns, which the raw defs lack. */}
              <defs dangerouslySetInnerHTML={{ __html: ALL_TOOTH_DEFS }} />

              {/* Midline */}
              <line
                x1="290"
                y1="30"
                x2="290"
                y2="218"
                stroke="#e2e8f0"
                strokeWidth="0.3"
                strokeDasharray="2,2"
                opacity="0.35"
              />

              {/* Right / Left labels */}
              <text
                x="14"
                y="124"
                textAnchor="middle"
                fontSize="4.5"
                fontWeight="700"
                fontFamily="system-ui, sans-serif"
                fill="#64748B"
                letterSpacing="1"
                transform="rotate(-90, 14, 124)"
              >
                RIGHT
              </text>
              <text
                x="566"
                y="124"
                textAnchor="middle"
                fontSize="4.5"
                fontWeight="700"
                fontFamily="system-ui, sans-serif"
                fill="#64748B"
                letterSpacing="1"
                transform="rotate(90, 566, 124)"
              >
                LEFT
              </text>

              <g transform="translate(17.4, 0) scale(0.94, 1)">
                {/* Upper Jaw label */}
                <text
                  x="290"
                  y="34"
                  textAnchor="middle"
                  fontSize="4"
                  fontWeight="700"
                  fontFamily="system-ui, sans-serif"
                  fill="#64748B"
                  letterSpacing="2"
                  style={{ textTransform: 'uppercase' }}
                >
                  Upper Jaw
                </text>

                {/* Upper teeth */}
                <g transform="translate(0, 35)">
                  {(showPrimary
                    ? PRIMARY_TEETH.filter((f) => f <= 65)
                    : PERMANENT_TEETH.filter((f) => f >= 11 && f <= 28)
                  ).map(renderTooth)}
                </g>

                {/* Tooth number labels - Upper */}
                {(showPrimary
                  ? PRIMARY_TEETH.filter((f) => f <= 65)
                  : PERMANENT_TEETH.filter((f) => f >= 11 && f <= 28)
                ).map((fdi) => {
                  const pos = TOOTH_LABEL_POSITIONS[fdi] || TOOTH_LABEL_POSITIONS[successorOf(fdi)];
                  if (!pos) return null;
                  const isSelected = selected.has(fdi.toString());
                  return (
                    <text
                      key={`label-${fdi}`}
                      x={pos.x}
                      // The stored y follows the dental arch, so canines sat
                      // eleven units below molars and the row read as crooked.
                      // The x is evenly spaced and correct, so only y is
                      // flattened — one line above the teeth.
                      y={UPPER_LABEL_Y}
                      textAnchor="middle"
                      fontSize="5"
                      fontWeight={isSelected ? '800' : '600'}
                      fontFamily="system-ui, sans-serif"
                      fill={isSelected ? '#4f46e5' : ink.number}
                      style={{ pointerEvents: 'none' }}
                    >
                      {fdi}
                    </text>
                  );
                })}

                {/* Lower Jaw label */}
                <text
                  x="290"
                  y="218"
                  textAnchor="middle"
                  fontSize="4"
                  fontWeight="700"
                  fontFamily="system-ui, sans-serif"
                  fill="#64748B"
                  letterSpacing="2"
                  style={{ textTransform: 'uppercase' }}
                >
                  Lower Jaw
                </text>

                {/* Lower teeth */}
                <g>
                  {(showPrimary
                    ? PRIMARY_TEETH.filter((f) => f >= 71)
                    : PERMANENT_TEETH.filter((f) => f >= 31 && f <= 48)
                  ).map(renderTooth)}
                </g>

                {/* Tooth number labels - Lower */}
                {(showPrimary
                  ? PRIMARY_TEETH.filter((f) => f >= 71)
                  : PERMANENT_TEETH.filter((f) => f >= 31 && f <= 48)
                ).map((fdi) => {
                  const pos = TOOTH_LABEL_POSITIONS[fdi] || TOOTH_LABEL_POSITIONS[successorOf(fdi)];
                  if (!pos) return null;
                  const isSelected = selected.has(fdi.toString());
                  return (
                    <text
                      key={`label-${fdi}`}
                      x={pos.x}
                      // Same flattening as the upper arch; these ran from 198
                      // to 215 and crowded the LOWER JAW caption.
                      y={LOWER_LABEL_Y}
                      textAnchor="middle"
                      fontSize="5"
                      fontWeight={isSelected ? '800' : '600'}
                      fontFamily="system-ui, sans-serif"
                      fill={isSelected ? '#4f46e5' : ink.number}
                      style={{ pointerEvents: 'none' }}
                    >
                      {fdi}
                    </text>
                  );
                })}
              </g>
            </svg>
          </Box>

          {/* Quick select buttons */}
          <Divider sx={{ my: 2 }} />
          <Stack direction="row" spacing={1} justifyContent="center" flexWrap="wrap" useFlexGap>
            <Typography variant="caption" color="text.secondary" sx={{ width: '100%', mb: 1 }}>
              Quick Select:
            </Typography>
            <Button size="small" variant="outlined" onClick={() => handleSelectQuadrant(1)}>
              Upper Right (Q1)
            </Button>
            <Button size="small" variant="outlined" onClick={() => handleSelectQuadrant(2)}>
              Upper Left (Q2)
            </Button>
            <Button size="small" variant="outlined" onClick={() => handleSelectQuadrant(3)}>
              Lower Left (Q3)
            </Button>
            <Button size="small" variant="outlined" onClick={() => handleSelectQuadrant(4)}>
              Lower Right (Q4)
            </Button>
            <Button size="small" variant="text" color="inherit" onClick={handleClear}>
              Clear All
            </Button>
          </Stack>

          {/* Legend */}
          <Box sx={{ mt: 2, p: 2, bgcolor: 'background.default', borderRadius: 2 }}>
            <Typography variant="caption" fontWeight={600} sx={{ display: 'block', mb: 1 }}>
              Chart Status Legend:
            </Typography>
            <Stack direction="row" spacing={2.5} justifyContent="center" flexWrap="wrap" useFlexGap>
              {/* Colour now means status, not which treatment — the treatment
                  is shown by where the marking sits on the tooth. A legend of
                  condition colours would contradict what is drawn. */}
              <Stack direction="row" spacing={0.5} alignItems="center">
                <Box
                  sx={{
                    width: 12,
                    height: 12,
                    borderRadius: 0.5,
                    bgcolor: STATUS_COLORS.incomplete,
                    opacity: 0.8,
                  }}
                />
                <Typography variant="caption">Planned</Typography>
              </Stack>
              <Stack direction="row" spacing={0.5} alignItems="center">
                <Box
                  sx={{
                    width: 12,
                    height: 12,
                    borderRadius: 0.5,
                    bgcolor: STATUS_COLORS.completed,
                    opacity: 0.8,
                  }}
                />
                <Typography variant="caption">Completed</Typography>
              </Stack>
              <Stack direction="row" spacing={0.5} alignItems="center">
                <Box
                  sx={{
                    width: 12,
                    height: 12,
                    borderRadius: '50%',
                    border: '2px solid #4f46e5',
                  }}
                />
                <Typography variant="caption">Selected</Typography>
              </Stack>
              <Typography variant="caption" color="text.secondary">
                Stripes = crown · surface = filling · root = root canal · faded = missing
              </Typography>
            </Stack>
          </Box>
        </Box>
      </DialogContent>
      <DialogActions sx={{ p: 2 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={handleConfirm}>
          Confirm Selection
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export default TeethPickerDialog;
