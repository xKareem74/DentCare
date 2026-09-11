import { generateLabRequestHTML, printLabRequest } from '../LabRequestPrint';

/**
 * Instructions are the one free-text field on the form, and the one place the
 * technician reads a sentence rather than a code.
 *
 * These assert on the markup rather than the stylesheet: on a network device
 * the PDF is a screenshot taken by html2canvas, which rebuilds every
 * stylesheet before it renders. A block per line and dir="auto" survive that;
 * a `white-space` rule is not worth betting on.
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

describe('generateLabRequestHTML - the printed page', () => {
  const build = (request = {}, clinic = {}) =>
    generateLabRequestHTML({ patient_name: 'Sara Ahmed', ...request }, clinic);

  it('opens on the doctype, with nothing in front of it', () => {
    // A single space before <!DOCTYPE> puts the browser in quirks mode, where
    // the box model shifts under the whole sheet and the page budget below
    // stops holding.
    expect(build().startsWith('<!DOCTYPE html>')).toBe(true);
  });

  it('sets its own A4 page box rather than leaving it to the printer', () => {
    expect(build()).toContain('@page { size: A4; margin: 10mm; }');
  });

  it('drops the on-screen body padding when printing, so it is not paid twice', () => {
    // The @page margin and a 12px body padding stacked is what tipped the
    // footer of a full work order onto a second, near-empty page.
    expect(build()).toMatch(/@media print \{[\s\S]*body \{ padding: 0; max-width: none; \}/);
  });

  it('keeps the arch, the signature block and a shade row off a page break', () => {
    const html = build();

    expect(html).toMatch(
      /\.work-banner, \.chart-wrap, \.signature-section, \.footer, tr \{\s*break-inside: avoid/
    );
    expect(html).toContain('.section-title { break-after: avoid');
  });

  it('carries the document name as its title, which is what names the saved PDF', () => {
    expect(build()).toContain('<title>Lab Request - Sara Ahmed - ');
  });

  it('escapes the names typed by staff instead of interpolating them raw', () => {
    const html = build(
      { patient_name: 'A <b>Bold</b> Name', lab_name: 'Lab & Co', request_type: '<i>Crown</i>' },
      { name: '<script>alert(1)</script>' }
    );

    expect(html).toContain('A &lt;b&gt;Bold&lt;/b&gt; Name');
    expect(html).toContain('Lab &amp; Co');
    expect(html).toContain('&lt;i&gt;Crown&lt;/i&gt;');
    expect(html).not.toContain('<script>alert(1)</script>');
  });
});

describe('printLabRequest', () => {
  const request = { id: 7, patient_name: 'Sara Ahmed' };
  // setupTests pins a shared electronAPI on window; `delete` does not take, so
  // put the original back rather than assuming it went away.
  const realElectronAPI = window.electronAPI;

  afterEach(() => {
    window.electronAPI = realElectronAPI;
    jest.restoreAllMocks();
  });

  it('hands the job to the main process in the desktop app', async () => {
    const html = jest.fn().mockResolvedValue({ success: true });
    window.electronAPI = { print: { html } };

    await printLabRequest(request, {});

    expect(html).toHaveBeenCalledTimes(1);
    const [markup, options] = html.mock.calls[0];
    expect(markup).toContain('Laboratory Work Order');
    // The renderer cannot print in the packaged app, and main names the job
    // from this - which is the name the Save as PDF dialog then offers.
    expect(options.filename).toMatch(/^Lab Request - Sara Ahmed - \d{4}-\d{2}-\d{2}$/);
  });

  it('prints from a frame in the browser build, without asking for a popup', async () => {
    // A tablet on the clinic wifi blocks popups by default, so the old
    // window.open path meant the print button did nothing at all there.
    // The browser build has no print bridge - that is the whole difference.
    window.electronAPI = { ...realElectronAPI, print: undefined };
    const open = jest.spyOn(window, 'open').mockReturnValue(null);
    const frames = [];
    const realAppend = document.body.appendChild.bind(document.body);
    jest.spyOn(document.body, 'appendChild').mockImplementation((node) => {
      const added = realAppend(node);
      if (node.tagName === 'IFRAME') {
        frames.push(node);
        // jsdom has no printer; the title swap is the part worth checking.
        node.contentWindow.print = jest.fn();
      }
      return added;
    });

    const before = document.title;
    jest.useFakeTimers();
    const printing = printLabRequest(request, {});
    await jest.advanceTimersByTimeAsync(700);
    const result = await printing;

    expect(open).not.toHaveBeenCalled();
    expect(frames).toHaveLength(1);
    expect(frames[0].contentWindow.print).toHaveBeenCalled();
    expect(result.success).toBe(true);

    // Chromium takes the name it offers under Save as PDF from the *top*
    // document's title, not the frame's, so the app's title has to be the
    // document's own name for as long as the dialog is up.
    expect(document.title).toMatch(/^Lab Request - Sara Ahmed - \d{4}-\d{2}-\d{2}$/);

    // And go back afterwards, along with the frame.
    await jest.advanceTimersByTimeAsync(1100);
    expect(document.title).toBe(before);
    expect(document.querySelector('iframe[aria-hidden="true"]')).toBeNull();
    jest.useRealTimers();
  });
});
