import React, { useMemo } from 'react';
import { colors, conditions, getToothName } from './theme';

function SidePanel({
  selectedTooth,
  teethData,
  onConditionSelect,
  onSave,
  onExport,
  onPrint,
  onReset,
  viewMode,
  onViewModeChange
}) {
  const selectedToothData = useMemo(() => {
    if (!selectedTooth) return null;
    return teethData[selectedTooth] || { condition: 'healthy' };
  }, [selectedTooth, teethData]);

  const currentCondition = useMemo(() => {
    if (!selectedToothData) return null;
    return conditions.find(c => c.value === selectedToothData.condition) || conditions[0];
  }, [selectedToothData]);

  // Calculate statistics
  const statistics = useMemo(() => {
    const stats = {
      total: 32,
      healthy: 0,
      needsTreatment: 0,
      missing: 0
    };

    Object.values(teethData).forEach(tooth => {
      const cond = tooth?.condition || 'healthy';
      if (cond === 'healthy') stats.healthy++;
      else if (cond === 'missing') stats.missing++;
      else stats.needsTreatment++;
    });

    // Count teeth not in data as healthy
    const recordedCount = Object.keys(teethData).length;
    stats.healthy += (stats.total - recordedCount);

    return stats;
  }, [teethData]);

  // Styles
  const panelStyle = {
    width: '380px',
    background: colors.bgCard,
    borderRadius: '24px',
    padding: '2rem',
    border: `1px solid ${colors.border}`,
    boxShadow: '0 20px 60px rgba(0,0,0,0.3)',
    position: 'sticky',
    top: '2rem',
    display: 'flex',
    flexDirection: 'column',
    gap: '1.5rem',
    animation: 'fadeIn 0.8s ease-out 0.2s both'
  };

  const titleStyle = {
    fontFamily: "'Crimson Pro', serif",
    fontSize: '1.5rem',
    fontWeight: 700,
    color: colors.textPrimary,
    margin: 0
  };

  const sectionStyle = {
    background: colors.bgDark,
    padding: '1.5rem',
    borderRadius: '16px',
    border: `1px solid ${colors.border}`
  };

  const sectionTitleStyle = {
    fontSize: '1rem',
    fontWeight: 700,
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
    color: colors.textPrimary,
    marginBottom: '1rem',
    margin: 0
  };

  const conditionButtonStyle = (isActive, color) => ({
    display: 'flex',
    alignItems: 'center',
    gap: '0.8rem',
    padding: '1rem 1.2rem',
    background: colors.bgDark,
    border: `2px solid ${isActive ? color : colors.border}`,
    borderRadius: '12px',
    cursor: 'pointer',
    transition: 'all 0.3s ease',
    position: 'relative',
    overflow: 'hidden',
    width: '100%',
    textAlign: 'left'
  });

  const conditionIconStyle = (color) => ({
    width: '24px',
    height: '24px',
    borderRadius: '50%',
    background: color,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    color: 'white',
    fontSize: '12px',
    fontWeight: 700,
    flexShrink: 0
  });

  const statItemStyle = {
    display: 'flex',
    justifyContent: 'space-between',
    padding: '0.8rem 0',
    borderBottom: `1px solid ${colors.border}`
  };

  const buttonStyle = (isPrimary) => ({
    flex: 1,
    padding: '1rem',
    border: isPrimary ? `2px solid ${colors.accent}` : `2px solid ${colors.border}`,
    background: isPrimary
      ? `linear-gradient(135deg, ${colors.primaryLight}, ${colors.accent})`
      : colors.bgDark,
    borderRadius: '12px',
    color: colors.textPrimary,
    fontSize: '0.9rem',
    fontWeight: 700,
    cursor: 'pointer',
    transition: 'all 0.3s ease'
  });

  const toggleButtonStyle = (isActive) => ({
    flex: 1,
    padding: '0.75rem 1rem',
    background: isActive
      ? `linear-gradient(135deg, ${colors.primaryLight}, ${colors.accent})`
      : 'transparent',
    border: 'none',
    borderRadius: '8px',
    color: isActive ? 'white' : colors.textSecondary,
    fontSize: '0.85rem',
    fontWeight: 600,
    cursor: 'pointer',
    transition: 'all 0.3s ease',
    boxShadow: isActive ? `0 4px 12px ${colors.shadow}` : 'none'
  });

  return (
    <div style={panelStyle}>
      {/* Panel Title */}
      <h2 style={titleStyle}>Dental Chart</h2>

      {/* View Toggle */}
      <div style={{
        display: 'flex',
        gap: '0.5rem',
        background: colors.bgDark,
        padding: '0.5rem',
        borderRadius: '12px',
        border: `1px solid ${colors.border}`
      }}>
        <button
          style={toggleButtonStyle(viewMode === 'adult')}
          onClick={() => onViewModeChange('adult')}
        >
          Adult (Permanent)
        </button>
        <button
          style={toggleButtonStyle(viewMode === 'child')}
          onClick={() => onViewModeChange('child')}
        >
          Child (Deciduous)
        </button>
      </div>

      {/* Selected Tooth Info */}
      <div style={sectionStyle}>
        {selectedTooth ? (
          <>
            <p style={{
              fontSize: '1.25rem',
              fontWeight: 700,
              color: colors.accent,
              margin: '0 0 0.5rem 0'
            }}>
              Tooth #{selectedTooth}
            </p>
            <p style={{
              fontSize: '0.9rem',
              color: colors.textSecondary,
              margin: '0 0 0.75rem 0'
            }}>
              {getToothName(selectedTooth)}
            </p>
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem'
            }}>
              <span style={{ color: colors.textSecondary, fontSize: '0.85rem' }}>Status:</span>
              <span style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                padding: '0.3rem 0.75rem',
                background: `${currentCondition?.color}20`,
                borderRadius: '8px',
                color: currentCondition?.color,
                fontSize: '0.85rem',
                fontWeight: 600
              }}>
                <span style={{
                  width: '8px',
                  height: '8px',
                  borderRadius: '50%',
                  background: currentCondition?.color
                }} />
                {currentCondition?.label}
              </span>
            </div>
          </>
        ) : (
          <p style={{
            color: colors.textSecondary,
            margin: 0,
            textAlign: 'center',
            padding: '1rem 0'
          }}>
            Select a tooth to view details
          </p>
        )}
      </div>

      {/* Condition Menu */}
      <div>
        <h3 style={sectionTitleStyle}>Condition Menu</h3>
        <div style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '0.5rem',
          maxHeight: '300px',
          overflowY: 'auto'
        }}>
          {conditions.map((cond) => {
            const isActive = selectedToothData?.condition === cond.value;
            return (
              <button
                key={cond.value}
                style={conditionButtonStyle(isActive, cond.color)}
                onClick={() => selectedTooth && onConditionSelect(cond.value)}
                disabled={!selectedTooth}
                onMouseEnter={(e) => {
                  if (selectedTooth) {
                    e.currentTarget.style.borderColor = colors.accent;
                    e.currentTarget.style.background = colors.bgHover;
                    e.currentTarget.style.transform = 'translateX(4px)';
                  }
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.borderColor = isActive ? cond.color : colors.border;
                  e.currentTarget.style.background = colors.bgDark;
                  e.currentTarget.style.transform = 'none';
                }}
              >
                <span style={conditionIconStyle(cond.color)}>{cond.icon}</span>
                <span style={{
                  color: colors.textPrimary,
                  fontWeight: 700,
                  fontSize: '0.95rem'
                }}>
                  {cond.label}
                </span>
                {isActive && (
                  <span style={{
                    marginLeft: 'auto',
                    color: cond.color,
                    fontSize: '1.1rem'
                  }}>✓</span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Statistics */}
      <div style={sectionStyle}>
        <h3 style={{ ...sectionTitleStyle, marginBottom: '0.5rem' }}>Statistics</h3>
        <div>
          <div style={statItemStyle}>
            <span style={{ color: colors.textSecondary, fontSize: '0.9rem' }}>Total Teeth</span>
            <span style={{ color: colors.accent, fontSize: '1.1rem', fontWeight: 700 }}>{statistics.total}</span>
          </div>
          <div style={statItemStyle}>
            <span style={{ color: colors.textSecondary, fontSize: '0.9rem' }}>Healthy</span>
            <span style={{ color: colors.conditions.healthy, fontSize: '1.1rem', fontWeight: 700 }}>{statistics.healthy}</span>
          </div>
          <div style={statItemStyle}>
            <span style={{ color: colors.textSecondary, fontSize: '0.9rem' }}>Needs Treatment</span>
            <span style={{ color: colors.conditions.cavity, fontSize: '1.1rem', fontWeight: 700 }}>{statistics.needsTreatment}</span>
          </div>
          <div style={{ ...statItemStyle, borderBottom: 'none' }}>
            <span style={{ color: colors.textSecondary, fontSize: '0.9rem' }}>Missing</span>
            <span style={{ color: colors.textSecondary, fontSize: '1.1rem', fontWeight: 700 }}>{statistics.missing}</span>
          </div>
        </div>
      </div>

      {/* Action Buttons */}
      <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
        <button
          style={buttonStyle(true)}
          onClick={onSave}
          onMouseEnter={(e) => {
            e.currentTarget.style.transform = 'translateY(-2px) scale(1.02)';
            e.currentTarget.style.boxShadow = `0 8px 24px ${colors.shadow}`;
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.transform = 'none';
            e.currentTarget.style.boxShadow = 'none';
          }}
        >
          Save Chart
        </button>
        <button
          style={buttonStyle(false)}
          onClick={onExport}
          onMouseEnter={(e) => {
            e.currentTarget.style.background = colors.primaryLight;
            e.currentTarget.style.borderColor = colors.accent;
            e.currentTarget.style.transform = 'translateY(-2px)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = colors.bgDark;
            e.currentTarget.style.borderColor = colors.border;
            e.currentTarget.style.transform = 'none';
          }}
        >
          Export
        </button>
      </div>
      <div style={{ display: 'flex', gap: '1rem' }}>
        <button
          style={buttonStyle(false)}
          onClick={onPrint}
          onMouseEnter={(e) => {
            e.currentTarget.style.background = colors.primaryLight;
            e.currentTarget.style.borderColor = colors.accent;
            e.currentTarget.style.transform = 'translateY(-2px)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = colors.bgDark;
            e.currentTarget.style.borderColor = colors.border;
            e.currentTarget.style.transform = 'none';
          }}
        >
          Print
        </button>
        <button
          style={{
            ...buttonStyle(false),
            borderColor: colors.conditions.cavity + '60'
          }}
          onClick={onReset}
          onMouseEnter={(e) => {
            e.currentTarget.style.background = colors.conditions.cavity + '30';
            e.currentTarget.style.borderColor = colors.conditions.cavity;
            e.currentTarget.style.transform = 'translateY(-2px)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = colors.bgDark;
            e.currentTarget.style.borderColor = colors.conditions.cavity + '60';
            e.currentTarget.style.transform = 'none';
          }}
        >
          Reset
        </button>
      </div>

      {/* CSS Animation */}
      <style>{`
        @keyframes fadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
      `}</style>
    </div>
  );
}

export default SidePanel;
