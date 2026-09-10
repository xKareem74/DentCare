import { fitToPages, REMAINDER_TOLERANCE_MM, declaredDirection } from '../pdfUtils';

const A4 = 297;

/**
 * These numbers are the real measured heights of the instruction sheets, taken
 * by rendering each one and measuring it. Seven of them used to spill onto a
 * second page carrying between 1mm and 34mm of content - a page that reads as
 * blank.
 */
describe('fitToPages', () => {
  it('leaves a sheet that already fits alone', () => {
    expect(fitToPages(235.92, A4)).toBe(1);
    expect(fitToPages(286.44, A4)).toBe(1);
  });

  it('pulls a sheet that spills by a hair back onto one page', () => {
    // post_whitening bilingual: 298.07mm, spilling by barely a millimetre.
    const scale = fitToPages(298.07, A4);
    expect(scale).toBeLessThan(1);
    expect(298.07 * scale).toBeLessThanOrEqual(A4 + 0.001);
  });

  it('pulls back a sheet that spills by a few centimetres', () => {
    // post_extraction bilingual: 320.03mm.
    const scale = fitToPages(320.03, A4);
    expect(scale).toBeLessThan(1);
    expect(320.03 * scale).toBeLessThanOrEqual(A4 + 0.001);
  });

  it('refuses to squeeze a genuinely two-page sheet', () => {
    // post_perio_surgery bilingual: 349.65mm needs 15% off to fit one page,
    // which would leave the text too small to be an instruction.
    expect(fitToPages(349.65, A4)).toBe(1);
  });

  it('never shrinks past nine tenths', () => {
    for (let h = 298; h < 900; h += 1) {
      expect(fitToPages(h, A4)).toBeGreaterThanOrEqual(0.9);
      expect(fitToPages(h, A4)).toBeLessThanOrEqual(1);
    }
  });

  it('leaves an exact multiple of the page alone', () => {
    expect(fitToPages(A4, A4)).toBe(1);
    expect(fitToPages(A4 * 2, A4)).toBe(1);
  });

  it('does not divide by zero or trip on nonsense', () => {
    expect(fitToPages(0, A4)).toBe(1);
    expect(fitToPages(100, 0)).toBe(1);
    expect(fitToPages(NaN, A4)).toBe(1);
  });

  it('tolerates a sliver rather than calling it a page', () => {
    expect(REMAINDER_TOLERANCE_MM).toBeGreaterThan(0);
    // A sheet a whisker under two full pages is two pages, not three.
    expect(fitToPages(A4 * 2 - 0.5, A4)).toBe(1);
  });
});

describe('declaredDirection', () => {
  it('finds an RTL document', () => {
    expect(declaredDirection('<!DOCTYPE html>\n<html lang="ar" dir="rtl">\n<head>')).toBe('rtl');
  });

  it('finds an LTR document, and unquoted or oddly-spaced attributes', () => {
    expect(declaredDirection('<html lang="en" dir="ltr">')).toBe('ltr');
    expect(declaredDirection('<html dir=rtl>')).toBe('rtl');
    expect(declaredDirection('<html  DIR = "RTL" >')).toBe('rtl');
  });

  it('returns nothing when the document does not say', () => {
    expect(declaredDirection('<html><body>hi</body></html>')).toBeNull();
    expect(declaredDirection('')).toBeNull();
    expect(declaredDirection(null)).toBeNull();
  });

  it('is not fooled by a dir on some other element', () => {
    expect(declaredDirection('<html>\n<body><div dir="rtl">x</div>')).toBeNull();
  });
});
