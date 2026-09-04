import React, { useState, useEffect } from 'react';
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
import { TOOTH_PATHS, SVG_DEFS, TOOTH_LABEL_POSITIONS } from '../PatientDetail/toothPathData';

// FDI tooth numbers
const ALL_TEETH = [
  18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28, 31, 32, 33, 34, 35, 36, 37, 38,
  41, 42, 43, 44, 45, 46, 47, 48,
];

// Every condition the chart can paint. The legend listed four of these while
// CONDITION_COLORS defines eight, so a root-canalled or extracted tooth showed
// a colour with nothing to explain it. Driven from the same source now, so the
// two cannot drift.
const LEGEND_ITEMS = [
  { id: 'decay', label: 'Decay' },
  { id: 'filling', label: 'Filling' },
  { id: 'crown', label: 'Crown' },
  { id: 'rootCanal', label: 'Root canal' },
  { id: 'implant', label: 'Implant' },
  { id: 'extraction', label: 'For extraction' },
  { id: 'missing', label: 'Missing' },
];

// One line for each arch, so the numbers read as a row rather than tracking
// the curve of the teeth.
const UPPER_LABEL_Y = 22;
const LOWER_LABEL_Y = 206; // clear of the LOWER JAW caption at y=218

const CONDITION_COLORS = {
  missing: { fill: '#9e9e9e', opacity: 0.3 },
  decay: { fill: '#fee2e2', opacity: 1 },
  filling: { fill: '#8B5CF6', opacity: 0.5 },
  crown: { fill: '#F59E0B', opacity: 0.5 },
  rootCanal: { fill: '#EC4899', opacity: 0.5 },
  extraction: { fill: '#991B1B', opacity: 0.5 },
  implant: { fill: '#06B6D4', opacity: 0.5 },
  healthy: { fill: '#10B981', opacity: 0 },
};

function TeethPickerDialog({ open, onClose, selectedTeeth = '', onSelect, dentalChart = {} }) {
  const [selected, setSelected] = useState(new Set());
  const [hoveredTooth, setHoveredTooth] = useState(null);

  useEffect(() => {
    if (selectedTeeth) {
      const teeth = selectedTeeth
        .split(',')
        .map((t) => t.trim())
        .filter((t) => t);
      setSelected(new Set(teeth));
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
    const teeth =
      quadrant === 1
        ? ALL_TEETH.filter((t) => t >= 11 && t <= 18)
        : quadrant === 2
          ? ALL_TEETH.filter((t) => t >= 21 && t <= 28)
          : quadrant === 3
            ? ALL_TEETH.filter((t) => t >= 31 && t <= 38)
            : ALL_TEETH.filter((t) => t >= 41 && t <= 48);
    teeth.forEach((t) => newSelected.add(t.toString()));
    setSelected(newSelected);
  };

  // Get condition info for a tooth from dentalChart
  const getConditionStyle = (fdi) => {
    const chartData = dentalChart[fdi.toString()];
    if (!chartData) return null;
    // chartData may have .status (old format) or .conditions (new format)
    const status = chartData.status;
    const conditions = chartData.conditions || [];
    if (conditions.length > 0) {
      const cond = conditions[0];
      return CONDITION_COLORS[cond.id] || null;
    }
    if (status && CONDITION_COLORS[status]) {
      return CONDITION_COLORS[status];
    }
    return null;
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
              <defs dangerouslySetInnerHTML={{ __html: SVG_DEFS.replace(/<\/?defs[^>]*>/g, '') }} />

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
                fill="#94a3b8"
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
                fill="#94a3b8"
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
                  fill="#94a3b8"
                  letterSpacing="2"
                  style={{ textTransform: 'uppercase' }}
                >
                  Upper Jaw
                </text>

                {/* Upper teeth */}
                <g transform="translate(0, 35)">
                  {ALL_TEETH.filter((fdi) => fdi >= 11 && fdi <= 28).map((fdi) => {
                    const paths = TOOTH_PATHS[fdi];
                    if (!paths) return null;
                    const isSelected = selected.has(fdi.toString());
                    const isHovered = hoveredTooth === fdi;
                    const condStyle = getConditionStyle(fdi);

                    return (
                      <g
                        key={fdi}
                        transform={paths.groupTransform}
                        style={{ cursor: 'pointer' }}
                        opacity={condStyle?.opacity === 0.3 ? 0.3 : 1}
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
                          {/* Selection highlight */}
                          {(isSelected || isHovered) && paths.outline && (
                            <path
                              d={paths.outline.d}
                              transform={paths.outline.transform || undefined}
                              fill={isSelected ? 'rgba(102,126,234,0.2)' : 'rgba(102,126,234,0.08)'}
                              fillRule="evenodd"
                              stroke={isSelected ? '#667eea' : 'rgba(102,126,234,0.4)'}
                              strokeWidth={isSelected ? '1.5' : '0.8'}
                              strokeLinejoin="round"
                              style={{ pointerEvents: 'none' }}
                            />
                          )}
                          {/* Root */}
                          {paths.root && (
                            <path
                              d={paths.root.d}
                              transform={paths.root.transform || undefined}
                              fill={paths.root.fill || '#fff6d5'}
                              fillRule="evenodd"
                            />
                          )}
                          {/* Crown */}
                          {paths.crown && (
                            <path
                              d={paths.crown.d}
                              transform={paths.crown.transform || undefined}
                              fill={isSelected ? '#ddd6fe' : paths.crown.fill || '#ffffff'}
                              fillRule="evenodd"
                              stroke="#94a3b8"
                              strokeWidth="0.2"
                            />
                          )}
                          {/* Condition overlay */}
                          {condStyle && condStyle.opacity > 0 && paths.crown && (
                            <path
                              d={paths.crown.d}
                              transform={paths.crown.transform || undefined}
                              fill={condStyle.fill}
                              fillRule="evenodd"
                              opacity={condStyle.opacity}
                              style={{ pointerEvents: 'none' }}
                            />
                          )}
                          {/* Outline */}
                          {paths.outline && (
                            <path
                              d={paths.outline.d}
                              transform={paths.outline.transform || undefined}
                              fill="none"
                              stroke={isSelected ? '#667eea' : '#64748b'}
                              strokeWidth={isSelected ? '0.6' : '0.3'}
                              fillRule="evenodd"
                            />
                          )}
                        </g>
                      </g>
                    );
                  })}
                </g>

                {/* Tooth number labels - Upper */}
                {ALL_TEETH.filter((fdi) => fdi >= 11 && fdi <= 28).map((fdi) => {
                  const pos = TOOTH_LABEL_POSITIONS[fdi];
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
                      fill={isSelected ? '#667eea' : '#475569'}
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
                  fill="#94a3b8"
                  letterSpacing="2"
                  style={{ textTransform: 'uppercase' }}
                >
                  Lower Jaw
                </text>

                {/* Lower teeth */}
                <g>
                  {ALL_TEETH.filter((fdi) => fdi >= 31 && fdi <= 48).map((fdi) => {
                    const paths = TOOTH_PATHS[fdi];
                    if (!paths) return null;
                    const isSelected = selected.has(fdi.toString());
                    const isHovered = hoveredTooth === fdi;
                    const condStyle = getConditionStyle(fdi);

                    return (
                      <g
                        key={fdi}
                        transform={paths.groupTransform}
                        style={{ cursor: 'pointer' }}
                        opacity={condStyle?.opacity === 0.3 ? 0.3 : 1}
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
                          {(isSelected || isHovered) && paths.outline && (
                            <path
                              d={paths.outline.d}
                              transform={paths.outline.transform || undefined}
                              fill={isSelected ? 'rgba(102,126,234,0.2)' : 'rgba(102,126,234,0.08)'}
                              fillRule="evenodd"
                              stroke={isSelected ? '#667eea' : 'rgba(102,126,234,0.4)'}
                              strokeWidth={isSelected ? '1.5' : '0.8'}
                              strokeLinejoin="round"
                              style={{ pointerEvents: 'none' }}
                            />
                          )}
                          {paths.root && (
                            <path
                              d={paths.root.d}
                              transform={paths.root.transform || undefined}
                              fill={paths.root.fill || '#fff6d5'}
                              fillRule="evenodd"
                            />
                          )}
                          {paths.crown && (
                            <path
                              d={paths.crown.d}
                              transform={paths.crown.transform || undefined}
                              fill={isSelected ? '#ddd6fe' : paths.crown.fill || '#ffffff'}
                              fillRule="evenodd"
                              stroke="#94a3b8"
                              strokeWidth="0.2"
                            />
                          )}
                          {condStyle && condStyle.opacity > 0 && paths.crown && (
                            <path
                              d={paths.crown.d}
                              transform={paths.crown.transform || undefined}
                              fill={condStyle.fill}
                              fillRule="evenodd"
                              opacity={condStyle.opacity}
                              style={{ pointerEvents: 'none' }}
                            />
                          )}
                          {paths.outline && (
                            <path
                              d={paths.outline.d}
                              transform={paths.outline.transform || undefined}
                              fill="none"
                              stroke={isSelected ? '#667eea' : '#64748b'}
                              strokeWidth={isSelected ? '0.6' : '0.3'}
                              fillRule="evenodd"
                            />
                          )}
                        </g>
                      </g>
                    );
                  })}
                </g>

                {/* Tooth number labels - Lower */}
                {ALL_TEETH.filter((fdi) => fdi >= 31 && fdi <= 48).map((fdi) => {
                  const pos = TOOTH_LABEL_POSITIONS[fdi];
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
                      fill={isSelected ? '#667eea' : '#475569'}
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
            <Stack direction="row" spacing={2} justifyContent="center" flexWrap="wrap" useFlexGap>
              <Stack direction="row" spacing={0.5} alignItems="center">
                <Box sx={{ width: 12, height: 12, bgcolor: '#667eea', borderRadius: 0.5 }} />
                <Typography variant="caption">Selected</Typography>
              </Stack>
              {LEGEND_ITEMS.map(({ id, label }) => {
                const style = CONDITION_COLORS[id];
                return (
                  <Stack key={id} direction="row" spacing={0.5} alignItems="center">
                    <Box
                      sx={{
                        width: 12,
                        height: 12,
                        borderRadius: 0.5,
                        bgcolor: style.fill,
                        opacity: style.opacity || 1,
                        border: id === 'missing' ? '1px dashed #666' : undefined,
                      }}
                    />
                    <Typography variant="caption">{label}</Typography>
                  </Stack>
                );
              })}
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
