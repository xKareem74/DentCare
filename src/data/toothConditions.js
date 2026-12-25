/**
 * The one definition of what can be marked on a tooth.
 *
 * The dental chart and the tooth picker each carried their own list and had
 * drifted three ways: `missing` was #6B7280 on the chart and #9e9e9e in the
 * picker, `bridge` existed only on the chart so a bridged tooth showed no
 * colour in the picker, and `decay` existed only in the picker — a state
 * nothing could ever set, sitting in its legend as though it could.
 *
 * Same reasoning as theme/statusTokens.js: two copies of the same vocabulary
 * will always end up disagreeing, and the disagreement shows up as the same
 * tooth looking different on two screens.
 *
 * Chart-specific presentation — the SVG icons and keyboard shortcuts — stays
 * in DentalChart, which is the only screen that needs it. This file is the
 * vocabulary: what exists, what it is called, and what colour it is.
 */

export const TOOTH_CONDITIONS = [
  { id: 'healthy', label: 'Healthy', color: '#10B981' },
  { id: 'filling', label: 'Filling', color: '#8B5CF6' },
  { id: 'crown', label: 'Crown', color: '#F59E0B' },
  { id: 'rootCanal', label: 'Root Canal', color: '#EC4899' },
  { id: 'bridge', label: 'Bridge', color: '#F97316' },
  { id: 'implant', label: 'Implant', color: '#06B6D4' },
  { id: 'extraction', label: 'Extraction', color: '#991B1B' },
  { id: 'missing', label: 'Missing', color: '#6B7280' },
];

/**
 * Conditions that replace everything else on a tooth. A missing tooth cannot
 * also have a filling.
 */
export const EXCLUSIVE_CONDITIONS = ['missing', 'implant', 'extraction'];

/**
 * Has this condition been carried out?
 *
 * Two vocabularies reach the stored chart. The treatment-plan sync writes
 * 'needs' and 'done'; DentalChart converts those to 'incomplete' and
 * 'completed' when it loads, and saves them back that way. A given chart can
 * therefore hold either spelling depending on what last wrote it, so anything
 * reading status has to accept both.
 */
export const isConditionDone = (status) => status === 'done' || status === 'completed';

export default TOOTH_CONDITIONS;
