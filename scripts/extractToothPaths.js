/**
 * Extract tooth path data from drawing.svg and generate toothPathData.js
 * Run: node scripts/extractToothPaths.js
 */
const fs = require('fs');
const path = require('path');

const svgContent = fs.readFileSync(path.join(__dirname, '..', 'data', 'drawing.svg'), 'utf8');

// Extract the <defs> section
const defsMatch = svgContent.match(/<defs[\s\S]*?<\/defs>/);
const defsRaw = defsMatch ? defsMatch[0] : '';

// Clean defs: remove inkscape/sodipodi attributes, replace xlink:href with href
let svgDefs = defsRaw
  .replace(/\s+inkscape:[a-z-]+="[^"]*"/gi, '')
  .replace(/\s+sodipodi:[a-z-]+="[^"]*"/gi, '')
  .replace(/xlink:href/g, 'href')
  .replace(/\n\s*\n/g, '\n');

// All 32 adult teeth FDI numbers
const ALL_TEETH = [
  18, 17, 16, 15, 14, 13, 12, 11,
  21, 22, 23, 24, 25, 26, 27, 28,
  31, 32, 33, 34, 35, 36, 37, 38,
  41, 42, 43, 44, 45, 46, 47, 48
];

function extractAttr(element, attr) {
  const re = new RegExp(`${attr}="([^"]*)"`, 'i');
  const m = element.match(re);
  return m ? m[1] : null;
}

function extractPathD(element) {
  const m = element.match(/\bd="([^"]*)"/);
  return m ? m[1] : null;
}

function extractFill(style) {
  if (!style) return null;
  const m = style.match(/fill:([^;]+)/);
  return m ? m[1].trim() : null;
}

const TOOTH_PATHS = {};

for (const fdi of ALL_TEETH) {
  // Find the tooth group
  const groupRegex = new RegExp(
    `<g[^>]*id="Tooth_${fdi}"[^>]*>([\\s\\S]*?)</g>\\s*(?:<g|</svg>)`,
    'i'
  );
  const groupMatch = svgContent.match(groupRegex);
  if (!groupMatch) {
    console.warn(`Could not find Tooth_${fdi} group`);
    continue;
  }

  const groupTag = svgContent.match(new RegExp(`<g[^>]*id="Tooth_${fdi}"[^>]*>`))[0];
  const groupTransform = extractAttr(groupTag, 'transform');
  const groupContent = groupMatch[1];

  // Extract individual path elements
  const pathRegex = /<path[^>]*>/g;
  let pathMatch;
  const paths = [];
  while ((pathMatch = pathRegex.exec(groupContent)) !== null) {
    paths.push(pathMatch[0]);
  }

  const toothData = {
    groupTransform: groupTransform || '',
  };

  // Map element IDs to our keys, handling typos in the SVG
  for (const pathEl of paths) {
    const id = extractAttr(pathEl, 'id') || '';
    const d = extractPathD(pathEl);
    const transform = extractAttr(pathEl, 'transform');
    const style = extractAttr(pathEl, 'style');
    const fill = extractFill(style);

    if (!d) continue;

    // Crown
    if (id === `Tooth_${fdi}_Crown` || id === `Tooth_${fdi}_Crown_`) {
      toothData.crown = { d, transform: transform || null, fill: fill || '#ffffff' };
    }
    // Root
    else if (id === `Tooth_${fdi}_Root`) {
      toothData.root = { d, transform: transform || null, fill: fill || '#fff6d5' };
    }
    // Condition_Root_Canal (handle typos: Conditon, Condtion)
    else if (id.match(new RegExp(`Tooth_${fdi}_Cond[iu]?t[io]?on_Root_Canal`))) {
      toothData.conditionRootCanal = { d, transform: transform || null };
    }
    // Condition_Crown (handle typos and inkscape:label fallback for tooth 24)
    else if (id.match(new RegExp(`Tooth_${fdi}_Cond[iu]?t[io]?on_Crown`)) ||
             (fill && fill.startsWith('url(#pattern') && !toothData.conditionCrown && !id.match(/Crown$|Crown_$/))) {
      toothData.conditionCrown = { d, transform: transform || null, fill: fill || null };
    }
    // Condition_Filling
    else if (id === `Tooth_${fdi}_Condition_Filling`) {
      toothData.conditionFilling = { d, transform: transform || null };
    }
    // Condition_Implant (handle Tooth_22_Implant missing "Condition_")
    else if (id === `Tooth_${fdi}_Condition_Implant` || id === `Tooth_${fdi}_Implant`) {
      toothData.conditionImplant = { d, transform: transform || null };
    }
    // Outline
    else if (id === `Tooth_${fdi}_Outline`) {
      toothData.outline = { d, transform: transform || null };
    }
  }

  TOOTH_PATHS[fdi] = toothData;
}

// Generate label positions from crown path first M command + transforms
const TOOTH_LABEL_POSITIONS = {};

function getFirstMCoord(d) {
  // Extract first M/m command coordinates
  const match = d.match(/[Mm]\s*([-+]?\d*\.?\d+)[,\s]+([-+]?\d*\.?\d+)/);
  if (match) return { x: parseFloat(match[1]), y: parseFloat(match[2]) };
  return null;
}

function applyGroupTransform(x, y, groupTransform) {
  if (!groupTransform) return { x, y };
  const translateMatch = groupTransform.match(/translate\(([-\d.]+),([-\d.]+)\)/);
  const matrixMatch = groupTransform.match(/matrix\(([-\d.e+]+),([-\d.e+]+),([-\d.e+]+),([-\d.e+]+),([-\d.e+]+),([-\d.e+]+)\)/);
  if (translateMatch) {
    return { x: x + parseFloat(translateMatch[1]), y: y + parseFloat(translateMatch[2]) };
  } else if (matrixMatch) {
    const [, a, b, c, dd, e, f] = matrixMatch.map(parseFloat);
    return { x: a * x + c * y + e, y: b * x + dd * y + f };
  }
  return { x, y };
}

for (const fdi of ALL_TEETH) {
  const tooth = TOOTH_PATHS[fdi];
  if (!tooth || !tooth.crown) continue;

  const coord = getFirstMCoord(tooth.crown.d);
  if (!coord) continue;

  // Apply crown's scale transform
  let x = coord.x, y = coord.y;
  if (tooth.crown.transform) {
    const scaleMatch = tooth.crown.transform.match(/scale\(([\d.]+)\)/);
    if (scaleMatch) {
      const s = parseFloat(scaleMatch[1]);
      x *= s; y *= s;
    }
  }

  // Apply group transform
  const pos = applyGroupTransform(x, y, tooth.groupTransform);

  const isUpper = fdi >= 11 && fdi <= 28;
  TOOTH_LABEL_POSITIONS[fdi] = {
    x: Math.round(pos.x * 100) / 100,
    y: isUpper ? Math.round((pos.y - 12) * 100) / 100 : Math.round((pos.y + 18) * 100) / 100
  };
}

// Build output JS file
function escapeForJS(str) {
  return str.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n');
}

let output = `// Auto-generated from data/drawing.svg - do not edit manually
// Generated by scripts/extractToothPaths.js

`;

// SVG_DEFS
output += `export const SVG_DEFS = \`${svgDefs.replace(/`/g, '\\`')}\`;\n\n`;

// TOOTH_PATHS
output += `export const TOOTH_PATHS = {\n`;
for (const fdi of ALL_TEETH) {
  const tooth = TOOTH_PATHS[fdi];
  if (!tooth) continue;
  output += `  ${fdi}: {\n`;
  output += `    groupTransform: '${escapeForJS(tooth.groupTransform)}',\n`;

  for (const key of ['crown', 'root', 'outline', 'conditionFilling', 'conditionRootCanal', 'conditionCrown', 'conditionImplant']) {
    const part = tooth[key];
    if (!part) {
      output += `    ${key}: null,\n`;
      continue;
    }
    output += `    ${key}: {\n`;
    output += `      d: '${escapeForJS(part.d)}',\n`;
    if (part.transform) {
      output += `      transform: '${escapeForJS(part.transform)}',\n`;
    }
    if (part.fill) {
      output += `      fill: '${escapeForJS(part.fill)}',\n`;
    }
    output += `    },\n`;
  }

  output += `  },\n`;
}
output += `};\n\n`;

// TOOTH_LABEL_POSITIONS
output += `export const TOOTH_LABEL_POSITIONS = {\n`;
for (const fdi of ALL_TEETH) {
  const pos = TOOTH_LABEL_POSITIONS[fdi];
  if (!pos) continue;
  output += `  ${fdi}: { x: ${pos.x}, y: ${pos.y} },\n`;
}
output += `};\n`;

const outPath = path.join(__dirname, '..', 'src', 'components', 'PatientDetail', 'toothPathData.js');
fs.writeFileSync(outPath, output, 'utf8');
console.log(`Generated ${outPath}`);
console.log(`Teeth extracted: ${Object.keys(TOOTH_PATHS).length}`);
console.log(`Label positions: ${Object.keys(TOOTH_LABEL_POSITIONS).length}`);

// Verify all teeth have all parts
for (const fdi of ALL_TEETH) {
  const tooth = TOOTH_PATHS[fdi];
  if (!tooth) {
    console.error(`MISSING: Tooth ${fdi}`);
    continue;
  }
  const missing = [];
  for (const key of ['crown', 'root', 'outline', 'conditionFilling', 'conditionRootCanal', 'conditionCrown', 'conditionImplant']) {
    if (!tooth[key]) missing.push(key);
  }
  if (missing.length > 0) {
    console.warn(`Tooth ${fdi} missing: ${missing.join(', ')}`);
  }
}
