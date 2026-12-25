/**
 * The teeth, in one place.
 *
 * The permanent list and its names were written out separately in the dental
 * chart and again in the teeth picker, which is exactly how two screens end up
 * disagreeing about the same tooth. Both read this now, so adding the primary
 * dentition here makes it appear in both.
 *
 * Numbering is FDI throughout, matching the rest of the app:
 *   permanent  11-18, 21-28, 31-38, 41-48   (32 teeth)
 *   primary    51-55, 61-65, 71-75, 81-85   (20 teeth)
 *
 * A primary tooth sits in the place of the permanent tooth that replaces it,
 * and its FDI number is exactly 40 higher: 51 is replaced by 11, 85 by 45.
 * That relationship is what lets the chart draw a primary tooth using its
 * successor's artwork instead of needing twenty more drawings.
 */

export const PERMANENT_TEETH = [
  18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28, 31, 32, 33, 34, 35, 36, 37, 38,
  41, 42, 43, 44, 45, 46, 47, 48,
];

export const PRIMARY_TEETH = [
  55, 54, 53, 52, 51, 61, 62, 63, 64, 65, 71, 72, 73, 74, 75, 81, 82, 83, 84, 85,
];

export const ALL_TEETH = [...PERMANENT_TEETH, ...PRIMARY_TEETH];

const PERMANENT_NAMES = {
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

const PRIMARY_NAMES = {
  55: 'Upper Right 2nd Primary Molar',
  54: 'Upper Right 1st Primary Molar',
  53: 'Upper Right Primary Canine',
  52: 'Upper Right Primary Lateral Incisor',
  51: 'Upper Right Primary Central Incisor',
  61: 'Upper Left Primary Central Incisor',
  62: 'Upper Left Primary Lateral Incisor',
  63: 'Upper Left Primary Canine',
  64: 'Upper Left 1st Primary Molar',
  65: 'Upper Left 2nd Primary Molar',
  75: 'Lower Left 2nd Primary Molar',
  74: 'Lower Left 1st Primary Molar',
  73: 'Lower Left Primary Canine',
  72: 'Lower Left Primary Lateral Incisor',
  71: 'Lower Left Primary Central Incisor',
  81: 'Lower Right Primary Central Incisor',
  82: 'Lower Right Primary Lateral Incisor',
  83: 'Lower Right Primary Canine',
  84: 'Lower Right 1st Primary Molar',
  85: 'Lower Right 2nd Primary Molar',
};

export const TOOTH_NAMES = { ...PERMANENT_NAMES, ...PRIMARY_NAMES };

/** The letter this tooth is called in the Universal system, for pedo charts. */
const UNIVERSAL_LETTERS = {
  55: 'A',
  54: 'B',
  53: 'C',
  52: 'D',
  51: 'E',
  61: 'F',
  62: 'G',
  63: 'H',
  64: 'I',
  65: 'J',
  75: 'K',
  74: 'L',
  73: 'M',
  72: 'N',
  71: 'O',
  81: 'P',
  82: 'Q',
  83: 'R',
  84: 'S',
  85: 'T',
};

export const universalLetter = (fdi) => UNIVERSAL_LETTERS[Number(fdi)] || null;

export function isPrimaryTooth(fdi) {
  const n = Number(fdi);
  const quadrant = Math.floor(n / 10);
  const position = n % 10;
  return quadrant >= 5 && quadrant <= 8 && position >= 1 && position <= 5;
}

/**
 * The permanent tooth that replaces this one, which is also the artwork the
 * chart borrows to draw it. Null for a tooth that is already permanent.
 */
export function successorOf(fdi) {
  return isPrimaryTooth(fdi) ? Number(fdi) - 40 : null;
}

export const toothName = (fdi) => TOOTH_NAMES[Number(fdi)] || `Tooth ${fdi}`;

/** How a tooth is written on screen: 63, or 63 (H) for a primary one. */
export function toothLabel(fdi) {
  const letter = universalLetter(fdi);
  return letter ? `${fdi} (${letter})` : String(fdi);
}

export const DENTITIONS = {
  permanent: { label: 'Adult', teeth: PERMANENT_TEETH },
  primary: { label: 'Child', teeth: PRIMARY_TEETH },
  mixed: { label: 'Mixed', teeth: ALL_TEETH },
};

export const teethForDentition = (mode) => (DENTITIONS[mode] || DENTITIONS.permanent).teeth;

/**
 * Which dentition a patient of this age is likely to have.
 *
 * Only a starting point - the chart lets anyone switch - but it means a
 * five-year-old's chart opens on their actual teeth instead of on a full adult
 * arch that does not exist yet. The boundaries are the usual ones: the first
 * permanent molars arrive around six, and the last primary teeth are normally
 * gone by about thirteen.
 */
export function dentitionForAge(age) {
  if (age === null || age === undefined || Number.isNaN(Number(age))) return 'permanent';
  const years = Number(age);
  if (years < 6) return 'primary';
  if (years < 13) return 'mixed';
  return 'permanent';
}

/** Whole years between a date of birth and today, or null if unknown. */
export function ageFromDateOfBirth(dob) {
  if (!dob) return null;
  const born = new Date(dob);
  if (Number.isNaN(born.getTime())) return null;
  const now = new Date();
  let years = now.getFullYear() - born.getFullYear();
  const monthDiff = now.getMonth() - born.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && now.getDate() < born.getDate())) years -= 1;
  return years >= 0 && years < 130 ? years : null;
}
