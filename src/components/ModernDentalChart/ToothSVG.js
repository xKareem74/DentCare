import React, { useState, memo, useMemo } from 'react';
import { colors, getConditionInfo } from './theme';

// Import SVG as raw string
import chartSvgContent from '../../../public/assets/chart.svg';

// Parse SVG once and cache
let svgDocCache = null;
const getSvgDoc = () => {
  if (!svgDocCache) {
    const parser = new DOMParser();
    svgDocCache = parser.parseFromString(chartSvgContent, 'image/svg+xml');
  }
  return svgDocCache;
};

// Tooth bounding boxes - adjusted for better framing
const toothBounds = {
  // Upper Right (18-11)
  18: { x: -5, y: 25, width: 75, height: 170 },
  17: { x: 75, y: 25, width: 80, height: 170 },
  16: { x: 160, y: 15, width: 100, height: 180 },
  15: { x: 255, y: 25, width: 70, height: 170 },
  14: { x: 315, y: 5, width: 70, height: 190 },
  13: { x: 375, y: -5, width: 60, height: 205 },
  12: { x: 420, y: 5, width: 55, height: 190 },
  11: { x: 460, y: 5, width: 65, height: 190 },
  // Upper Left (21-28)
  21: { x: 515, y: 5, width: 65, height: 190 },
  22: { x: 570, y: 5, width: 55, height: 190 },
  23: { x: 610, y: -5, width: 60, height: 205 },
  24: { x: 660, y: 5, width: 70, height: 190 },
  25: { x: 715, y: 25, width: 70, height: 170 },
  26: { x: 775, y: 15, width: 100, height: 180 },
  27: { x: 875, y: 25, width: 80, height: 170 },
  28: { x: 955, y: 25, width: 75, height: 170 },
  // Lower Left (38-31)
  38: { x: 955, y: 290, width: 75, height: 170 },
  37: { x: 875, y: 290, width: 80, height: 170 },
  36: { x: 775, y: 280, width: 100, height: 180 },
  35: { x: 715, y: 290, width: 70, height: 170 },
  34: { x: 660, y: 290, width: 70, height: 180 },
  33: { x: 610, y: 285, width: 60, height: 185 },
  32: { x: 570, y: 290, width: 55, height: 180 },
  31: { x: 520, y: 290, width: 60, height: 180 },
  // Lower Right (41-48)
  41: { x: 470, y: 290, width: 60, height: 180 },
  42: { x: 420, y: 290, width: 55, height: 180 },
  43: { x: 375, y: 285, width: 60, height: 185 },
  44: { x: 315, y: 290, width: 70, height: 180 },
  45: { x: 255, y: 290, width: 70, height: 170 },
  46: { x: 160, y: 280, width: 100, height: 180 },
  47: { x: 75, y: 290, width: 80, height: 170 },
  48: { x: -5, y: 290, width: 75, height: 170 }
};

function ToothSVG({
  fdi,
  conditions: conditionsProp = ['healthy'], // Now supports array
  isSelected = false,
  isHovered = false,
  width = 62,
  height = 90
}) {
  // Normalize conditions to array
  const conditions = Array.isArray(conditionsProp) ? conditionsProp : [conditionsProp || 'healthy'];

  // Find crown and root conditions separately
  const crownCondition = conditions.find(c => {
    const info = getConditionInfo(c);
    return info.part === 'crown' || info.part === 'both';
  });
  const rootCondition = conditions.find(c => {
    const info = getConditionInfo(c);
    return info.part === 'root' || info.part === 'both';
  });

  const crownInfo = crownCondition ? getConditionInfo(crownCondition) : null;
  const rootInfo = rootCondition ? getConditionInfo(rootCondition) : null;

  // Primary condition for shadows/effects
  const primaryCondition = conditions.find(c => c !== 'healthy') || 'healthy';
  const primaryInfo = getConditionInfo(primaryCondition);

  // Extract tooth SVG content synchronously
  const svgContent = useMemo(() => {
    try {
      const svgDoc = getSvgDoc();
      const toothGroup = svgDoc.getElementById(`tooth_${fdi}`);
      if (toothGroup) {
        const clone = toothGroup.cloneNode(true);
        return clone.innerHTML;
      }
      return null;
    } catch (err) {
      console.error('Failed to parse SVG:', err);
      return null;
    }
  }, [fdi]);

  if (!svgContent) {
    return (
      <div style={{
        width,
        height,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: colors.bgHover,
        borderRadius: '8px'
      }}>
        <span style={{ color: colors.textSecondary, fontSize: '0.8rem', fontWeight: 600 }}>{fdi}</span>
      </div>
    );
  }

  const bounds = toothBounds[fdi] || { x: 0, y: 0, width: 70, height: 165 };
  const isMissing = conditions.includes('missing');
  const isHealthy = conditions.length === 1 && conditions[0] === 'healthy';

  // Determine colors for each part based on conditions
  const crownColor = crownInfo && crownCondition !== 'healthy' ? crownInfo.color : null;
  const rootColor = rootInfo && rootCondition !== 'healthy' ? rootInfo.color : null;

  // Calculate scale for hover/selection
  const scale = isSelected ? 1.15 : isHovered ? 1.1 : 1;
  const translateY = isHovered && !isSelected ? -3 : 0;

  // Generate dynamic CSS for this tooth
  const dynamicStyles = `
    #tooth-svg-${fdi} .crown path {
      fill: ${crownColor || '#f9f9f9'};
      stroke: #2a4a48;
      stroke-width: 0.6;
      ${isMissing ? 'opacity: 0.25;' : ''}
      transition: fill 0.2s ease, stroke 0.2s ease;
    }
    #tooth-svg-${fdi} .root path {
      fill: ${rootColor || '#e9ddaf'};
      stroke: #2a4a48;
      stroke-width: 0.6;
      ${isMissing ? 'opacity: 0.25;' : ''}
      transition: fill 0.2s ease, stroke 0.2s ease;
    }
    #tooth-svg-${fdi} .outline path {
      fill: none;
      stroke: #1a3a38;
      stroke-width: 1.2;
      ${isMissing ? 'opacity: 0.25;' : ''}
    }
    ${isHovered ? `
      #tooth-svg-${fdi} .crown path {
        fill: ${crownColor || '#ffffff'};
        stroke: #1a3a38;
      }
      #tooth-svg-${fdi} .root path {
        fill: ${rootColor || '#f0e4c0'};
        stroke: #1a3a38;
      }
    ` : ''}
    ${isSelected ? `
      #tooth-svg-${fdi} .crown path {
        fill: ${crownColor || '#e8f4f8'};
        stroke: ${colors.accent};
        stroke-width: 1;
      }
      #tooth-svg-${fdi} .root path {
        fill: ${rootColor || '#f5ecd0'};
        stroke: ${colors.accent};
        stroke-width: 1;
      }
      #tooth-svg-${fdi} .outline path {
        stroke: ${colors.accent};
        stroke-width: 1.5;
      }
    ` : ''}
  `;

  // Shadow/glow effect
  const getShadow = () => {
    if (isSelected) {
      return `drop-shadow(0 6px 20px ${colors.accent}50) drop-shadow(0 2px 8px rgba(0,0,0,0.15))`;
    }
    if (isHovered) {
      return 'drop-shadow(0 8px 16px rgba(0,0,0,0.2)) drop-shadow(0 2px 4px rgba(0,0,0,0.1))';
    }
    if (!isHealthy) {
      return `drop-shadow(0 3px 8px ${primaryInfo.color}35)`;
    }
    return 'drop-shadow(0 2px 4px rgba(0,0,0,0.08))';
  };

  return (
    <div
      style={{
        width,
        height,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        position: 'relative'
      }}
    >
      <style>{dynamicStyles}</style>
      <svg
        id={`tooth-svg-${fdi}`}
        viewBox={`${bounds.x} ${bounds.y} ${bounds.width} ${bounds.height}`}
        width={width}
        height={height}
        style={{
          overflow: 'visible',
          transform: `scale(${scale}) translateY(${translateY}px)`,
          transformOrigin: 'center center',
          filter: getShadow(),
          transition: 'transform 0.25s cubic-bezier(0.34, 1.56, 0.64, 1), filter 0.25s ease',
          cursor: 'pointer'
        }}
        dangerouslySetInnerHTML={{ __html: svgContent }}
      />
    </div>
  );
}

export default memo(ToothSVG);
