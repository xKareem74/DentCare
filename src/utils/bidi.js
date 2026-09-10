/**
 * Free text that mixes Arabic and English.
 *
 * Notes here routinely mix the two - an Arabic sentence with an English
 * material or tooth name inside it. A field locked to one direction reorders
 * that as you type: the Latin words slide to the end of the line instead of
 * staying between the Arabic ones. `unicode-bidi: plaintext` resolves the
 * direction of each line from that line's own first letter, which is what the
 * person typing expects to see.
 *
 * Pair `bidiFieldSx` with `bidiInputProps` on a TextField; use
 * `bidiTextSx` wherever the same text is read back, which also keeps the line
 * breaks the typist put in.
 */

export const bidiInputProps = { dir: 'auto' };

export const bidiFieldSx = {
  '& textarea, & input': { unicodeBidi: 'plaintext', textAlign: 'start' },
};

export const bidiTextSx = {
  whiteSpace: 'pre-wrap',
  unicodeBidi: 'plaintext',
  textAlign: 'start',
};

/**
 * Does this text contain Arabic?
 *
 * Used to decide where letter-spacing is safe. Arabic is a joined script, and
 * html2canvas - the PDF renderer in the browser build - redraws letter-spaced
 * text one character at a time. That pulls the joins apart and drops the
 * letters on top of each other, which is what the Arabic section headings on
 * the instruction sheets looked like. Tracking is a Latin flourish that Arabic
 * does not use anyway, so the rule is simply: none on anything that may carry
 * Arabic.
 */
const ARABIC = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;

export const hasArabic = (value) => ARABIC.test(String(value ?? ''));

/** A `letter-spacing` declaration, dropped when the text may be Arabic. */
export const tracking = (text, amount = '0.05em') =>
  hasArabic(text) ? 'letter-spacing:normal;' : `letter-spacing:${amount};`;
