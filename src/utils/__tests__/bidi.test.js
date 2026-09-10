import { hasArabic, tracking, bidiFieldSx, bidiTextSx, bidiInputProps } from '../bidi';

describe('hasArabic', () => {
  it('finds Arabic on its own and mixed into English', () => {
    expect(hasArabic('تجنب')).toBe(true);
    expect(hasArabic('crown على 16')).toBe(true);
  });

  it('does not fire on Latin, digits or punctuation', () => {
    expect(hasArabic('AVOID')).toBe(false);
    expect(hasArabic('Tooth 16 — shade A2')).toBe(false);
  });

  it('treats nothing as not Arabic', () => {
    expect(hasArabic(null)).toBe(false);
    expect(hasArabic(undefined)).toBe(false);
    expect(hasArabic('')).toBe(false);
  });
});

describe('tracking', () => {
  // Letter-spacing is what shattered the Arabic headings on the instruction
  // sheets: the fallback PDF renderer redraws letter-spaced text one character
  // at a time, and Arabic letters join.
  it('drops the tracking when the text is Arabic', () => {
    expect(tracking('تجنب')).toBe('letter-spacing:normal;');
    expect(tracking('تواصل معنا فوراً')).toBe('letter-spacing:normal;');
  });

  it('drops it for a heading that only partly contains Arabic', () => {
    expect(tracking('AVOID / تجنب')).toBe('letter-spacing:normal;');
  });

  it('keeps it for Latin text, at the amount asked for', () => {
    expect(tracking('AVOID')).toBe('letter-spacing:0.05em;');
    expect(tracking('DentCare', '-0.02em')).toBe('letter-spacing:-0.02em;');
  });
});

describe('the shared bidi style objects', () => {
  it('sets per-line direction on typed fields and on text read back', () => {
    expect(bidiInputProps).toEqual({ dir: 'auto' });
    expect(bidiFieldSx['& textarea, & input'].unicodeBidi).toBe('plaintext');
    expect(bidiTextSx.unicodeBidi).toBe('plaintext');
    // Read-back also has to keep the line breaks the typist put in.
    expect(bidiTextSx.whiteSpace).toBe('pre-wrap');
  });
});
