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
 * Print a standalone HTML document.
 *
 * The desktop app denies every popup for security, so the old
 * `window.open('', '_blank').document.write(...)` returned null and threw a
 * TypeError — invoice, dental chart and report printing were all dead in the
 * packaged app. There, main renders and prints the HTML in a hidden window.
 *
 * In the LAN browser build there is no main process and popups work normally,
 * so it falls back to the original approach.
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

  const popup = window.open('', '_blank');
  if (!popup) {
    throw new Error(
      'Your browser blocked the print window. Allow pop-ups for this site and try again.'
    );
  }
  popup.document.write(html);
  popup.document.close();
  popup.focus();
  popup.print();
  return { success: true };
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
