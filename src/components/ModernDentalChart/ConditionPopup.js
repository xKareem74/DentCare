import React, { useEffect, useRef } from 'react';
import { colors, conditions, getToothName } from './theme';

function ConditionPopup({
  open,
  anchorPosition,
  toothNumber,
  currentCondition,
  onSelect,
  onClose,
}) {
  const popupRef = useRef(null);

  useEffect(() => {
    if (!open) return;

    const handleClickOutside = (e) => {
      if (popupRef.current && !popupRef.current.contains(e.target)) {
        onClose();
      }
    };

    const handleEscape = (e) => {
      if (e.key === 'Escape') onClose();
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open, onClose]);

  if (!open || !anchorPosition) return null;

  const menuWidth = 420;
  const menuHeight = 480;
  const padding = 16;

  let left = anchorPosition.x - menuWidth / 2;
  let top = anchorPosition.y + 15;

  if (left + menuWidth > window.innerWidth - padding) {
    left = window.innerWidth - menuWidth - padding;
  }
  if (left < padding) left = padding;
  if (top + menuHeight > window.innerHeight - padding) {
    top = anchorPosition.y - menuHeight - 15;
  }
  if (top < padding) top = padding;

  const currentCondInfo = conditions.find((c) => c.value === currentCondition) || conditions[0];
  const toothName = getToothName(toothNumber);

  const handleSelect = (value) => {
    onSelect(value);
    onClose();
  };

  return (
    <>
      {/* Backdrop */}
      <div
        style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(0,0,0,0.15)',
          zIndex: 1300,
        }}
      />

      {/* Popup */}
      <div
        ref={popupRef}
        style={{
          position: 'fixed',
          left,
          top,
          width: menuWidth,
          maxHeight: menuHeight,
          background: 'background.paper',
          borderRadius: '20px',
          border: `1px solid ${colors.border}`,
          boxShadow: '0 25px 60px rgba(0,0,0,0.15)',
          zIndex: 1400,
          overflow: 'hidden',
          animation: 'popupIn 0.2s ease-out',
        }}
      >
        {/* Header */}
        <div
          style={{
            background: `linear-gradient(135deg, ${colors.primary}, ${colors.primaryLight})`,
            padding: '20px 24px',
            color: 'white',
          }}
        >
          <div style={{ fontSize: '1.4rem', fontWeight: 700 }}>Tooth #{toothNumber}</div>
          <div style={{ fontSize: '0.95rem', opacity: 0.9, marginTop: '4px' }}>{toothName}</div>
          {currentCondition !== 'healthy' && (
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                marginTop: '12px',
                padding: '6px 14px',
                background: 'rgba(255,255,255,0.2)',
                borderRadius: '10px',
                fontSize: '0.85rem',
              }}
            >
              <span
                style={{
                  width: '10px',
                  height: '10px',
                  borderRadius: '50%',
                  background: currentCondInfo.color,
                }}
              />
              Current: {currentCondInfo.label}
            </div>
          )}
        </div>

        {/* Conditions Grid */}
        <div
          style={{
            padding: '20px',
            maxHeight: '340px',
            overflowY: 'auto',
          }}
        >
          <div
            style={{
              fontSize: '0.75rem',
              fontWeight: 600,
              color: colors.textSecondary,
              marginBottom: '12px',
              textTransform: 'uppercase',
              letterSpacing: '0.5px',
            }}
          >
            Select Condition
          </div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, 1fr)',
              gap: '12px',
            }}
          >
            {conditions.map((cond) => {
              const isSelected = currentCondition === cond.value;
              return (
                <button
                  key={cond.value}
                  onClick={() => handleSelect(cond.value)}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: '10px',
                    padding: '18px 12px',
                    background: isSelected ? `${cond.color}12` : colors.bgHover,
                    border: isSelected ? `2px solid ${cond.color}` : `2px solid transparent`,
                    borderRadius: '14px',
                    cursor: 'pointer',
                    transition: 'all 0.2s ease',
                  }}
                  onMouseEnter={(e) => {
                    if (!isSelected) {
                      e.currentTarget.style.background = `${cond.color}10`;
                      e.currentTarget.style.borderColor = `${cond.color}60`;
                      e.currentTarget.style.transform = 'translateY(-2px)';
                    }
                  }}
                  onMouseLeave={(e) => {
                    if (!isSelected) {
                      e.currentTarget.style.background = colors.bgHover;
                      e.currentTarget.style.borderColor = 'transparent';
                      e.currentTarget.style.transform = 'none';
                    }
                  }}
                >
                  <span
                    style={{
                      width: '44px',
                      height: '44px',
                      borderRadius: '12px',
                      background: cond.color,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: 'white',
                      fontSize: '18px',
                      fontWeight: 700,
                      boxShadow: `0 4px 12px ${cond.color}30`,
                    }}
                  >
                    {cond.icon}
                  </span>
                  <span
                    style={{
                      fontSize: '0.8rem',
                      fontWeight: isSelected ? 700 : 600,
                      color: isSelected ? cond.color : colors.textPrimary,
                      textAlign: 'center',
                    }}
                  >
                    {cond.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Footer */}
        <div
          style={{
            padding: '16px 20px',
            borderTop: `1px solid ${colors.border}`,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            background: colors.bgHover,
          }}
        >
          <span style={{ fontSize: '0.8rem', color: colors.textSecondary }}>
            Click condition to apply
          </span>
          <button
            onClick={onClose}
            style={{
              padding: '8px 20px',
              background: colors.border,
              border: 'none',
              borderRadius: '8px',
              color: colors.textPrimary,
              fontSize: '0.85rem',
              fontWeight: 600,
              cursor: 'pointer',
              transition: 'all 0.15s ease',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = colors.textSecondary;
              e.currentTarget.style.color = 'white';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = colors.border;
              e.currentTarget.style.color = colors.textPrimary;
            }}
          >
            Close
          </button>
        </div>
      </div>

      <style>{`
        @keyframes popupIn {
          from {
            opacity: 0;
            transform: scale(0.95) translateY(-10px);
          }
          to {
            opacity: 1;
            transform: scale(1) translateY(0);
          }
        }
      `}</style>
    </>
  );
}

export default ConditionPopup;
