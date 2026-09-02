import React, { useMemo } from 'react';
import { colors, conditions, getToothName, getConditionInfo } from './theme';

function ConditionBar({
  selectedTooth,
  teethData,
  onConditionSelect,
  viewMode,
  onViewModeChange
}) {
  const selectedToothData = useMemo(() => {
    if (!selectedTooth) return null;
    return teethData[selectedTooth] || { condition: 'healthy' };
  }, [selectedTooth, teethData]);

  const currentCondition = useMemo(() => {
    if (!selectedToothData) return null;
    return getConditionInfo(selectedToothData.condition);
  }, [selectedToothData]);

  // Calculate statistics
  const statistics = useMemo(() => {
    const total = viewMode === 'adult' ? 32 : 20;
    let healthy = 0;
    let needsTreatment = 0;
    let missing = 0;

    Object.values(teethData).forEach(tooth => {
      const cond = tooth?.condition || 'healthy';
      if (cond === 'healthy') healthy++;
      else if (cond === 'missing') missing++;
      else needsTreatment++;
    });

    // Count teeth not in data as healthy
    const recordedCount = Object.keys(teethData).length;
    healthy += (total - recordedCount);

    return { total, healthy, needsTreatment, missing };
  }, [teethData, viewMode]);

  const toggleButtonStyle = (isActive) => ({
    padding: '0.5rem 1rem',
    background: isActive
      ? `linear-gradient(135deg, ${colors.primaryLight}, ${colors.accent})`
      : 'transparent',
    border: 'none',
    borderRadius: '6px',
    color: isActive ? 'white' : colors.textSecondary,
    fontSize: '0.8rem',
    fontWeight: 600,
    cursor: 'pointer',
    transition: 'all 0.3s ease',
    boxShadow: isActive ? `0 2px 8px ${colors.shadow}` : 'none'
  });

  return (
    <div style={{
      background: colors.bgCard,
      borderRadius: '16px',
      padding: '1.25rem',
      border: `1px solid ${colors.border}`,
      marginTop: '1.5rem'
    }}>
      {/* Top Row: View Toggle + Selected Tooth Info + Stats */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: '1rem',
        gap: '1rem',
        flexWrap: 'wrap'
      }}>
        {/* View Toggle */}
        <div style={{
          display: 'flex',
          gap: '0.25rem',
          background: colors.bgDark,
          padding: '0.25rem',
          borderRadius: '8px',
          border: `1px solid ${colors.border}`
        }}>
          <button
            style={toggleButtonStyle(viewMode === 'adult')}
            onClick={() => onViewModeChange('adult')}
          >
            Adult (32)
          </button>
          <button
            style={toggleButtonStyle(viewMode === 'child')}
            onClick={() => onViewModeChange('child')}
          >
            Pediatric (20)
          </button>
        </div>

        {/* Selected Tooth Info */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '1rem',
          padding: '0.5rem 1rem',
          background: colors.bgDark,
          borderRadius: '8px',
          minWidth: '200px'
        }}>
          {selectedTooth ? (
            <>
              <div>
                <span style={{
                  fontSize: '1rem',
                  fontWeight: 700,
                  color: colors.accent
                }}>
                  Tooth #{selectedTooth}
                </span>
                <span style={{
                  fontSize: '0.75rem',
                  color: colors.textSecondary,
                  marginLeft: '0.5rem'
                }}>
                  {getToothName(selectedTooth)}
                </span>
              </div>
              <div style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
                padding: '0.25rem 0.6rem',
                background: `${currentCondition?.color}20`,
                borderRadius: '6px'
              }}>
                <span style={{
                  width: '8px',
                  height: '8px',
                  borderRadius: '50%',
                  background: currentCondition?.color
                }} />
                <span style={{
                  color: currentCondition?.color,
                  fontSize: '0.8rem',
                  fontWeight: 600
                }}>
                  {currentCondition?.label}
                </span>
              </div>
            </>
          ) : (
            <span style={{ color: colors.textSecondary, fontSize: '0.85rem' }}>
              Select a tooth to set condition
            </span>
          )}
        </div>

        {/* Statistics */}
        <div style={{
          display: 'flex',
          gap: '1.5rem',
          fontSize: '0.8rem'
        }}>
          <div style={{ textAlign: 'center' }}>
            <div style={{ color: colors.conditions.healthy, fontWeight: 700, fontSize: '1.1rem' }}>
              {statistics.healthy}
            </div>
            <div style={{ color: colors.textSecondary }}>Healthy</div>
          </div>
          <div style={{ textAlign: 'center' }}>
            <div style={{ color: colors.conditions.cavity, fontWeight: 700, fontSize: '1.1rem' }}>
              {statistics.needsTreatment}
            </div>
            <div style={{ color: colors.textSecondary }}>Treatment</div>
          </div>
          <div style={{ textAlign: 'center' }}>
            <div style={{ color: colors.textSecondary, fontWeight: 700, fontSize: '1.1rem' }}>
              {statistics.missing}
            </div>
            <div style={{ color: colors.textSecondary }}>Missing</div>
          </div>
        </div>
      </div>

      {/* Condition Buttons */}
      <div style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: '0.5rem',
        justifyContent: 'center'
      }}>
        {conditions.map((cond) => {
          const isActive = selectedToothData?.condition === cond.value;
          const isDisabled = !selectedTooth;

          return (
            <button
              key={cond.value}
              onClick={() => selectedTooth && onConditionSelect(cond.value)}
              disabled={isDisabled}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                padding: '0.6rem 1rem',
                background: isActive ? `${cond.color}20` : colors.bgDark,
                border: `2px solid ${isActive ? cond.color : colors.border}`,
                borderRadius: '8px',
                cursor: isDisabled ? 'not-allowed' : 'pointer',
                opacity: isDisabled ? 0.5 : 1,
                transition: 'all 0.2s ease',
                minWidth: '120px'
              }}
              onMouseEnter={(e) => {
                if (!isDisabled) {
                  e.currentTarget.style.borderColor = cond.color;
                  e.currentTarget.style.background = `${cond.color}10`;
                  e.currentTarget.style.transform = 'translateY(-2px)';
                }
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.borderColor = isActive ? cond.color : colors.border;
                e.currentTarget.style.background = isActive ? `${cond.color}20` : colors.bgDark;
                e.currentTarget.style.transform = 'none';
              }}
            >
              <span style={{
                width: '20px',
                height: '20px',
                borderRadius: '50%',
                background: cond.color,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'white',
                fontSize: '10px',
                fontWeight: 700,
                flexShrink: 0
              }}>
                {cond.icon}
              </span>
              <span style={{
                color: colors.textPrimary,
                fontWeight: 600,
                fontSize: '0.85rem',
                whiteSpace: 'nowrap'
              }}>
                {cond.label}
              </span>
              {/* Part indicator */}
              <span style={{
                fontSize: '0.65rem',
                color: colors.textSecondary,
                marginLeft: 'auto',
                padding: '0.1rem 0.3rem',
                background: colors.bgHover,
                borderRadius: '3px'
              }}>
                {cond.part === 'crown' ? 'C' : cond.part === 'root' ? 'R' : 'C+R'}
              </span>
              {isActive && (
                <span style={{ color: cond.color, fontSize: '1rem' }}>
                  ✓
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Legend */}
      <div style={{
        marginTop: '1rem',
        paddingTop: '0.75rem',
        borderTop: `1px solid ${colors.border}`,
        display: 'flex',
        justifyContent: 'center',
        gap: '1.5rem',
        fontSize: '0.7rem',
        color: colors.textSecondary
      }}>
        <span><strong>C</strong> = Crown only</span>
        <span><strong>R</strong> = Root only</span>
        <span><strong>C+R</strong> = Both parts</span>
      </div>
    </div>
  );
}

export default ConditionBar;
