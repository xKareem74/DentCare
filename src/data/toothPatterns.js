import { SVG_DEFS } from '../components/PatientDetail/toothPathData';

/**
 * The crown stripe pattern, in both states.
 *
 * The tooth artwork ships one striped pattern, "Wave 3", drawn in red — the
 * colour for work that still needs doing. A completed crown wants the same
 * stripes in green, so a green twin of the pattern is built once at startup:
 * "Wave 3" is cloned as "Wave3Done" recoloured, and every child patternNN that
 * references it is cloned as patternNNc referencing the green one. Painting a
 * completed crown is then a matter of swapping the fill URL rather than
 * abandoning the stripes for a flat colour.
 *
 * This lived inside DentalChart, which meant the tooth picker rendered the raw
 * defs and had no green patterns at all — asking for one would have produced a
 * broken fill reference and a tooth painted with nothing.
 */

export const COMPLETED_CROWN_DEFS = (() => {
  const baseMatch = SVG_DEFS.match(/<pattern[\s\S]*?id="Wave 3">[\s\S]*?<\/pattern>/);
  if (!baseMatch) return '';
  const greenBase = baseMatch[0]
    .replace('id="Wave 3"', 'id="Wave3Done"')
    .replace('fill:#ff0000', 'fill:#059669');

  const childRegex = /<pattern\s[\s\S]*?href="#Wave 3"[\s\S]*?id="(pattern\d+)"[\s\S]*?\/>/g;
  let children = '';
  let m;
  while ((m = childRegex.exec(SVG_DEFS)) !== null) {
    children +=
      m[0].replace(`id="${m[1]}"`, `id="${m[1]}c"`).replace('href="#Wave 3"', 'href="#Wave3Done"') +
      '\n';
  }
  return greenBase + '\n' + children;
})();

/** Every pattern definition, red and green, ready to drop into a <defs>. */
export const ALL_TOOTH_DEFS = SVG_DEFS.replace(/<\/?defs[^>]*>/g, '') + COMPLETED_CROWN_DEFS;

/** Point a crown's striped fill at the green twin. */
export const toCompletedPattern = (fill) =>
  typeof fill === 'string' ? fill.replace(/url\(#(pattern\d+)\)/, 'url(#$1c)') : fill;

export const STATUS_COLORS = {
  incomplete: '#DC2626',
  completed: '#059669',
};

export default ALL_TOOTH_DEFS;
