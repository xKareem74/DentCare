import React, { useState, useEffect, useCallback, useMemo, useRef, memo } from 'react';
import { currencySymbol } from '../../utils/currency';
import { Box, Snackbar, Alert, Chip, Popover, IconButton, Tooltip } from '@mui/material';
import UndoIcon from '@mui/icons-material/Undo';
import SaveIcon from '@mui/icons-material/Save';
import PrintIcon from '@mui/icons-material/Print';
import RestartAltIcon from '@mui/icons-material/RestartAlt';
import {
  getDentalChartAsync,
  upsertDentalChart,
  getTreatmentPlansAsync,
} from '../../services/database';
import { TOOTH_PATHS, SVG_DEFS } from './toothPathData';

// Condition SVG icons (imported as raw SVG strings via asset/source)
import healthySvg from '../../assets/conditions/healthy.svg';
import fillingSvg from '../../assets/conditions/filling.svg';
import crownSvg from '../../assets/conditions/crown.svg';
import extractionSvg from '../../assets/conditions/extraction.svg';
import rootCanalSvg from '../../assets/conditions/rootCanal.svg';
import implantSvg from '../../assets/conditions/implant.svg';
import bridgeSvg from '../../assets/conditions/bridge.svg';

// Generate green (completed) variants of crown wave patterns at module init.
// The base "Wave 3" pattern is red (#ff0000). We clone it as "Wave3Done" with
// green fill, then clone every child patternNN as patternNNc referencing the
// green base. This lets us swap fill URLs instead of replacing patterns with
// solid colors.
const COMPLETED_CROWN_DEFS = (() => {
  const baseMatch = SVG_DEFS.match(/<pattern[\s\S]*?id="Wave 3">[\s\S]*?<\/pattern>/);
  if (!baseMatch) return '';
  const greenBase = baseMatch[0]
    .replace('id="Wave 3"', 'id="Wave3Done"')
    .replace('fill:#ff0000', 'fill:#22C55E');

  const childRegex = /<pattern\s[\s\S]*?href="#Wave 3"[\s\S]*?id="(pattern\d+)"[\s\S]*?\/>/g;
  let children = '';
  let m;
  while ((m = childRegex.exec(SVG_DEFS)) !== null) {
    children +=
      m[0].replace(`id="${m[1]}"`, `id="${m[1]}c"`).replace('href="#Wave 3"', 'href="#Wave3Done"') +
      '\n';
  }
  return greenBase + '\n' + children;
})();

// ============================================================================
// CONSTANTS
// ============================================================================

const COLORS = {
  ui: {
    bg: '#FFFFFF',
    bgAlt: '#F8FAFC',
    bgHover: '#F1F5F9',
    border: '#E2E8F0',
    borderLight: '#F1F5F9',
    text: '#0F172A',
    textSecondary: '#64748B',
    textMuted: '#94A3B8',
    accent: '#6366F1',
    accentDark: '#4F46E5',
    accentLight: '#EEF2FF',
    accentGlow: 'rgba(99, 102, 241, 0.25)',
  },
  incomplete: '#EF4444',
  completed: '#22C55E',
};

const CONDITIONS = [
  {
    id: 'healthy',
    label: 'Healthy',
    icon: '✓',
    svgIcon: healthySvg,
    color: '#10B981',
    shortcut: 'H',
  },
  {
    id: 'filling',
    label: 'Filling',
    icon: '■',
    svgIcon: fillingSvg,
    color: '#8B5CF6',
    shortcut: 'F',
  },
  { id: 'crown', label: 'Crown', icon: '♛', svgIcon: crownSvg, color: '#F59E0B', shortcut: 'C' },
  { id: 'missing', label: 'Missing', icon: '✕', color: '#6B7280', shortcut: 'M' },
  {
    id: 'implant',
    label: 'Implant',
    icon: '⬢',
    svgIcon: implantSvg,
    color: '#06B6D4',
    shortcut: 'I',
  },
  {
    id: 'extraction',
    label: 'Extraction',
    icon: '⊗',
    svgIcon: extractionSvg,
    color: '#991B1B',
    shortcut: 'E',
  },
  {
    id: 'rootCanal',
    label: 'Root Canal',
    icon: '⚕',
    svgIcon: rootCanalSvg,
    color: '#EC4899',
    shortcut: 'R',
  },
  { id: 'bridge', label: 'Bridge', icon: '⌒', svgIcon: bridgeSvg, color: '#F97316', shortcut: 'B' },
];

// Helper to render SVG icon inline or fall back to emoji
function ConditionIcon({ cond, size = 15 }) {
  if (cond?.svgIcon) {
    return (
      <span
        style={{ display: 'inline-flex', width: size, height: size }}
        dangerouslySetInnerHTML={{
          __html: cond.svgIcon.replace(
            /<svg/,
            `<svg width="${size}" height="${size}" style="display:block"`
          ),
        }}
      />
    );
  }
  return <span style={{ fontSize: size }}>{cond?.icon}</span>;
}

// Conditions that are exclusive — they replace all other conditions on a tooth
const EXCLUSIVE_CONDITIONS = ['missing', 'implant', 'extraction'];

const TOOTH_NAMES = {
  18: 'Upper Right 3rd Molar',
  17: 'Upper Right 2nd Molar',
  16: 'Upper Right 1st Molar',
  15: 'Upper Right 2nd Premolar',
  14: 'Upper Right 1st Premolar',
  13: 'Upper Right Canine',
  12: 'Upper Right Lateral Incisor',
  11: 'Upper Right Central Incisor',
  21: 'Upper Left Central Incisor',
  22: 'Upper Left Lateral Incisor',
  23: 'Upper Left Canine',
  24: 'Upper Left 1st Premolar',
  25: 'Upper Left 2nd Premolar',
  26: 'Upper Left 1st Molar',
  27: 'Upper Left 2nd Molar',
  28: 'Upper Left 3rd Molar',
  38: 'Lower Left 3rd Molar',
  37: 'Lower Left 2nd Molar',
  36: 'Lower Left 1st Molar',
  35: 'Lower Left 2nd Premolar',
  34: 'Lower Left 1st Premolar',
  33: 'Lower Left Canine',
  32: 'Lower Left Lateral Incisor',
  31: 'Lower Left Central Incisor',
  41: 'Lower Right Central Incisor',
  42: 'Lower Right Lateral Incisor',
  43: 'Lower Right Canine',
  44: 'Lower Right 1st Premolar',
  45: 'Lower Right 2nd Premolar',
  46: 'Lower Right 1st Molar',
  47: 'Lower Right 2nd Molar',
  48: 'Lower Right 3rd Molar',
};

const ALL_TEETH = [
  18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28, 31, 32, 33, 34, 35, 36, 37, 38,
  41, 42, 43, 44, 45, 46, 47, 48,
];

const emptyTooth = () => ({ conditions: [], bridgeRole: null, notes: '' });
const getCondition = (id) => CONDITIONS.find((c) => c.id === id);

// ============================================================================
// ToothElement - Renders one tooth's SVG paths (memoized)
// ============================================================================

const ToothElement = memo(function ToothElement({
  fdi,
  toothData,
  isSelected,
  isHovered,
  onToothClick,
  onToothHover,
  onToothLeave,
}) {
  const paths = TOOTH_PATHS[fdi];
  if (!paths) return null;

  const conditions = toothData?.conditions || [];
  const bridgeRole = toothData?.bridgeRole;

  const isMissing = conditions.some((c) => c.id === 'missing');
  const hasImplant = conditions.some((c) => c.id === 'implant');
  const hasExtraction = conditions.find((c) => c.id === 'extraction');
  const hasFilling = conditions.find((c) => c.id === 'filling');
  const hasCrown = conditions.find((c) => c.id === 'crown');
  const hasRootCanal = conditions.find((c) => c.id === 'rootCanal');
  const hasBridge = conditions.some((c) => c.id === 'bridge');

  const fillColor = (cond) => (cond?.status === 'completed' ? COLORS.completed : COLORS.incomplete);
  const groupOpacity = isMissing ? 0.3 : hasExtraction ? 0.6 : 1;

  // Bridge rendering
  const isBridgeAbutment = hasBridge && bridgeRole === 'abutment';
  const isBridgePontic = hasBridge && bridgeRole === 'pontic';
  const bridgeCond = conditions.find((c) => c.id === 'bridge');

  // Determine highlight colors
  const highlightFill = isSelected
    ? `${COLORS.ui.accent}28`
    : isHovered
      ? 'rgba(99,102,241,0.10)'
      : 'none';
  const highlightStroke = isSelected
    ? COLORS.ui.accent
    : isHovered
      ? 'rgba(99,102,241,0.50)'
      : 'none';
  const highlightStrokeWidth = isSelected ? '1.5' : isHovered ? '0.8' : '0';

  return (
    <g
      data-fdi={fdi}
      transform={paths.groupTransform}
      style={{ cursor: 'pointer' }}
      opacity={groupOpacity}
      onClick={(e) => {
        e.stopPropagation();
        onToothClick(fdi, e);
      }}
      onMouseMove={(e) => onToothHover(fdi, e)}
      onMouseLeave={onToothLeave}
    >
      {/* Inner group for hover scale effect — scales from tooth center */}
      <g
        style={{
          transformBox: 'fill-box',
          transformOrigin: 'center',
          transform: isHovered ? 'scale(1.12)' : 'scale(1)',
          filter: isHovered
            ? 'drop-shadow(0 0 3px rgba(99,102,241,0.5)) drop-shadow(0 0 6px rgba(99,102,241,0.25))'
            : isSelected
              ? 'drop-shadow(0 0 4px rgba(99,102,241,0.6)) drop-shadow(0 0 8px rgba(99,102,241,0.3))'
              : 'none',
          transition: 'transform 0.15s ease, filter 0.15s ease',
        }}
      >
        {/* Selection/hover background glow — use implant path when implant is active */}
        {(isSelected || isHovered) &&
          (() => {
            const hlPath = hasImplant ? paths.conditionImplant : paths.outline;
            return hlPath ? (
              <path
                d={hlPath.d}
                transform={hlPath.transform || undefined}
                fill={highlightFill}
                fillRule="evenodd"
                stroke={highlightStroke}
                strokeWidth={highlightStrokeWidth}
                strokeLinejoin="round"
                style={{
                  pointerEvents: 'none',
                  transition: 'fill 0.15s, stroke 0.15s, stroke-width 0.15s',
                }}
              />
            ) : null;
          })()}

        {/* Root - hide if implant */}
        {!hasImplant && paths.root && (
          <path
            d={paths.root.d}
            transform={paths.root.transform || undefined}
            fill={paths.root.fill || '#fff6d5'}
            fillRule="evenodd"
            opacity={isBridgePontic ? 0.3 : 1}
          />
        )}

        {/* Crown - hide if implant */}
        {!hasImplant && paths.crown && (
          <path
            d={paths.crown.d}
            transform={paths.crown.transform || undefined}
            fill={paths.crown.fill || '#ffffff'}
            fillRule="evenodd"
          />
        )}

        {/* Condition: Filling */}
        {hasFilling && !isMissing && paths.conditionFilling && (
          <path
            d={paths.conditionFilling.d}
            transform={paths.conditionFilling.transform || undefined}
            fill={fillColor(hasFilling)}
            fillRule="evenodd"
            fillOpacity={0.65}
            stroke={fillColor(hasFilling)}
            strokeWidth="0.3"
          />
        )}

        {/* Condition: Root Canal */}
        {hasRootCanal && !isMissing && paths.conditionRootCanal && (
          <path
            d={paths.conditionRootCanal.d}
            transform={paths.conditionRootCanal.transform || undefined}
            fill={fillColor(hasRootCanal)}
            fillRule="evenodd"
            fillOpacity={0.65}
            stroke={fillColor(hasRootCanal)}
            strokeWidth="0.3"
          />
        )}

        {/* Condition: Crown — swap pattern URL to green variant when completed */}
        {hasCrown && !isMissing && paths.conditionCrown && (
          <path
            d={paths.conditionCrown.d}
            transform={paths.conditionCrown.transform || undefined}
            fill={
              hasCrown.status === 'completed'
                ? paths.conditionCrown.fill
                  ? paths.conditionCrown.fill.replace(/url\(#(pattern\d+)\)/, 'url(#$1c)')
                  : COLORS.completed
                : paths.conditionCrown.fill || COLORS.incomplete
            }
            fillRule="evenodd"
            fillOpacity={0.65}
            stroke={hasCrown.status === 'completed' ? COLORS.completed : COLORS.incomplete}
            strokeWidth="0.3"
          />
        )}

        {/* Bridge Abutment — same pattern swap logic */}
        {isBridgeAbutment && !isMissing && paths.conditionCrown && (
          <path
            d={paths.conditionCrown.d}
            transform={paths.conditionCrown.transform || undefined}
            fill={
              bridgeCond?.status === 'completed'
                ? paths.conditionCrown.fill
                  ? paths.conditionCrown.fill.replace(/url\(#(pattern\d+)\)/, 'url(#$1c)')
                  : COLORS.completed
                : paths.conditionCrown.fill || COLORS.incomplete
            }
            fillRule="evenodd"
            fillOpacity={0.65}
            stroke={bridgeCond?.status === 'completed' ? COLORS.completed : COLORS.incomplete}
            strokeWidth="0.3"
          />
        )}

        {/* Condition: Implant */}
        {hasImplant && !isMissing && paths.conditionImplant && (
          <path
            d={paths.conditionImplant.d}
            transform={paths.conditionImplant.transform || undefined}
            fill={fillColor(conditions.find((c) => c.id === 'implant'))}
            fillRule="evenodd"
            fillOpacity={0.65}
            stroke={fillColor(conditions.find((c) => c.id === 'implant'))}
            strokeWidth="0.3"
          />
        )}

        {/* Condition: Extraction — color tint + dashed stroke */}
        {hasExtraction &&
          paths.outline &&
          (() => {
            const extColor = hasExtraction.status === 'completed' ? COLORS.completed : '#991B1B';
            return (
              <g style={{ pointerEvents: 'none' }}>
                <path
                  d={paths.outline.d}
                  transform={paths.outline.transform || undefined}
                  fill={extColor}
                  fillRule="evenodd"
                  fillOpacity={0.35}
                />
                <path
                  d={paths.outline.d}
                  transform={paths.outline.transform || undefined}
                  fill="none"
                  fillRule="evenodd"
                  stroke={extColor}
                  strokeWidth={paths.outline.transform ? '4' : '1.2'}
                  strokeDasharray={paths.outline.transform ? '6,4' : '2,1.5'}
                  strokeLinejoin="round"
                  opacity={0.8}
                />
              </g>
            );
          })()}

        {/* Outline — rendered last so tooth borders sit on top of conditions */}
        {!hasImplant && paths.outline && (
          <path
            d={paths.outline.d}
            transform={paths.outline.transform || undefined}
            fill="#1a1a1a"
            fillRule="evenodd"
          />
        )}
      </g>
    </g>
  );
});

// ============================================================================
// ConditionPopover
// ============================================================================

function ConditionPopover({
  open,
  anchorPosition,
  selectedTooth,
  toothData,
  onClose,
  onDirectApply,
  onClearAll,
  onStatusChange,
}) {
  const conditions = toothData?.conditions || [];

  return (
    <Popover
      open={open}
      anchorReference="anchorPosition"
      anchorPosition={anchorPosition}
      onClose={onClose}
      transformOrigin={{
        vertical: selectedTooth && selectedTooth >= 31 ? 'bottom' : 'top',
        horizontal: 'center',
      }}
      slotProps={{
        paper: {
          sx: {
            borderRadius: 3,
            p: 2,
            boxShadow: '0 12px 48px rgba(0,0,0,0.15)',
            minWidth: 280,
            maxWidth: 340,
          },
        },
      }}
    >
      {/* Selected tooth info */}
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1.5,
          mb: 1.5,
          pb: 1.5,
          borderBottom: `1px solid ${COLORS.ui.borderLight}`,
        }}
      >
        <Box
          sx={{
            px: 2,
            py: 0.75,
            background: `linear-gradient(135deg, ${COLORS.ui.accent}, ${COLORS.ui.accentDark})`,
            borderRadius: 2,
            boxShadow: `0 4px 14px ${COLORS.ui.accentGlow}`,
          }}
        >
          <span style={{ fontSize: 18, fontWeight: 800, color: 'white' }}>#{selectedTooth}</span>
        </Box>
        <Box>
          <div style={{ fontSize: 13, fontWeight: 600, color: COLORS.ui.text }}>
            {TOOTH_NAMES[selectedTooth] || `Tooth ${selectedTooth}`}
          </div>
          <div style={{ fontSize: 11, color: COLORS.ui.textSecondary }}>
            {conditions.length === 0 ? 'Healthy' : `${conditions.length} condition(s)`}
          </div>
        </Box>
      </Box>

      {/* Condition buttons */}
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
        {CONDITIONS.map((cond) => {
          const existingCond = conditions.find((c) => c.id === cond.id);
          const toothHasIt = !!existingCond;

          return (
            <Box
              key={cond.id}
              component="button"
              aria-label={`${cond.label} condition${cond.shortcut ? ` (${cond.shortcut})` : ''}`}
              aria-pressed={toothHasIt}
              onClick={(e) => {
                if (cond.id === 'healthy') {
                  onClearAll();
                } else {
                  onDirectApply(cond.id, e.currentTarget);
                }
              }}
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 0.75,
                px: 1.5,
                py: 1,
                background: toothHasIt ? `${cond.color}15` : COLORS.ui.bgAlt,
                border: `2px solid ${toothHasIt ? cond.color : 'transparent'}`,
                borderRadius: 2,
                cursor: 'pointer',
                outline: 'none',
                transition: 'all 0.2s',
                '&:hover': {
                  background: `${cond.color}18`,
                  borderColor: `${cond.color}80`,
                  transform: 'translateY(-1px)',
                  boxShadow: `0 4px 12px ${cond.color}20`,
                },
              }}
            >
              <ConditionIcon cond={cond} size={15} />
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 600,
                  color: toothHasIt ? cond.color : COLORS.ui.text,
                }}
              >
                {cond.label}
              </span>
              {toothHasIt && (
                <Box
                  sx={{
                    width: 8,
                    height: 8,
                    borderRadius: '50%',
                    ml: 0.5,
                    background:
                      existingCond.status === 'completed' ? COLORS.completed : COLORS.incomplete,
                  }}
                />
              )}
            </Box>
          );
        })}
      </Box>

      {/* Applied conditions with clickable status toggle */}
      {conditions.length > 0 && (
        <Box sx={{ mt: 1.5, pt: 1.5, borderTop: `1px solid ${COLORS.ui.borderLight}` }}>
          <div
            style={{
              fontSize: 11,
              fontWeight: 600,
              color: COLORS.ui.textSecondary,
              marginBottom: 8,
            }}
          >
            Applied Conditions — click to toggle status:
          </div>
          <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap' }}>
            {conditions.map((c) => {
              const cond = getCondition(c.id);
              const isComplete = c.status === 'completed';
              const statusColor = isComplete ? COLORS.completed : COLORS.incomplete;
              return (
                <Box
                  key={c.id}
                  component="button"
                  onClick={() => onStatusChange(c.id, isComplete ? 'incomplete' : 'completed')}
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 0.75,
                    px: 1.5,
                    py: 0.75,
                    border: `2px solid ${statusColor}60`,
                    borderRadius: 2,
                    background: `${statusColor}10`,
                    cursor: 'pointer',
                    outline: 'none',
                    transition: 'all 0.15s',
                    '&:hover': { background: `${statusColor}20`, borderColor: statusColor },
                  }}
                >
                  <ConditionIcon cond={cond} size={13} />
                  <span style={{ fontSize: 12, fontWeight: 600, color: COLORS.ui.text }}>
                    {cond?.label}
                  </span>
                  <Box
                    sx={{
                      px: 1,
                      py: 0.25,
                      borderRadius: 1,
                      ml: 0.5,
                      background: `${statusColor}18`,
                      color: statusColor,
                      fontSize: 10,
                      fontWeight: 700,
                    }}
                  >
                    {isComplete ? '✓ Done' : '○ Needs'}
                  </Box>
                </Box>
              );
            })}
          </Box>
        </Box>
      )}
    </Popover>
  );
}

// ============================================================================
// ToothTooltip
// ============================================================================

function ToothTooltip({ fdi, toothData, position, toothTreatments }) {
  if (!fdi) return null;
  const conditions = toothData?.conditions || [];
  const STATUS_COLORS = {
    pending: '#6366F1',
    in_progress: '#F59E0B',
    completed: '#22C55E',
    cancelled: '#94A3B8',
  };
  const placement = position.placement || 'above';

  const shownTreatments = toothTreatments.slice(0, 3);
  const extraCount = toothTreatments.length - 3;

  return (
    <div
      style={{
        position: 'fixed',
        left: position.x,
        top: position.y,
        transform: placement === 'above' ? 'translate(-50%, -100%)' : 'translate(-50%, 0%)',
        zIndex: 1000,
        pointerEvents: 'none',
      }}
    >
      <div
        style={{
          position: 'relative',
          // A raw style attribute, so this has to be a real colour: MUI only
          // resolves a palette path inside sx, and as plain CSS it meant
          // nothing, leaving this tooltip with no background at all.
          background: COLORS.ui.bg,
          borderRadius: 10,
          padding: '10px 14px',
          boxShadow: '0 10px 40px rgba(0,0,0,0.15), 0 0 1px rgba(0,0,0,0.1)',
          minWidth: 180,
          maxWidth: 260,
          animation:
            placement === 'above' ? 'fadeInDown 200ms ease-out' : 'fadeInUp 200ms ease-out',
        }}
      >
        <div style={{ fontWeight: 700, fontSize: 13, color: COLORS.ui.text, marginBottom: 2 }}>
          Tooth #{fdi}
        </div>
        <div style={{ fontSize: 11, color: COLORS.ui.textSecondary, marginBottom: 6 }}>
          {TOOTH_NAMES[fdi] || `Tooth ${fdi}`}
        </div>
        {conditions.length > 0 ? (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 3 }}>
            {conditions.map((c, i) => {
              const cond = getCondition(c.id);
              const color = c.status === 'completed' ? COLORS.completed : COLORS.incomplete;
              return (
                <span
                  key={i}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 3,
                    padding: '2px 7px',
                    borderRadius: 5,
                    background: `${color}15`,
                    color,
                    fontSize: 10,
                    fontWeight: 600,
                  }}
                >
                  <ConditionIcon cond={cond} size={10} /> {cond?.label} ({c.status})
                </span>
              );
            })}
          </div>
        ) : (
          <span style={{ fontSize: 11, color: '#10B981' }}>Healthy</span>
        )}
        {/* Treatments section */}
        {toothTreatments.length > 0 && (
          <div
            style={{ borderTop: `1px solid ${COLORS.ui.borderLight}`, marginTop: 6, paddingTop: 6 }}
          >
            <div
              style={{
                fontSize: 10,
                fontWeight: 700,
                color: COLORS.ui.textSecondary,
                marginBottom: 4,
              }}
            >
              Treatments
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              {shownTreatments.map((t, i) => {
                const sColor = STATUS_COLORS[t.status] || COLORS.ui.textMuted;
                return (
                  <div
                    key={i}
                    style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 10 }}
                  >
                    <span
                      style={{
                        fontWeight: 600,
                        color: COLORS.ui.text,
                        flex: 1,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {t.procedure_name || t.phase_name || 'Treatment'}
                    </span>
                    <span
                      style={{
                        padding: '1px 5px',
                        borderRadius: 4,
                        background: `${sColor}18`,
                        color: sColor,
                        fontWeight: 700,
                        fontSize: 9,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {t.status}
                    </span>
                    {t.cost != null && (
                      <span
                        style={{
                          color: COLORS.ui.textMuted,
                          fontWeight: 600,
                          fontSize: 9,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {currencySymbol()}
                        {Number(t.cost).toLocaleString()}
                      </span>
                    )}
                  </div>
                );
              })}
              {extraCount > 0 && (
                <span style={{ fontSize: 9, color: COLORS.ui.textMuted, fontWeight: 600 }}>
                  +{extraCount} more
                </span>
              )}
            </div>
          </div>
        )}
        {/* Arrow — bottom arrow for 'above' placement, top arrow for 'below' placement */}
        {placement === 'above' ? (
          <div
            style={{
              position: 'absolute',
              bottom: -5,
              left: '50%',
              transform: 'translateX(-50%)',
              width: 0,
              height: 0,
              borderLeft: '5px solid transparent',
              borderRight: '5px solid transparent',
              borderTop: '5px solid white',
            }}
          />
        ) : (
          <div
            style={{
              position: 'absolute',
              top: -5,
              left: '50%',
              transform: 'translateX(-50%)',
              width: 0,
              height: 0,
              borderLeft: '5px solid transparent',
              borderRight: '5px solid transparent',
              borderBottom: '5px solid white',
            }}
          />
        )}
      </div>
    </div>
  );
}

// ============================================================================
// BridgeRoleMenu
// ============================================================================

function BridgeRoleMenu({ anchorEl, onClose, onSelect }) {
  return (
    <Popover
      open={Boolean(anchorEl)}
      anchorEl={anchorEl}
      onClose={onClose}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      transformOrigin={{ vertical: 'top', horizontal: 'center' }}
      slotProps={{
        paper: { sx: { borderRadius: 2, p: 1, boxShadow: '0 8px 32px rgba(0,0,0,0.12)' } },
      }}
    >
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5, minWidth: 140 }}>
        <Box
          component="button"
          onClick={() => onSelect('abutment')}
          sx={{
            px: 2,
            py: 1,
            background: 'none',
            border: 'none',
            cursor: 'pointer',
            borderRadius: 1.5,
            textAlign: 'left',
            fontSize: 13,
            fontWeight: 600,
            color: COLORS.ui.text,
            '&:hover': { background: COLORS.ui.bgHover },
          }}
        >
          Abutment (support)
        </Box>
        <Box
          component="button"
          onClick={() => onSelect('pontic')}
          sx={{
            px: 2,
            py: 1,
            background: 'none',
            border: 'none',
            cursor: 'pointer',
            borderRadius: 1.5,
            textAlign: 'left',
            fontSize: 13,
            fontWeight: 600,
            color: COLORS.ui.text,
            '&:hover': { background: COLORS.ui.bgHover },
          }}
        >
          Pontic (replacement)
        </Box>
      </Box>
    </Popover>
  );
}

// ============================================================================
// MAIN DentalChart Component
// ============================================================================

function DentalChart({ patientId }) {
  const [teethData, setTeethData] = useState({});
  const [selectedTooth, setSelectedTooth] = useState(null);
  const [loading, setLoading] = useState(true);
  const [hasChanges, setHasChanges] = useState(false);
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' });
  const [history, setHistory] = useState([]);
  const [hoveredTooth, setHoveredTooth] = useState(null);
  const [bridgeAnchor, setBridgeAnchor] = useState(null);
  const [pendingBridgeTooth, setPendingBridgeTooth] = useState(null);
  const [treatments, setTreatments] = useState([]);
  const [conditionAnchorPos, setConditionAnchorPos] = useState(null);
  const svgRef = useRef(null);
  const tooltipPosRef = useRef({ x: 0, y: 0 });
  const tooltipTimerRef = useRef(null);
  const hoveredFdiRef = useRef(null);
  const bridgeBtnRef = useRef(null);

  // ---- Data Loading ----
  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const [data, treatmentData] = await Promise.all([
          getDentalChartAsync(patientId),
          getTreatmentPlansAsync(patientId).catch(() => []),
        ]);
        setTreatments(treatmentData || []);
        if (data && Object.keys(data).length > 0) {
          const converted = {};
          Object.entries(data).forEach(([tooth, d]) => {
            if (d.conditions && Array.isArray(d.conditions)) {
              const migratedConditions = d.conditions.map((c) => ({
                id: c.id,
                status:
                  c.status === 'needs'
                    ? 'incomplete'
                    : c.status === 'done'
                      ? 'completed'
                      : c.status || 'incomplete',
              }));
              converted[tooth] = {
                conditions: migratedConditions,
                bridgeRole: d.bridgeRole || null,
                notes: d.notes || '',
              };
            } else if (d.condition && d.condition !== 'healthy') {
              const status = d.status === 'done' ? 'completed' : 'incomplete';
              converted[tooth] = {
                conditions: [{ id: d.condition, status }],
                bridgeRole: null,
                notes: d.notes || '',
              };
            }
          });
          setTeethData(converted);
        }
      } catch (e) {
        console.warn('Failed to load dental chart:', e);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [patientId]);

  // ---- Tooth-to-Treatments lookup ----
  const toothTreatments = useMemo(() => {
    const map = {};
    treatments.forEach((t) => {
      if (!t.teeth) return;
      t.teeth
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .forEach((fdi) => {
          if (!map[fdi]) map[fdi] = [];
          map[fdi].push(t);
        });
    });
    return map;
  }, [treatments]);

  // ---- Auto-save with debounce ----
  useEffect(() => {
    if (loading || !hasChanges) return;
    const t = setTimeout(() => {
      const saveData = {};
      Object.entries(teethData).forEach(([tooth, d]) => {
        if (d.conditions?.length > 0 || d.bridgeRole || d.notes) {
          saveData[tooth] = {
            conditions: d.conditions.map((c) => ({
              id: c.id,
              status:
                c.status === 'incomplete' ? 'needs' : c.status === 'completed' ? 'done' : c.status,
            })),
            bridgeRole: d.bridgeRole || null,
            surfaces: {},
            notes: d.notes || '',
          };
        }
      });
      upsertDentalChart(patientId, saveData);
      setHasChanges(false);
    }, 500);
    return () => clearTimeout(t);
  }, [teethData, patientId, hasChanges, loading]);

  // ---- History / Undo ----
  const saveHistory = useCallback(() => {
    setHistory((prev) => [...prev.slice(-19), JSON.stringify(teethData)]);
  }, [teethData]);

  const handleUndo = useCallback(() => {
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    setTeethData(JSON.parse(prev));
    setHistory((h) => h.slice(0, -1));
    setHasChanges(true);
    setSnackbar({ open: true, message: 'Undone', severity: 'info' });
  }, [history]);

  // ---- Tooth Click (selection only - no paint mode) ----
  const handleToothClick = useCallback(
    (fdi, e) => {
      if (selectedTooth === fdi) {
        setSelectedTooth(null);
        setConditionAnchorPos(null);
      } else {
        setSelectedTooth(fdi);
        const rect = e.currentTarget.getBoundingClientRect();
        const isLowerJaw = fdi >= 31;
        setConditionAnchorPos({
          top: isLowerJaw ? rect.top : rect.bottom,
          left: rect.left + rect.width / 2,
        });
      }
    },
    [selectedTooth]
  );

  // ---- Direct condition apply (click condition button while tooth is selected) ----
  const handleDirectConditionApply = useCallback(
    (condId, anchorEl) => {
      if (!selectedTooth) return;
      if (condId === 'bridge') {
        setPendingBridgeTooth(selectedTooth);
        setBridgeAnchor(anchorEl || bridgeBtnRef.current || svgRef.current);
        return;
      }

      saveHistory();
      setTeethData((prev) => {
        const current = prev[selectedTooth] || emptyTooth();
        let conditions = [...(current.conditions || [])];
        const idx = conditions.findIndex((c) => c.id === condId);

        if (idx >= 0) {
          // Toggle off
          conditions = conditions.filter((c) => c.id !== condId);
        } else if (EXCLUSIVE_CONDITIONS.includes(condId)) {
          // Exclusive conditions replace everything (clear bridge role too)
          conditions = [{ id: condId, status: 'incomplete' }];
          return { ...prev, [selectedTooth]: { ...current, conditions, bridgeRole: null } };
        } else {
          // Regular conditions: strip any exclusive conditions first
          conditions = conditions.filter((c) => !EXCLUSIVE_CONDITIONS.includes(c.id));
          conditions.push({ id: condId, status: 'incomplete' });
        }
        return { ...prev, [selectedTooth]: { ...current, conditions } };
      });
      setHasChanges(true);

      const cond = getCondition(condId);
      setSnackbar({
        open: true,
        message: `${cond?.icon} ${cond?.label} applied to #${selectedTooth}`,
        severity: 'success',
      });
    },
    [selectedTooth, saveHistory]
  );

  // ---- Status change (toggle incomplete/completed on a specific condition) ----
  const handleStatusChange = useCallback(
    (condId, newStatus) => {
      if (!selectedTooth) return;
      saveHistory();
      setTeethData((prev) => {
        const current = prev[selectedTooth] || emptyTooth();
        const conditions = current.conditions.map((c) =>
          c.id === condId ? { ...c, status: newStatus } : c
        );
        return { ...prev, [selectedTooth]: { ...current, conditions } };
      });
      setHasChanges(true);
      const cond = getCondition(condId);
      setSnackbar({
        open: true,
        message: `${cond?.label || condId} on #${selectedTooth}: ${newStatus}`,
        severity: 'success',
      });
    },
    [selectedTooth, saveHistory]
  );

  // ---- Bridge role selection ----
  const handleBridgeRoleSelect = useCallback(
    (role) => {
      if (!pendingBridgeTooth) return;
      const fdi = pendingBridgeTooth;
      saveHistory();
      setTeethData((prev) => {
        const current = prev[fdi] || emptyTooth();
        let conditions = [...(current.conditions || [])];
        const idx = conditions.findIndex((c) => c.id === 'bridge');
        if (idx >= 0) {
          conditions[idx] = { id: 'bridge', status: 'incomplete' };
        } else {
          conditions = conditions.filter((c) => c.id !== 'missing');
          conditions.push({ id: 'bridge', status: 'incomplete' });
        }
        return { ...prev, [fdi]: { ...current, conditions, bridgeRole: role } };
      });
      setHasChanges(true);
      setSelectedTooth(fdi);
      setBridgeAnchor(null);
      setPendingBridgeTooth(null);
    },
    [pendingBridgeTooth, saveHistory]
  );

  // ---- Clear all conditions ----
  const handleClearAll = useCallback(() => {
    if (!selectedTooth) return;
    saveHistory();
    setTeethData((prev) => ({ ...prev, [selectedTooth]: emptyTooth() }));
    setHasChanges(true);
    setSnackbar({ open: true, message: `#${selectedTooth} marked healthy`, severity: 'success' });
  }, [selectedTooth, saveHistory]);

  // ---- Manual save ----
  const handleSave = useCallback(() => {
    const saveData = {};
    Object.entries(teethData).forEach(([tooth, d]) => {
      if (d.conditions?.length > 0 || d.bridgeRole || d.notes) {
        saveData[tooth] = {
          conditions: d.conditions.map((c) => ({
            id: c.id,
            status:
              c.status === 'incomplete' ? 'needs' : c.status === 'completed' ? 'done' : c.status,
          })),
          bridgeRole: d.bridgeRole || null,
          surfaces: {},
          notes: d.notes || '',
        };
      }
    });
    upsertDentalChart(patientId, saveData);
    setHasChanges(false);
    setSnackbar({ open: true, message: 'Chart saved!', severity: 'success' });
  }, [teethData, patientId]);

  // ---- Reset ----
  const handleReset = useCallback(() => {
    if (window.confirm('Reset entire chart? This cannot be undone.')) {
      saveHistory();
      setTeethData({});
      setSelectedTooth(null);
      setHasChanges(true);
      setSnackbar({ open: true, message: 'Chart reset', severity: 'info' });
    }
  }, [saveHistory]);

  // ---- Hover handlers (debounced tooltip, ref for position) ----
  // Uses onMouseMove for reliable clientX/clientY on SVG elements.
  // Position is captured on every move; tooltip show is debounced 200ms.
  const handleToothHover = useCallback((fdi, e) => {
    const tooltipWidth = 260;
    const tooltipHeight = 160;
    const gap = 12;
    const edgePadding = 8;

    const isLowerJaw = fdi >= 31;
    let x = e.clientX;
    let placement = isLowerJaw ? 'below' : 'above';
    let y;

    if (placement === 'above') {
      y = e.clientY - gap;
      if (y - tooltipHeight < edgePadding) {
        placement = 'below';
        y = e.clientY + gap;
      }
    } else {
      y = e.clientY + gap;
      if (y + tooltipHeight > window.innerHeight - edgePadding) {
        placement = 'above';
        y = e.clientY - gap;
      }
    }

    x = Math.max(
      tooltipWidth / 2 + edgePadding,
      Math.min(x, window.innerWidth - tooltipWidth / 2 - edgePadding)
    );

    tooltipPosRef.current = { x, y, placement };

    // Already tracking this tooth — skip re-debounce
    if (hoveredFdiRef.current === fdi) return;
    hoveredFdiRef.current = fdi;

    clearTimeout(tooltipTimerRef.current);
    tooltipTimerRef.current = setTimeout(() => {
      setHoveredTooth(fdi);
    }, 200);
  }, []);

  const handleToothLeave = useCallback(() => {
    hoveredFdiRef.current = null;
    clearTimeout(tooltipTimerRef.current);
    setHoveredTooth(null);
  }, []);

  // ---- Keyboard shortcuts ----
  useEffect(() => {
    const handler = (e) => {
      // Don't capture when typing in inputs
      if (
        e.target.tagName === 'INPUT' ||
        e.target.tagName === 'TEXTAREA' ||
        e.target.isContentEditable
      )
        return;

      const key = e.key.toLowerCase();

      if (key === 'escape') {
        setSelectedTooth(null);
        setConditionAnchorPos(null);
        return;
      }

      if (key === 'tab') {
        e.preventDefault();
        setSelectedTooth((prev) => {
          const idx = prev ? ALL_TEETH.indexOf(prev) : -1;
          let nextFdi;
          if (e.shiftKey) {
            nextFdi = ALL_TEETH[idx <= 0 ? ALL_TEETH.length - 1 : idx - 1];
          } else {
            nextFdi = ALL_TEETH[idx < 0 || idx >= ALL_TEETH.length - 1 ? 0 : idx + 1];
          }
          const toothEl = svgRef.current?.querySelector(`g[data-fdi="${nextFdi}"]`);
          if (toothEl) {
            const rect = toothEl.getBoundingClientRect();
            const isLowerJaw = nextFdi >= 31;
            setConditionAnchorPos({
              top: isLowerJaw ? rect.top : rect.bottom,
              left: rect.left + rect.width / 2,
            });
          }
          return nextFdi;
        });
        return;
      }

      if (!selectedTooth) return;

      const SHORTCUT_MAP = {
        h: 'healthy',
        f: 'filling',
        c: 'crown',
        m: 'missing',
        i: 'implant',
        e: 'extraction',
        r: 'rootCanal',
        b: 'bridge',
      };
      if (SHORTCUT_MAP[key]) {
        if (SHORTCUT_MAP[key] === 'healthy') {
          handleClearAll();
        } else {
          handleDirectConditionApply(SHORTCUT_MAP[key]);
        }
        return;
      }

      if (key === 's') {
        const current = teethData[selectedTooth];
        if (current?.conditions?.length > 0) {
          const firstCond = current.conditions[0];
          const newStatus = firstCond.status === 'completed' ? 'incomplete' : 'completed';
          current.conditions.forEach((c) => handleStatusChange(c.id, newStatus));
        }
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [selectedTooth, teethData, handleClearAll, handleDirectConditionApply, handleStatusChange]);

  // ---- Stats ----
  const stats = useMemo(() => {
    let affected = 0;
    const counts = {};
    Object.values(teethData).forEach((t) => {
      if (t.conditions?.length > 0) {
        affected++;
        t.conditions.forEach((c) => {
          counts[c.id] = (counts[c.id] || 0) + 1;
        });
      }
    });
    return { healthy: 32 - affected, affected, counts };
  }, [teethData]);

  if (loading) {
    return (
      <Box
        sx={{
          minHeight: 400,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: COLORS.ui.bgAlt,
          borderRadius: 4,
        }}
      >
        <span style={{ color: COLORS.ui.textSecondary }}>Loading dental chart...</span>
      </Box>
    );
  }

  return (
    <Box sx={{ background: 'background.paper', borderRadius: 4, p: 3 }}>
      {/* Header */}
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
        <Box>
          <Box
            component="h2"
            sx={{
              fontSize: '1.4rem',
              fontWeight: 800,
              color: COLORS.ui.text,
              m: 0,
              display: 'flex',
              alignItems: 'center',
              gap: 1,
            }}
          >
            Dental Chart
          </Box>
          <Box sx={{ fontSize: 12, color: COLORS.ui.textSecondary, mt: 0.5 }}>
            Click a tooth, then pick a condition to apply
          </Box>
        </Box>
        <Box sx={{ display: 'flex', gap: 0.5, alignItems: 'center' }}>
          <Tooltip title="Undo">
            <span>
              <IconButton
                size="small"
                onClick={handleUndo}
                disabled={history.length === 0}
                sx={{ color: COLORS.ui.textSecondary }}
              >
                <UndoIcon fontSize="small" />
              </IconButton>
            </span>
          </Tooltip>
          <Tooltip title="Save">
            <IconButton size="small" onClick={handleSave} sx={{ color: COLORS.ui.textSecondary }}>
              <SaveIcon fontSize="small" />
            </IconButton>
          </Tooltip>
          <Tooltip title="Print">
            <IconButton
              size="small"
              onClick={() => window.print()}
              sx={{ color: COLORS.ui.textSecondary }}
            >
              <PrintIcon fontSize="small" />
            </IconButton>
          </Tooltip>
          <Tooltip title="Reset">
            <IconButton size="small" onClick={handleReset} sx={{ color: '#EF4444' }}>
              <RestartAltIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        </Box>
      </Box>

      {/* Stats */}
      <Box sx={{ display: 'flex', gap: 1, mb: 2, flexWrap: 'wrap' }}>
        <Chip
          label={`${stats.healthy} Healthy`}
          size="small"
          sx={{ bgcolor: '#10B98118', color: '#10B981', fontWeight: 700 }}
        />
        {stats.affected > 0 && (
          <Chip
            label={`${stats.affected} Affected`}
            size="small"
            sx={{ bgcolor: '#EF444418', color: '#EF4444', fontWeight: 700 }}
          />
        )}
        {Object.entries(stats.counts)
          .slice(0, 5)
          .map(([id, count]) => {
            const c = getCondition(id);
            return (
              <Chip
                key={id}
                label={`${count} ${c?.label || id}`}
                size="small"
                sx={{ bgcolor: COLORS.ui.bgAlt, fontWeight: 600, fontSize: 11 }}
              />
            );
          })}
      </Box>

      {/* SVG Dental Chart */}
      <Box
        sx={{
          background: 'linear-gradient(180deg, #FAFBFC 0%, #F1F5F9 100%)',
          borderRadius: 3,
          p: 1,
          border: `1px solid ${COLORS.ui.border}`,
          display: 'flex',
          justifyContent: 'center',
        }}
      >
        <svg
          ref={svgRef}
          viewBox="6 24 568 200"
          width="100%"
          preserveAspectRatio="xMidYMid meet"
          role="img"
          onClick={() => {
            setSelectedTooth(null);
            setConditionAnchorPos(null);
          }}
        >
          <defs
            dangerouslySetInnerHTML={{
              __html: SVG_DEFS.replace(/<\/?defs[^>]*>/g, '') + COMPLETED_CROWN_DEFS,
            }}
          />

          {/* Midline */}
          <line
            x1="290"
            y1="30"
            x2="290"
            y2="218"
            stroke={COLORS.ui.border}
            strokeWidth="0.3"
            strokeDasharray="2,2"
            opacity="0.35"
          />

          {/* Right / Left side labels — symmetric at x=14 and x=566 */}
          <text
            x="14"
            y="124"
            textAnchor="middle"
            fontSize="4.5"
            fontWeight="700"
            fontFamily="system-ui, sans-serif"
            fill={COLORS.ui.textMuted}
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
            fill={COLORS.ui.textMuted}
            letterSpacing="1"
            transform="rotate(90, 566, 124)"
          >
            LEFT
          </text>

          {/* Horizontal compression — scale x by 0.94 centered at midline x=290 */}
          <g transform="translate(17.4, 0) scale(0.94, 1)">
            {/* ── Upper Jaw ── */}
            <text
              x="290"
              y="34"
              textAnchor="middle"
              fontSize="4"
              fontWeight="700"
              fontFamily="system-ui, sans-serif"
              fill={COLORS.ui.textMuted}
              letterSpacing="2"
              style={{ textTransform: 'uppercase' }}
            >
              Upper Jaw
            </text>
            <g transform="translate(0, 35)">
              {ALL_TEETH.filter((fdi) => fdi >= 11 && fdi <= 28).map((fdi) => (
                <ToothElement
                  key={fdi}
                  fdi={fdi}
                  toothData={teethData[fdi]}
                  isSelected={selectedTooth === fdi}
                  isHovered={hoveredTooth === fdi}
                  onToothClick={handleToothClick}
                  onToothHover={handleToothHover}
                  onToothLeave={handleToothLeave}
                />
              ))}
            </g>

            {/* ── Lower Jaw ── */}
            <text
              x="290"
              y="218"
              textAnchor="middle"
              fontSize="4"
              fontWeight="700"
              fontFamily="system-ui, sans-serif"
              fill={COLORS.ui.textMuted}
              letterSpacing="2"
              style={{ textTransform: 'uppercase' }}
            >
              Lower Jaw
            </text>
            <g>
              {ALL_TEETH.filter((fdi) => fdi >= 31 && fdi <= 48).map((fdi) => (
                <ToothElement
                  key={fdi}
                  fdi={fdi}
                  toothData={teethData[fdi]}
                  isSelected={selectedTooth === fdi}
                  isHovered={hoveredTooth === fdi}
                  onToothClick={handleToothClick}
                  onToothHover={handleToothHover}
                  onToothLeave={handleToothLeave}
                />
              ))}
            </g>
          </g>
        </svg>
      </Box>

      {/* Condition Popover */}
      <ConditionPopover
        open={Boolean(selectedTooth && conditionAnchorPos)}
        anchorPosition={conditionAnchorPos}
        selectedTooth={selectedTooth}
        toothData={teethData[selectedTooth]}
        onClose={() => {
          setSelectedTooth(null);
          setConditionAnchorPos(null);
        }}
        onDirectApply={handleDirectConditionApply}
        onClearAll={handleClearAll}
        onStatusChange={handleStatusChange}
      />

      {/* Tooltip */}
      {hoveredTooth && (
        <ToothTooltip
          fdi={hoveredTooth}
          toothData={teethData[hoveredTooth]}
          position={tooltipPosRef.current}
          toothTreatments={toothTreatments[hoveredTooth] || []}
        />
      )}

      {/* Bridge Role Menu */}
      <BridgeRoleMenu
        anchorEl={bridgeAnchor}
        onClose={() => {
          setBridgeAnchor(null);
          setPendingBridgeTooth(null);
        }}
        onSelect={handleBridgeRoleSelect}
      />

      {/* Snackbar */}
      <Snackbar
        open={snackbar.open}
        autoHideDuration={2000}
        onClose={() => setSnackbar({ ...snackbar, open: false })}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert
          severity={snackbar.severity}
          variant="filled"
          onClose={() => setSnackbar({ ...snackbar, open: false })}
          sx={{ borderRadius: 3, fontWeight: 600, boxShadow: '0 8px 32px rgba(0,0,0,0.2)' }}
        >
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}

export default DentalChart;
