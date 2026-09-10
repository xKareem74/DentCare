import { generateLabRequestHTML } from '../LabRequestPrint';

/**
 * Instructions are the one free-text field on the form, and the one place the
 * technician reads a sentence rather than a code.
 *
 * These assert on the markup, not on the stylesheet, because the PDF is a
 * screenshot taken by html2canvas rather than a print of this page, and
 * html2canvas rebuilds every stylesheet before it renders. A block per line
 * and dir="auto" survive that; a `white-space` rule is not worth betting on.
 */
describe('generateLabRequestHTML - special instructions', () => {
  const build = (instructions) =>
    generateLabRequestHTML({ patient_name: 'Sara', special_instructions: instructions });

  // The box's contents sit on one line of the template, whatever is in them.
  const instructionsBox = (html) => {
    const match = html.match(/<div class="instructions-box">\s*([^\n]*)/);
    return match ? match[1] : '';
  };

  it('gives every typed line its own block, so the sheet keeps its shape', () => {
    const box = instructionsBox(build('Shade A2\nPolish high\nReturn Tuesday'));

    expect(box).toContain('<div dir="auto" style="text-align:left">Shade A2</div>');
    expect(box).toContain('<div dir="auto" style="text-align:left">Polish high</div>');
    expect(box).toContain('<div dir="auto" style="text-align:left">Return Tuesday</div>');
  });

  it('keeps a blank line between two instructions rather than dropping it', () => {
    expect(instructionsBox(build('First\n\nSecond'))).toContain(
      '<div dir="auto" style="text-align:left">&nbsp;</div>'
    );
  });

  it('splits on Windows line endings too', () => {
    const box = instructionsBox(build('First\r\nSecond'));

    expect(box).toContain('<div dir="auto" style="text-align:left">First</div>');
    expect(box).toContain('<div dir="auto" style="text-align:left">Second</div>');
    // A stray carriage return left in the text would print as a blank line.
    expect(box).not.toContain('\r');
  });

  it('lets a line take the direction of its own first letter, but not its edge', () => {
    // dir="auto" per line is what keeps an English word sitting between two
    // Arabic ones. The pinned alignment is what stops the Arabic line from
    // right-aligning away from the rest of the list.
    const box = instructionsBox(build('\u0637\u0642\u0645 crown\nPolish high'));

    expect(box).toContain(`<div dir="auto" style="text-align:left">\u0637\u0642\u0645 crown</div>`);
    expect(box).toContain('<div dir="auto" style="text-align:left">Polish high</div>');
  });

  it('escapes markup instead of interpolating it raw', () => {
    const html = build('<script>alert(1)</script>');

    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toContain('<script>alert(1)</script>');
  });

  it('falls back to a dash when there are no instructions', () => {
    expect(build('')).toMatch(/instructions-box">\s*\u2014/);
  });
});
