import React, { useState, useCallback, useMemo, useRef } from 'react';
import { colors, getToothName, getConditionInfo } from './theme';
import ToothSVG from './ToothSVG';

// Tooth dimensions - responsive
const TOOTH_WIDTH = 56;
const TOOTH_HEIGHT = 82;

function Tooth({
  fdi,
  conditions: conditionsProp = ['healthy'], // Now supports array of conditions
  isSelected = false,
  onClick,
  animationDelay = 0,
  notes = '',
  treatments = [],
  showNumber = false,
  numberPosition = 'top',
}) {
  const [isHovered, setIsHovered] = useState(false);
  const [tooltipPosition, setTooltipPosition] = useState({ x: 0, y: 0 });
  const toothRef = useRef(null);

  // Normalize conditions to always be an array
  const conditions = useMemo(() => {
    if (Array.isArray(conditionsProp)) return conditionsProp;
    return [conditionsProp || 'healthy'];
  }, [conditionsProp]);

  // Get primary condition info for display
  const primaryCondition = conditions.find((c) => c !== 'healthy') || 'healthy';
  const conditionInfo = useMemo(() => getConditionInfo(primaryCondition), [primaryCondition]);
  const toothName = useMemo(() => getToothName(fdi), [fdi]);
  const isHealthy = conditions.length === 1 && conditions[0] === 'healthy';

  const handleClick = useCallback(
    (e) => {
      e.stopPropagation();
      if (onClick) onClick(fdi, e);
    },
    [onClick, fdi]
  );

  const handleMouseEnter = useCallback(() => {
    setIsHovered(true);
    if (toothRef.current) {
      const rect = toothRef.current.getBoundingClientRect();
      setTooltipPosition({
        x: rect.left + rect.width / 2,
        y: rect.top,
      });
    }
  }, []);

  const handleMouseLeave = useCallback(() => {
    setIsHovered(false);
  }, []);

  return (
    <>
      <div
        ref={toothRef}
        onClick={handleClick}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        style={{
          position: 'relative',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'flex-end',
          cursor: 'pointer',
          width: TOOTH_WIDTH,
          height: TOOTH_HEIGHT + 14,
          animation: `fadeInUp 0.4s ease-out ${animationDelay}s both`,
          zIndex: isHovered || isSelected ? 10 : 1,
        }}
      >
        {/* Tooth SVG - the SVG itself handles all interactions */}
        <ToothSVG
          fdi={fdi}
          conditions={conditions}
          isSelected={isSelected}
          isHovered={isHovered}
          width={TOOTH_WIDTH}
          height={TOOTH_HEIGHT}
        />

        {/* Tooth number */}
        <div
          style={{
            marginTop: '2px',
            fontSize: '0.6rem',
            fontWeight: isSelected ? 700 : 500,
            color: isSelected ? colors.accent : isHovered ? colors.primary : colors.textSecondary,
            transition: 'all 0.2s ease',
            opacity: isHovered || isSelected ? 1 : 0.5,
          }}
        >
          {fdi}
        </div>

        {/* Condition indicator dots - show multiple if needed */}
        {!isHealthy && (
          <div
            style={{
              position: 'absolute',
              bottom: '14px',
              left: '50%',
              transform: 'translateX(-50%)',
              display: 'flex',
              gap: '2px',
            }}
          >
            {conditions
              .filter((c) => c !== 'healthy')
              .slice(0, 3)
              .map((cond, i) => {
                const info = getConditionInfo(cond);
                return (
                  <div
                    key={cond}
                    style={{
                      width: isHovered ? '8px' : '6px',
                      height: isHovered ? '8px' : '6px',
                      borderRadius: '50%',
                      background: info.color,
                      border: '1.5px solid white',
                      boxShadow: `0 1px 4px ${info.color}60`,
                      transition: 'all 0.2s ease',
                    }}
                  />
                );
              })}
          </div>
        )}
      </div>

      {/* Tooltip */}
      {isHovered && (
        <ToothTooltip
          fdi={fdi}
          toothName={toothName}
          conditions={conditions}
          conditionInfo={conditionInfo}
          notes={notes}
          treatments={treatments}
          position={tooltipPosition}
        />
      )}

      <style>{`
        @keyframes fadeInUp {
          from { opacity: 0; transform: translateY(10px); }
          to { opacity: 1; transform: translateY(0); }
        }
      `}</style>
    </>
  );
}

// Tooltip Component
function ToothTooltip({ fdi, toothName, conditions, conditionInfo, notes, treatments, position }) {
  const tooltipWidth = 240;
  const padding = 12;

  let left = position.x - tooltipWidth / 2;
  let top = position.y - 130;

  if (left < padding) left = padding;
  if (left + tooltipWidth > window.innerWidth - padding) {
    left = window.innerWidth - tooltipWidth - padding;
  }
  if (top < padding) {
    top = position.y + 85;
  }

  return (
    <div
      style={{
        position: 'fixed',
        left,
        top,
        width: tooltipWidth,
        background: 'background.paper',
        borderRadius: '12px',
        border: `1px solid ${colors.border}`,
        boxShadow: '0 12px 40px rgba(0,0,0,0.12)',
        padding: '14px',
        zIndex: 9999,
        pointerEvents: 'none',
        animation: 'tooltipIn 0.15s ease-out',
      }}
    >
      <div style={{ marginBottom: '10px' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: '4px',
          }}
        >
          <span style={{ fontSize: '1rem', fontWeight: 700, color: colors.textPrimary }}>
            Tooth #{fdi}
          </span>
          <div
            style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', justifyContent: 'flex-end' }}
          >
            {conditions
              .filter((c) => c !== 'healthy' || conditions.length === 1)
              .map((cond) => {
                const info = getConditionInfo(cond);
                return (
                  <span
                    key={cond}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px',
                      padding: '2px 8px',
                      borderRadius: '6px',
                      background: `${info.color}15`,
                      color: info.color,
                      fontSize: '0.7rem',
                      fontWeight: 600,
                    }}
                  >
                    <span
                      style={{
                        width: '6px',
                        height: '6px',
                        borderRadius: '50%',
                        background: info.color,
                      }}
                    />
                    {info.label}
                  </span>
                );
              })}
          </div>
        </div>
        <div style={{ fontSize: '0.8rem', color: colors.textSecondary }}>{toothName}</div>
      </div>

      <div style={{ height: '1px', background: colors.border, margin: '10px 0' }} />

      <div style={{ fontSize: '0.75rem', color: colors.textSecondary }}>
        {treatments && treatments.length > 0 && (
          <div style={{ marginBottom: '8px' }}>
            <span
              style={{
                fontWeight: 600,
                color: colors.textPrimary,
                display: 'block',
                marginBottom: '6px',
              }}
            >
              Treatments:
            </span>
            <ul style={{ margin: 0, paddingLeft: '0', listStyle: 'none' }}>
              {treatments.slice(0, 4).map((treatment, index) => {
                const bulletColors = ['#05BFDB', '#FF6B6B', '#FFB545', '#9B59B6', '#10B981'];
                const bulletColor = bulletColors[index % bulletColors.length];
                return (
                  <li
                    key={index}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      marginBottom: '4px',
                      fontSize: '0.75rem',
                    }}
                  >
                    <span
                      style={{
                        width: '6px',
                        height: '6px',
                        borderRadius: '50%',
                        background: bulletColor,
                        flexShrink: 0,
                      }}
                    />
                    <span style={{ color: colors.textPrimary }}>{treatment}</span>
                  </li>
                );
              })}
              {treatments.length > 4 && (
                <li style={{ color: colors.textSecondary, fontSize: '0.7rem', marginLeft: '14px' }}>
                  +{treatments.length - 4} more
                </li>
              )}
            </ul>
          </div>
        )}
        {notes ? (
          <div>
            <span style={{ fontWeight: 600, color: colors.textPrimary }}>Notes: </span>
            {notes.length > 60 ? notes.substring(0, 60) + '...' : notes}
          </div>
        ) : (
          <div style={{ fontStyle: 'italic', opacity: 0.6 }}>Click to set condition</div>
        )}
      </div>

      <style>{`
        @keyframes tooltipIn {
          from { opacity: 0; transform: translateY(5px); }
          to { opacity: 1; transform: translateY(0); }
        }
      `}</style>
    </div>
  );
}

export default Tooth;
