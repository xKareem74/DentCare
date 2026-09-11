/**
 * Escape a value for insertion into printed HTML.
 *
 * Free text typed by staff reaches these templates as a string, so an
 * apostrophe-laden note or a stray `<` would otherwise break the layout.
 */
export const escapeHtml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/**
 * A4 at 96dpi, which is the size the print templates are laid out for.
 */
const SHEET_W = 794;
const SHEET_H = 1123;

/**
 * Print a document in the browser build, where there is no main process.
 *
 * This used to open a popup window. A popup is exactly what a phone or tablet
 * blocks by default, so over the clinic wifi the print button did nothing but
 * raise "allow pop-ups for this site". A same-origin iframe needs no
 * permission and cannot be blocked.
 *
 * The name the print dialog offers under "Save as PDF" comes from the *top*
 * document's title in Chromium - not from the frame actually being printed -
 * which is why a lab request saved from a tablet came out called "DentCare -
 * Clinic System", or on iOS nothing at all. So the page title becomes the
 * document's own name for as long as the dialog is open, and goes back
 * afterwards.
 */
function printInFrame(html, filename) {
  return new Promise((resolve) => {
    const frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    frame.style.cssText = `position:fixed;left:-10000px;top:0;border:0;width:${SHEET_W}px;height:${SHEET_H}px`;
    document.body.appendChild(frame);

    const previousTitle = document.title;
    const previousFocus = document.activeElement;
    let started = false;

    const start = () => {
      if (started) return;
      started = true;
      try {
        // The dialog reads the title at the moment it opens, so this has to be
        // set before print() and cannot be restored until it has closed.
        if (filename) document.title = String(filename).replace(/\.pdf$/i, '');
        frame.contentWindow.focus();
        frame.contentWindow.print();
        resolve({ success: true });
      } catch (err) {
        resolve({ success: false, failureReason: err.message });
      }
      // print() blocks until the dialog closes on the desktop but not on iOS,
      // so the tidy-up waits rather than pulling the page out from under it.
      setTimeout(() => {
        document.title = previousTitle;
        if (frame.parentNode) frame.parentNode.removeChild(frame);
        if (previousFocus && previousFocus.focus) previousFocus.focus();
      }, 1000);
    };

    const doc = frame.contentDocument;
    doc.open();
    doc.write(html);
    doc.close();

    // Images and webfonts have to have landed before the printer takes its
    // snapshot, or the sheet comes out with holes in it. The timer is the
    // backstop for the browsers that never fire load on a written document.
    frame.onload = () => setTimeout(start, 150);
    setTimeout(start, 600);
  });
}

/**
 * Print a standalone HTML document.
 *
 * The desktop app denies every popup for security, so the old
 * `window.open('', '_blank').document.write(...)` returned null and threw a
 * TypeError — invoice, dental chart and report printing were all dead in the
 * packaged app. There, main renders and prints the HTML in a hidden window.
 *
 * In the LAN browser build there is no main process, so it prints from a
 * hidden iframe instead.
 *
 * `options.filename` is the name the document should carry - the print dialog
 * offers it as the filename when the user picks Save as PDF, so it is worth
 * setting on every call.
 *
 * @returns {Promise<{success: boolean, failureReason?: string}>}
 */
export async function printHtml(html, options = {}) {
  if (window.electronAPI?.print?.html) {
    return window.electronAPI.print.html(html, options);
  }

  return printInFrame(html, options.filename);
}

/**
 * Open a link outside the app. The renderer cannot navigate away from file:,
 * so in the desktop build main opens it; in a browser this is a normal link.
 */
export async function openExternal(url) {
  if (window.electronAPI?.openExternal) {
    return window.electronAPI.openExternal(url);
  }
  window.open(url, '_blank', 'noopener,noreferrer');
  return { success: true };
}

export default printHtml;
