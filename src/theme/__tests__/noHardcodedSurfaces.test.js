/**
 * Colours that must come from the theme.
 *
 * Dark mode shipped and was about three-quarters built: the palette existed, a
 * toggle existed, and hundreds of colours were written straight into
 * components — so the appointment time picker stayed a bright white panel
 * inside a dark window, and six separate hand-written status maps stayed
 * light-mode blue and green whatever theme the screen was in.
 *
 * Not every literal is a bug, which is why this checks specific files rather
 * than counting hexes across the codebase:
 *
 *   - print templates are laid out for paper, which is white whatever the
 *     screen is doing;
 *   - toothPathData.js is generated from an Inkscape drawing and is clip-path
 *     boilerplate, not colour;
 *   - a provider's chosen colour, an expense category's colour and a reminder
 *     type's colour are *data* the user picked, not theme;
 *   - the empty-state illustrations are translucent brand tints, which read on
 *     either ground.
 *
 * What is listed below is screen surface, and has to follow the theme.
 */

const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..', '..');

/** Files whose on-screen styling must carry no colour literals at all. */
const MUST_BE_THEMED = [
  'components/Common/TimeSlotGrid.js',
  'components/PatientDetail/DentalChart.js',
  'components/PatientDetail/Billing.js',
];

/**
 * Source with comments removed.
 *
 * These files explain what they replaced, and several of those explanations
 * quote the hexes that used to be there. A check that reads the prose as code
 * would punish the comment for describing the bug it documents.
 */
const withoutComments = (source) =>
  source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

const hexes = (file) => {
  const source = withoutComments(fs.readFileSync(path.join(SRC, file), 'utf8'));
  return source.match(/#[0-9A-Fa-f]{6}\b/g) || [];
};

describe('screen surfaces follow the theme', () => {
  MUST_BE_THEMED.forEach((file) => {
    it(`${file} has no colour literals`, () => {
      expect(hexes(file)).toEqual([]);
    });
  });
});

describe('status colours have one home', () => {
  const statusTokens = fs.readFileSync(path.join(SRC, 'theme', 'statusTokens.js'), 'utf8');

  it('covers every kind of status the app shows', () => {
    [
      'APPOINTMENT_TONES',
      'BILLING_TONES',
      'PAYMENT_PLAN_TONES',
      'CLAIM_TONES',
      'TREATMENT_TONES',
    ].forEach((map) => expect(statusTokens).toContain(map));
  });

  it('names palette roles, never hexes', () => {
    // The whole point: a tone is 'success', not '#059669', so it resolves
    // differently in each mode.
    //
    // Comments are stripped first — the file's own header quotes the two hexes
    // that used to disagree, and that history is worth keeping.
    const code = withoutComments(statusTokens);
    expect(code.match(/#[0-9A-Fa-f]{6}\b/g)).toBeNull();
  });

  it('no longer has a competing copy in the treatment screens', () => {
    ['components/PatientDetail/TreatmentPlan.js', 'components/LabRequests/LabRequests.js'].forEach(
      (file) => {
        const source = fs.readFileSync(path.join(SRC, file), 'utf8');
        // The status maps in these files must carry labels, not colours.
        const statusBlock = source.slice(
          source.indexOf('const statusConfig'),
          source.indexOf('};', source.indexOf('const statusConfig'))
        );
        expect(statusBlock).not.toMatch(/#[0-9A-Fa-f]{6}/);
      }
    );
  });
});

describe('the palette is generated, not written twice', () => {
  const themeSource = fs.readFileSync(path.join(SRC, 'theme.js'), 'utf8');

  it('builds both modes from one function', () => {
    expect(themeSource).toContain('function buildPalette(mode)');
    expect(themeSource).toContain("buildPalette('light')");
    expect(themeSource).toContain("buildPalette('dark')");
  });

  it('declares each semantic role once', () => {
    // Two literal palettes meant "warning" was defined in two places and could
    // drift. There should now be exactly one `warning:` key — inside colors.
    const warningKeys = (themeSource.match(/^\s{2}warning: \{/gm) || []).length;
    expect(warningKeys).toBe(1);
  });
});
