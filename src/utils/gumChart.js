/**
 * The sums behind a gum chart.
 *
 * Six places are measured round each tooth: three on the outside and three on
 * the inside, kept in the order they are drawn, left to right.
 */
export const DEEP = 4; // needs watching
export const VERY_DEEP = 6; // needs treating

export const UPPER = [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28];
export const LOWER = [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38];

export const emptyTooth = () => ({
  depth: Array(6).fill(''),
  gum: Array(6).fill(''),
  bleed: Array(6).fill(false),
  loose: 0,
});

/** A typed measurement: whole millimetres, 0 to 15, or empty. */
export const cleanMm = (value) => {
  const digits = String(value).replace(/\D/g, '').slice(0, 2);
  return digits === '' ? '' : Math.min(15, Number(digits));
};

export const isEmptyTooth = (tooth) =>
  !tooth ||
  (tooth.depth.every((v) => v === '') &&
    tooth.gum.every((v) => v === '') &&
    !tooth.bleed.some(Boolean) &&
    !tooth.loose);

export function summarise(data = {}) {
  let measured = 0;
  let deep = 0;
  let veryDeep = 0;
  let bleeding = 0;
  let deepest = 0;
  Object.values(data).forEach((tooth) => {
    tooth.depth.forEach((mm, i) => {
      if (mm === '' || mm === null || mm === undefined) return;
      measured += 1;
      if (tooth.bleed[i]) bleeding += 1;
      if (mm >= DEEP) deep += 1;
      if (mm >= VERY_DEEP) veryDeep += 1;
      deepest = Math.max(deepest, mm);
    });
  });
  return {
    measured,
    deep,
    veryDeep,
    deepest,
    bleeding: measured > 0 ? Math.round((bleeding / measured) * 100) : 0,
  };
}
