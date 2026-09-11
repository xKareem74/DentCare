/**
 * Saving a document as a PDF must not disturb the app it was saved from.
 *
 * On a network device there is no main process to render the PDF, so the app
 * falls back to photographing the sheet with html2canvas. That fallback used
 * to drop the whole sheet - `<head>`, `<style>` and all - into a `<div>` on
 * the live page. A `<style>` inserted that way is not scoped to the div: it
 * applies to the entire document. So for the seconds a phone spent taking the
 * picture, the sheet's own reset ran against the app, and the screen collapsed
 * and sprang back. That is the glitch people reported when they tapped Save as
 * PDF over the clinic wifi.
 */
// Recorded at the moment of the snapshot: removing the frame afterwards
// discards its document, so the element is not worth keeping a handle on.
const mockCaptured = { shots: [] };

jest.mock('html2canvas', () => ({
  __esModule: true,
  default: jest.fn(async (element) => {
    mockCaptured.shots.push({
      inOwnDocument: element.ownerDocument !== globalThis.document,
      title: element.ownerDocument.title,
      text: element.textContent,
      // The sheet's stylesheet has to be where the sheet is, not in the app.
      appStyles: globalThis.document.querySelectorAll('style').length,
      ownStyles: element.ownerDocument.querySelectorAll('style').length,
    });
    return {
      width: 1588,
      height: 2246,
      toDataURL: () => 'data:image/jpeg;base64,AAAA',
    };
  }),
}));

jest.mock('jspdf', () => ({
  __esModule: true,
  default: class {
    addImage() {}
    addPage() {}
    output() {
      return new Blob(['pdf'], { type: 'application/pdf' });
    }
  },
}));

import { generatePDF } from '../pdfUtils';

const SHEET = `<!DOCTYPE html>
<html lang="en">
<head><title>Lab Request</title><style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { padding: 12px; max-width: 760px; font-size: 13px; }
</style></head>
<body><div class="probe">Zirconia Crown</div></body>
</html>`;

describe('generatePDF - the canvas fallback used on network devices', () => {
  const realElectronAPI = window.electronAPI;

  beforeEach(() => {
    mockCaptured.shots = [];
    // A browser on the clinic wifi has no PDF bridge; that is what sends it
    // down this path in the first place.
    window.electronAPI = { ...realElectronAPI, pdf: undefined };
  });

  afterEach(() => {
    window.electronAPI = realElectronAPI;
    document.body.innerHTML = '';
  });

  it('photographs the sheet inside its own document, not the live page', async () => {
    await generatePDF(SHEET, 'Lab Request.pdf');

    expect(mockCaptured.shots).toHaveLength(1);
    const shot = mockCaptured.shots[0];
    expect(shot.inOwnDocument).toBe(true);
    expect(shot.title).toBe('Lab Request');
    expect(shot.text).toContain('Zirconia Crown');
  });

  it('keeps the sheet stylesheet with the sheet, out of the running app', async () => {
    const appStylesBefore = document.querySelectorAll('style').length;

    await generatePDF(SHEET, 'Lab Request.pdf');

    // Even mid-render, while the frame is still on the page.
    expect(mockCaptured.shots[0].appStyles).toBe(appStylesBefore);
    expect(mockCaptured.shots[0].ownStyles).toBe(1);
  });

  it('leaves no stylesheet of its own behind in the app', async () => {
    const before = document.querySelectorAll('style').length;

    await generatePDF(SHEET, 'Lab Request.pdf');

    expect(document.querySelectorAll('style')).toHaveLength(before);
    // Nor the container it rendered into.
    expect(document.querySelectorAll('iframe')).toHaveLength(0);
  });

  it('tidies the frame away even when the render fails', async () => {
    const html2canvas = require('html2canvas').default;
    html2canvas.mockRejectedValueOnce(new Error('canvas unavailable'));

    await expect(generatePDF(SHEET, 'Lab Request.pdf')).rejects.toThrow('canvas unavailable');
    expect(document.querySelectorAll('iframe')).toHaveLength(0);
  });
});
