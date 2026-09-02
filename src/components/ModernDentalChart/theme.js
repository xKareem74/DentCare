// Modern Dental Chart Theme
// Light mode color palette

export const colors = {
  // Primary Colors
  primary: '#0A4D68',
  primaryLight: '#088395',
  accent: '#05BFDB',
  accentWarm: '#00FFCA',

  // Background Colors (Light Mode)
  bgDark: '#F8FAFC',
  bgCard: '#FFFFFF',
  bgHover: '#F1F5F9',

  // Text Colors
  textPrimary: '#1E293B',
  textSecondary: '#64748B',
  border: '#E2E8F0',

  // Condition Colors
  conditions: {
    healthy: '#00D9A3',
    cavity: '#FF6B6B',
    crown: '#FFB545',
    filling: '#05BFDB',
    missing: '#A0B8C8',
    rootCanal: '#9B59B6',
    rootCanalRetreated: '#7C3AED',
    implant: '#06B6D4',
    bridge: '#6366F1',
    extraction: '#EC4899',
    veneer: '#10B981',
    sealant: '#64748B',
    watch: '#EAB308'
  },

  // Shadow
  shadow: 'rgba(5, 191, 219, 0.15)'
};

// Condition definitions with icons and labels
// part: 'crown' = only crown colored, 'root' = only root colored, 'both' = both parts colored
export const conditions = [
  { value: 'healthy', label: 'Healthy', color: colors.conditions.healthy, icon: '✓', part: 'both' },
  { value: 'cavity', label: 'Cavity', color: colors.conditions.cavity, icon: '●', part: 'crown' },
  { value: 'crown', label: 'Crown', color: colors.conditions.crown, icon: '♔', part: 'crown' },
  { value: 'filling', label: 'Filling', color: colors.conditions.filling, icon: '■', part: 'crown' },
  { value: 'missing', label: 'Missing', color: colors.conditions.missing, icon: '✕', part: 'both' },
  { value: 'rootCanal', label: 'Root Canal', color: colors.conditions.rootCanal, icon: '⚕', part: 'root' },
  { value: 'rootCanalRetreated', label: 'Root Canal Retreatment', color: colors.conditions.rootCanalRetreated, icon: '⚕', part: 'root' },
  { value: 'implant', label: 'Implant', color: colors.conditions.implant, icon: '⬡', part: 'both' },
  { value: 'bridge', label: 'Bridge', color: colors.conditions.bridge, icon: '⌒', part: 'crown' },
  { value: 'extraction', label: 'Extraction', color: colors.conditions.extraction, icon: '!', part: 'root' },
  { value: 'veneer', label: 'Veneer', color: colors.conditions.veneer, icon: '▭', part: 'crown' },
  { value: 'sealant', label: 'Sealant', color: colors.conditions.sealant, icon: '◎', part: 'crown' },
  { value: 'watch', label: 'Watch', color: colors.conditions.watch, icon: '⚠', part: 'both' }
];

// Get condition info by value
export const getConditionInfo = (value) => conditions.find(c => c.value === value) || conditions[0];

// FDI Tooth numbering
export const adultTeeth = {
  upperRight: [18, 17, 16, 15, 14, 13, 12, 11],
  upperLeft: [21, 22, 23, 24, 25, 26, 27, 28],
  lowerLeft: [31, 32, 33, 34, 35, 36, 37, 38],
  lowerRight: [48, 47, 46, 45, 44, 43, 42, 41]
};

export const pediatricTeeth = {
  upperRight: [55, 54, 53, 52, 51],
  upperLeft: [61, 62, 63, 64, 65],
  lowerLeft: [71, 72, 73, 74, 75],
  lowerRight: [85, 84, 83, 82, 81]
};

// Pediatric tooth names
export const pediatricToothNames = {
  51: "Upper Right Central Incisor",
  52: "Upper Right Lateral Incisor",
  53: "Upper Right Canine",
  54: "Upper Right First Molar",
  55: "Upper Right Second Molar",
  61: "Upper Left Central Incisor",
  62: "Upper Left Lateral Incisor",
  63: "Upper Left Canine",
  64: "Upper Left First Molar",
  65: "Upper Left Second Molar",
  71: "Lower Left Central Incisor",
  72: "Lower Left Lateral Incisor",
  73: "Lower Left Canine",
  74: "Lower Left First Molar",
  75: "Lower Left Second Molar",
  81: "Lower Right Central Incisor",
  82: "Lower Right Lateral Incisor",
  83: "Lower Right Canine",
  84: "Lower Right First Molar",
  85: "Lower Right Second Molar"
};

// Tooth name mapping (FDI to Common Names)
export const toothNames = {
  // Quadrant 1 (Upper Right)
  11: "Upper Right Central Incisor",
  12: "Upper Right Lateral Incisor",
  13: "Upper Right Canine",
  14: "Upper Right First Premolar",
  15: "Upper Right Second Premolar",
  16: "Upper Right First Molar",
  17: "Upper Right Second Molar",
  18: "Upper Right Third Molar (Wisdom)",

  // Quadrant 2 (Upper Left)
  21: "Upper Left Central Incisor",
  22: "Upper Left Lateral Incisor",
  23: "Upper Left Canine",
  24: "Upper Left First Premolar",
  25: "Upper Left Second Premolar",
  26: "Upper Left First Molar",
  27: "Upper Left Second Molar",
  28: "Upper Left Third Molar (Wisdom)",

  // Quadrant 3 (Lower Left)
  31: "Lower Left Central Incisor",
  32: "Lower Left Lateral Incisor",
  33: "Lower Left Canine",
  34: "Lower Left First Premolar",
  35: "Lower Left Second Premolar",
  36: "Lower Left First Molar",
  37: "Lower Left Second Molar",
  38: "Lower Left Third Molar (Wisdom)",

  // Quadrant 4 (Lower Right)
  41: "Lower Right Central Incisor",
  42: "Lower Right Lateral Incisor",
  43: "Lower Right Canine",
  44: "Lower Right First Premolar",
  45: "Lower Right Second Premolar",
  46: "Lower Right First Molar",
  47: "Lower Right Second Molar",
  48: "Lower Right Third Molar (Wisdom)"
};

// Get tooth name by FDI number
export const getToothName = (fdi) => toothNames[fdi] || `Tooth #${fdi}`;

// Animation timing
export const animations = {
  hover: 'all 0.4s cubic-bezier(0.34, 1.56, 0.64, 1)',
  selection: 'all 0.3s ease',
  fadeIn: '0.5s ease-out',
  stagger: 0.05
};
