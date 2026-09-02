import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { printHtml } from '../../utils/printHtml';
import Tooth from './Tooth';
import ConditionBar from './ConditionBar';
import { colors, adultTeeth, pediatricTeeth, conditions } from './theme';
import { getDentalChartAsync, upsertDentalChart } from '../../services/database';

function ModernDentalChart({ patientId }) {
  const [teethData, setTeethData] = useState({});
  const [selectedTooth, setSelectedTooth] = useState(null);
  const [viewMode, setViewMode] = useState('adult');
  const [isLoading, setIsLoading] = useState(true);
  const [hasChanges, setHasChanges] = useState(false);

  // Get current teeth configuration based on view mode
  const currentTeeth = useMemo(
    () => (viewMode === 'adult' ? adultTeeth : pediatricTeeth),
    [viewMode]
  );

  // Load dental chart data
  useEffect(() => {
    const loadChart = async () => {
      setIsLoading(true);
      try {
        const existing = await getDentalChartAsync(patientId);
        if (existing && Object.keys(existing).length > 0) {
          // Convert old status format to new condition format if needed
          const converted = {};
          Object.entries(existing).forEach(([tooth, data]) => {
            converted[tooth] = {
              condition: data.status || data.condition || 'healthy',
              notes: data.note || data.notes || '',
              surfaces: data.surfaces || {},
            };
          });
          setTeethData(converted);
        } else {
          setTeethData({});
        }
      } catch (error) {
        console.warn('Failed to load dental chart:', error);
        setTeethData({});
      } finally {
        setIsLoading(false);
      }
    };
    loadChart();
  }, [patientId]);

  // Auto-save when changes occur
  useEffect(() => {
    if (isLoading || !hasChanges) return;

    const timer = setTimeout(() => {
      // Convert back to database format
      const dbFormat = {};
      Object.entries(teethData).forEach(([tooth, data]) => {
        dbFormat[tooth] = {
          status: data.condition,
          note: data.notes,
          surfaces: data.surfaces,
        };
      });
      upsertDentalChart(patientId, dbFormat);
      setHasChanges(false);
    }, 500);

    return () => clearTimeout(timer);
  }, [teethData, patientId, hasChanges, isLoading]);

  // Handle tooth selection
  const handleToothClick = useCallback((fdi) => {
    setSelectedTooth((prev) => (prev === fdi ? null : fdi));
  }, []);

  // Handle condition selection
  const handleConditionSelect = useCallback(
    (condition) => {
      if (!selectedTooth) return;

      setTeethData((prev) => ({
        ...prev,
        [selectedTooth]: {
          condition,
          notes: prev[selectedTooth]?.notes || '',
          surfaces: prev[selectedTooth]?.surfaces || {},
        },
      }));
      setHasChanges(true);
    },
    [selectedTooth]
  );

  // Handle view mode change
  const handleViewModeChange = useCallback((mode) => {
    setViewMode(mode);
    setSelectedTooth(null);
  }, []);

  // Handle save
  const handleSave = useCallback(() => {
    const dbFormat = {};
    Object.entries(teethData).forEach(([tooth, data]) => {
      dbFormat[tooth] = {
        status: data.condition,
        note: data.notes,
        surfaces: data.surfaces,
      };
    });
    upsertDentalChart(patientId, dbFormat);
    setHasChanges(false);
    // Could add a toast notification here
  }, [teethData, patientId]);

  // Handle export
  const handleExport = useCallback(() => {
    const exportData = {
      patientId,
      exportDate: new Date().toISOString(),
      viewMode,
      teeth: teethData,
    };
    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dental-chart-${patientId}-${new Date().toISOString().split('T')[0]}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, [teethData, patientId, viewMode]);

  // Handle print
  const handlePrint = useCallback(() => {
    const entries = Object.entries(teethData).filter(([_, data]) => data.condition !== 'healthy');

    const __html = `
      <!DOCTYPE html>
      <html>
        <head>
          <title>Dental Chart - Patient ${patientId}</title>
          <style>
            body {
              font-family: 'DM Sans', system-ui, sans-serif;
              padding: 40px;
              color: #333;
              background: #f5f5f5;
            }
            h1 {
              color: #0A4D68;
              font-family: 'Crimson Pro', serif;
              margin-bottom: 8px;
            }
            .subtitle {
              color: #666;
              margin-bottom: 30px;
            }
            .stats {
              display: flex;
              gap: 20px;
              margin-bottom: 30px;
            }
            .stat {
              background: white;
              padding: 15px 25px;
              border-radius: 12px;
              box-shadow: 0 2px 8px rgba(0,0,0,0.1);
            }
            .stat-label { color: #666; font-size: 14px; }
            .stat-value { font-size: 24px; font-weight: 700; color: #0A4D68; }
            table {
              width: 100%;
              border-collapse: collapse;
              background: white;
              border-radius: 12px;
              overflow: hidden;
              box-shadow: 0 2px 8px rgba(0,0,0,0.1);
            }
            th {
              background: #0A4D68;
              color: white;
              padding: 15px;
              text-align: left;
            }
            td {
              border-bottom: 1px solid #eee;
              padding: 12px 15px;
            }
            tr:last-child td { border-bottom: none; }
            .condition {
              display: inline-block;
              padding: 4px 12px;
              border-radius: 20px;
              font-size: 13px;
              font-weight: 600;
            }
            .legend {
              margin-top: 30px;
              display: flex;
              flex-wrap: wrap;
              gap: 12px;
            }
            .legend-item {
              display: flex;
              align-items: center;
              gap: 8px;
              font-size: 13px;
            }
            .legend-color {
              width: 16px;
              height: 16px;
              border-radius: 4px;
            }
            .empty {
              text-align: center;
              padding: 50px;
              color: #999;
              background: white;
              border-radius: 12px;
            }
          </style>
        </head>
        <body>
          <h1>Dental Chart</h1>
          <p class="subtitle">
            Patient ID: ${patientId} |
            Chart Type: ${viewMode === 'adult' ? 'Adult (32 teeth)' : 'Pediatric (20 teeth)'} |
            Date: ${new Date().toLocaleDateString()}
          </p>

          ${
            entries.length > 0
              ? `
            <table>
              <thead>
                <tr>
                  <th style="width: 80px">FDI #</th>
                  <th>Tooth Name</th>
                  <th style="width: 150px">Condition</th>
                  <th>Notes</th>
                </tr>
              </thead>
              <tbody>
                ${entries
                  .map(([tooth, data]) => {
                    const cond = conditions.find((c) => c.value === data.condition);
                    return `
                    <tr>
                      <td style="font-weight: 700; text-align: center">${tooth}</td>
                      <td>${getToothNameSimple(tooth)}</td>
                      <td>
                        <span class="condition" style="background: ${cond?.color}20; color: ${cond?.color}">
                          ${cond?.icon} ${cond?.label}
                        </span>
                      </td>
                      <td>${data.notes || '-'}</td>
                    </tr>
                  `;
                  })
                  .join('')}
              </tbody>
            </table>
          `
              : '<div class="empty">All teeth are healthy. No conditions recorded.</div>'
          }

          <div class="legend">
            <strong style="width: 100%; margin-bottom: 8px;">Legend:</strong>
            ${conditions
              .map(
                (c) => `
              <div class="legend-item">
                <div class="legend-color" style="background: ${c.color}"></div>
                <span>${c.label}</span>
              </div>
            `
              )
              .join('')}
          </div>
        </body>
      </html>
    `;
    printHtml(__html);
  }, [teethData, patientId, viewMode]);

  // Handle reset
  const handleReset = useCallback(() => {
    if (
      window.confirm(
        'Are you sure you want to reset the entire dental chart? All conditions will be cleared.'
      )
    ) {
      setTeethData({});
      setSelectedTooth(null);
      setHasChanges(true);
    }
  }, []);

  // Main container styles
  const containerStyle = {
    minHeight: '100vh',
    background: colors.bgDark,
    padding: '24px',
    fontFamily: "'DM Sans', system-ui, -apple-system, sans-serif",
  };

  const headerStyle = {
    textAlign: 'center',
    marginBottom: '24px',
    animation: 'fadeInDown 0.6s ease-out',
  };

  const titleStyle = {
    fontFamily: "'Crimson Pro', serif",
    fontSize: '2.5rem',
    fontWeight: 700,
    color: colors.textPrimary,
    margin: 0,
    letterSpacing: '-0.02em',
  };

  const subtitleStyle = {
    fontSize: '1.1rem',
    color: colors.textSecondary,
    marginTop: '0.5rem',
  };

  const mainLayoutStyle = {
    display: 'flex',
    flexDirection: 'column',
    gap: '0',
    maxWidth: '1200px',
    margin: '0 auto',
    animation: 'fadeIn 0.8s ease-out 0.2s both',
  };

  const chartContainerStyle = {
    background: colors.bgCard,
    borderRadius: '24px',
    padding: '2rem',
    border: `1px solid ${colors.border}`,
  };

  const jawLabelStyle = {
    textAlign: 'center',
    color: colors.accent,
    fontWeight: 700,
    textTransform: 'uppercase',
    letterSpacing: '0.1em',
    fontSize: '0.9rem',
    marginBottom: '1.5rem',
  };

  const jawDividerStyle = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '2rem 0',
    position: 'relative',
  };

  const midlineStyle = {
    position: 'absolute',
    left: '10%',
    right: '10%',
    height: '2px',
    background: `linear-gradient(90deg, transparent, ${colors.border}, transparent)`,
  };

  const midlineLabelStyle = {
    background: colors.bgCard,
    padding: '0.5rem 1.5rem',
    borderRadius: '20px',
    border: `1px solid ${colors.border}`,
    color: colors.textSecondary,
    fontSize: '0.75rem',
    fontWeight: 600,
    letterSpacing: '0.1em',
    textTransform: 'uppercase',
    zIndex: 1,
  };

  if (isLoading) {
    return (
      <div
        style={{
          ...containerStyle,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <div style={{ color: colors.textSecondary, fontSize: '1.2rem' }}>
          Loading dental chart...
        </div>
      </div>
    );
  }

  return (
    <div style={containerStyle}>
      {/* Header */}
      <header style={headerStyle}>
        <h1 style={titleStyle}>Dental Chart</h1>
        <p style={subtitleStyle}>
          Interactive FDI Dental Chart •{' '}
          {viewMode === 'adult' ? '32 Permanent Teeth' : '20 Deciduous Teeth'}
        </p>
      </header>

      {/* Main Layout */}
      <div style={mainLayoutStyle}>
        {/* Chart Container */}
        <div style={chartContainerStyle}>
          {/* Upper Jaw */}
          <div>
            <p style={jawLabelStyle}>Upper Jaw</p>
            <div
              style={{
                display: 'flex',
                gap: '0.75rem',
                justifyContent: 'center',
                alignItems: 'center',
              }}
            >
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: `repeat(${viewMode === 'adult' ? 8 : 5}, minmax(0, 1fr))`,
                  gap: '0.4rem',
                  flex: 1,
                  maxWidth: viewMode === 'adult' ? '480px' : '320px',
                }}
              >
                {currentTeeth.upperRight.map((fdi, i) => (
                  <Tooth
                    key={fdi}
                    fdi={fdi}
                    conditions={[teethData[fdi]?.condition || 'healthy']}
                    isSelected={selectedTooth === fdi}
                    onClick={handleToothClick}
                    animationDelay={i * 0.05}
                  />
                ))}
              </div>
              <div
                style={{
                  width: '2px',
                  background: `linear-gradient(180deg, transparent, ${colors.accent}40, transparent)`,
                  alignSelf: 'center',
                  height: '80px',
                  flexShrink: 0,
                }}
              />
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: `repeat(${viewMode === 'adult' ? 8 : 5}, minmax(0, 1fr))`,
                  gap: '0.4rem',
                  flex: 1,
                  maxWidth: viewMode === 'adult' ? '480px' : '320px',
                }}
              >
                {currentTeeth.upperLeft.map((fdi, i) => (
                  <Tooth
                    key={fdi}
                    fdi={fdi}
                    conditions={[teethData[fdi]?.condition || 'healthy']}
                    isSelected={selectedTooth === fdi}
                    onClick={handleToothClick}
                    animationDelay={(i + 8) * 0.05}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* Midline Divider */}
          <div style={jawDividerStyle}>
            <div style={midlineStyle} />
            <span style={midlineLabelStyle}>Midline</span>
          </div>

          {/* Lower Jaw */}
          <div>
            <div
              style={{
                display: 'flex',
                gap: '0.75rem',
                justifyContent: 'center',
                alignItems: 'center',
              }}
            >
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: `repeat(${viewMode === 'adult' ? 8 : 5}, minmax(0, 1fr))`,
                  gap: '0.4rem',
                  flex: 1,
                  maxWidth: viewMode === 'adult' ? '480px' : '320px',
                }}
              >
                {currentTeeth.lowerRight.map((fdi, i) => (
                  <Tooth
                    key={fdi}
                    fdi={fdi}
                    conditions={[teethData[fdi]?.condition || 'healthy']}
                    isSelected={selectedTooth === fdi}
                    onClick={handleToothClick}
                    animationDelay={(i + 16) * 0.05}
                  />
                ))}
              </div>
              <div
                style={{
                  width: '2px',
                  background: `linear-gradient(180deg, transparent, ${colors.accent}40, transparent)`,
                  alignSelf: 'center',
                  height: '80px',
                  flexShrink: 0,
                }}
              />
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: `repeat(${viewMode === 'adult' ? 8 : 5}, minmax(0, 1fr))`,
                  gap: '0.4rem',
                  flex: 1,
                  maxWidth: viewMode === 'adult' ? '480px' : '320px',
                }}
              >
                {currentTeeth.lowerLeft.map((fdi, i) => (
                  <Tooth
                    key={fdi}
                    fdi={fdi}
                    conditions={[teethData[fdi]?.condition || 'healthy']}
                    isSelected={selectedTooth === fdi}
                    onClick={handleToothClick}
                    animationDelay={(i + 24) * 0.05}
                  />
                ))}
              </div>
            </div>
            <p style={{ ...jawLabelStyle, marginTop: '1.5rem', marginBottom: 0 }}>Lower Jaw</p>
          </div>
        </div>

        {/* Condition Bar */}
        <ConditionBar
          selectedTooth={selectedTooth}
          teethData={teethData}
          onConditionSelect={handleConditionSelect}
          viewMode={viewMode}
          onViewModeChange={handleViewModeChange}
        />

        {/* Action Buttons */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'center',
            gap: '1rem',
            marginTop: '1rem',
          }}
        >
          <button
            onClick={handleSave}
            style={{
              padding: '0.75rem 2rem',
              background: `linear-gradient(135deg, ${colors.primaryLight}, ${colors.accent})`,
              border: 'none',
              borderRadius: '8px',
              color: 'white',
              fontWeight: 600,
              cursor: 'pointer',
              transition: 'all 0.3s ease',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.transform = 'translateY(-2px)';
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
            onClick={handleExport}
            style={{
              padding: '0.75rem 1.5rem',
              background: colors.bgDark,
              border: `1px solid ${colors.border}`,
              borderRadius: '8px',
              color: colors.textPrimary,
              fontWeight: 600,
              cursor: 'pointer',
              transition: 'all 0.3s ease',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.borderColor = colors.accent;
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.borderColor = colors.border;
            }}
          >
            Export
          </button>
          <button
            onClick={handlePrint}
            style={{
              padding: '0.75rem 1.5rem',
              background: colors.bgDark,
              border: `1px solid ${colors.border}`,
              borderRadius: '8px',
              color: colors.textPrimary,
              fontWeight: 600,
              cursor: 'pointer',
              transition: 'all 0.3s ease',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.borderColor = colors.accent;
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.borderColor = colors.border;
            }}
          >
            Print
          </button>
          <button
            onClick={handleReset}
            style={{
              padding: '0.75rem 1.5rem',
              background: colors.bgDark,
              border: `1px solid ${colors.conditions.cavity}40`,
              borderRadius: '8px',
              color: colors.textPrimary,
              fontWeight: 600,
              cursor: 'pointer',
              transition: 'all 0.3s ease',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.borderColor = colors.conditions.cavity;
              e.currentTarget.style.background = `${colors.conditions.cavity}10`;
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.borderColor = `${colors.conditions.cavity}40`;
              e.currentTarget.style.background = colors.bgDark;
            }}
          >
            Reset
          </button>
        </div>
      </div>

      {/* Global Animations */}
      <style>{`
        @keyframes fadeInDown {
          from {
            opacity: 0;
            transform: translateY(-20px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }

        @keyframes fadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }

        /* Custom scrollbar */
        ::-webkit-scrollbar {
          width: 8px;
        }
        ::-webkit-scrollbar-track {
          background: ${colors.bgDark};
        }
        ::-webkit-scrollbar-thumb {
          background: ${colors.border};
          border-radius: 4px;
        }
        ::-webkit-scrollbar-thumb:hover {
          background: ${colors.primaryLight};
        }
      `}</style>
    </div>
  );
}

// Simple tooth name helper for print
function getToothNameSimple(fdi) {
  const toothNames = {
    11: 'Upper Right Central Incisor',
    12: 'Upper Right Lateral Incisor',
    13: 'Upper Right Canine',
    14: 'Upper Right First Premolar',
    15: 'Upper Right Second Premolar',
    16: 'Upper Right First Molar',
    17: 'Upper Right Second Molar',
    18: 'Upper Right Third Molar',
    21: 'Upper Left Central Incisor',
    22: 'Upper Left Lateral Incisor',
    23: 'Upper Left Canine',
    24: 'Upper Left First Premolar',
    25: 'Upper Left Second Premolar',
    26: 'Upper Left First Molar',
    27: 'Upper Left Second Molar',
    28: 'Upper Left Third Molar',
    31: 'Lower Left Central Incisor',
    32: 'Lower Left Lateral Incisor',
    33: 'Lower Left Canine',
    34: 'Lower Left First Premolar',
    35: 'Lower Left Second Premolar',
    36: 'Lower Left First Molar',
    37: 'Lower Left Second Molar',
    38: 'Lower Left Third Molar',
    41: 'Lower Right Central Incisor',
    42: 'Lower Right Lateral Incisor',
    43: 'Lower Right Canine',
    44: 'Lower Right First Premolar',
    45: 'Lower Right Second Premolar',
    46: 'Lower Right First Molar',
    47: 'Lower Right Second Molar',
    48: 'Lower Right Third Molar',
  };
  return toothNames[fdi] || `Tooth #${fdi}`;
}

export default ModernDentalChart;
