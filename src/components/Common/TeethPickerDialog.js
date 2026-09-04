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
import { isConditionDone } from '../../data/toothConditions';
import { ALL_TOOTH_DEFS, STATUS_COLORS, toCompletedPattern } from '../../data/toothPatterns';

// FDI tooth numbers
const ALL_TEETH = [
  18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28, 31, 32, 33, 34, 35, 36, 37, 38,
  41, 42, 43, 44, 45, 46, 47, 48,
];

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

  /**
   * Every condition on a tooth, keyed by id.
   *
   * This used to read conditions[0] and paint one flat colour over the whole
   * crown, so a tooth that was both filled and crowned showed only the
   * filling. Each condition is drawn on its own anatomy now, so they all need
   * to be available.
   */
  const marksFor = (fdi) => {
    const chartData = dentalChart[fdi.toString()];
    if (!chartData) return {};
    const list = chartData.conditions?.length
      ? chartData.conditions
      : chartData.status
        ? [{ id: chartData.status, status: 'incomplete' }]
        : [];
    return Object.fromEntries(list.map((c) => [c.id, c]));
  };

  // Red for work still to do, green for work completed — the chart's language.
  const paint = (cond) =>
    isConditionDone(cond?.status) ? STATUS_COLORS.completed : STATUS_COLORS.incomplete;

  // One tooth. Upper and lower were byte-identical copies of this, which is
  // how the two halves of a chart drift apart.
  const renderTooth = (fdi) => {
    const paths = TOOTH_PATHS[fdi];
    if (!paths) return null;
    const isSelected = selected.has(fdi.toString());
    const isHovered = hoveredTooth === fdi;
    const marks = marksFor(fdi);
    const bridgeMark = marks.bridge;
    const isBridgeAbutment = bridgeMark && dentalChart[fdi.toString()]?.bridgeRole === 'abutment';

    return (
      <g
        key={fdi}
        transform={paths.groupTransform}
        style={{ cursor: 'pointer' }}
        opacity={marks.missing ? 0.3 : marks.extraction ? 0.6 : 1}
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
          {/* Root — an implant replaces the whole tooth, root and all */}
          {!marks.implant && paths.root && (
            <path
              d={paths.root.d}
              transform={paths.root.transform || undefined}
              fill={paths.root.fill || '#fff6d5'}
              fillRule="evenodd"
            />
          )}
          {/* Crown — an implant replaces it */}
          {!marks.implant && paths.crown && (
            <path
              d={paths.crown.d}
              transform={paths.crown.transform || undefined}
              fill={paths.crown.fill || '#ffffff'}
              fillRule="evenodd"
            />
          )}
          {/* Conditions, drawn on the anatomy they affect and
                    coloured by whether the work is done — the same
                    treatment the full chart gives them. */}
          {marks.filling && !marks.missing && paths.conditionFilling && (
            <path
              d={paths.conditionFilling.d}
              transform={paths.conditionFilling.transform || undefined}
              fill={paint(marks.filling)}
              fillRule="evenodd"
              fillOpacity={0.65}
              stroke={paint(marks.filling)}
              strokeWidth="0.3"
            />
          )}
          {marks.rootCanal && !marks.missing && paths.conditionRootCanal && (
            <path
              d={paths.conditionRootCanal.d}
              transform={paths.conditionRootCanal.transform || undefined}
              fill={paint(marks.rootCanal)}
              fillRule="evenodd"
              fillOpacity={0.65}
              stroke={paint(marks.rootCanal)}
              strokeWidth="0.3"
            />
          )}
          {(marks.crown || isBridgeAbutment) && !marks.missing && paths.conditionCrown && (
            <path
              d={paths.conditionCrown.d}
              transform={paths.conditionCrown.transform || undefined}
              fill={
                isConditionDone((marks.crown || bridgeMark)?.status)
                  ? toCompletedPattern(paths.conditionCrown.fill) || STATUS_COLORS.completed
                  : paths.conditionCrown.fill || STATUS_COLORS.incomplete
              }
              fillRule="evenodd"
              fillOpacity={0.65}
              stroke={paint(marks.crown || bridgeMark)}
              strokeWidth="0.3"
            />
          )}
          {marks.implant && paths.conditionImplant && (
            <path
              d={paths.conditionImplant.d}
              transform={paths.conditionImplant.transform || undefined}
              fill={paint(marks.implant)}
              fillRule="evenodd"
              fillOpacity={0.65}
              stroke={paint(marks.implant)}
              strokeWidth="0.3"
            />
          )}
          {/* Outline — also gone for an implant, or the natural tooth shows
              around the implant body */}
          {!marks.implant && paths.outline && (
            <path
              d={paths.outline.d}
              transform={paths.outline.transform || undefined}
              fill="none"
              stroke={ink.outline}
              strokeWidth="0.3"
              fillRule="evenodd"
            />
          )}
          {/* Selection is a ring around the tooth, not a fill.
                    Colour inside the tooth has to keep meaning
                    "condition", or the two compete. */}
          {(isSelected || isHovered) &&
            (marks.implant ? paths.conditionImplant : paths.outline) && (
              <path
                d={(marks.implant ? paths.conditionImplant : paths.outline).d}
                transform={
                  (marks.implant ? paths.conditionImplant : paths.outline).transform || undefined
                }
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
                  {ALL_TEETH.filter((fdi) => fdi >= 11 && fdi <= 28).map(renderTooth)}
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
                  fill="#94a3b8"
                  letterSpacing="2"
                  style={{ textTransform: 'uppercase' }}
                >
                  Lower Jaw
                </text>

                {/* Lower teeth */}
                <g>{ALL_TEETH.filter((fdi) => fdi >= 31 && fdi <= 48).map(renderTooth)}</g>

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
