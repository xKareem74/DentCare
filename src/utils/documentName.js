/**
 * One naming convention for every document the app hands out.
 *
 *     Lab Request - Sara Ahmed - 2026-09-10.pdf
 *
 * What it is, who it is for, and when - in that order, so a folder of them
 * groups by kind, then by patient, then falls into date order. Before this,
 * each feature invented its own: some used underscores, some used the patient
 * code instead of the name, and anything saved from the print dialog came out
 * named after a temporary file, which is where the long strings of digits came
 * from.
 *
 * The date is the day the document was produced, not today's date at the time
 * anyone reads it, so a re-print of an old invoice can pass a date in.
 */

/**
 * Make a value safe to use as a filename.
 *
 * Strips the characters Windows and POSIX reject, plus the leading dots and
 * trailing spaces or dots that Windows silently eats. Deliberately keeps
 * non-Latin letters: half this clinic's patients have Arabic names, and
 * stripping them would leave a file called " - - 2026-09-10.pdf".
 */
export const safeFileName = (value) =>
  String(value ?? '')
    // Whitespace first: a tab is also a control character, and stripping it
    // before this would join two names into one word.
    .replace(/\s+/g, ' ')
    // eslint-disable-next-line no-control-regex
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '')
    // Again, because removing a slash from 'Sara / Ahmed' leaves two spaces.
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+/, '')
    .replace(/[.\s]+$/, '')
    .slice(0, 120)
    .trim();

/** A date as YYYY-MM-DD in the clinic's own timezone, not UTC. */
export const documentDate = (date = new Date()) => {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return documentDate(new Date());
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/**
 * Assemble a document name from the parts that are actually known.
 *
 * A part that is missing is left out rather than filled with a placeholder -
 * a lab request with no patient on it should read "Lab Request - 2026-09-10",
 * not "Lab Request - Patient - 2026-09-10".
 *
 * @param {string} kind         e.g. 'Invoice', 'Lab Request'
 * @param {string} [patientName]
 * @param {Date|string} [date]  defaults to today
 * @returns {string} the name, without an extension
 */
export const documentName = (kind, patientName, date = new Date()) =>
  [safeFileName(kind), safeFileName(patientName), documentDate(date)].filter(Boolean).join(' - ');

/** The same name, as a PDF filename. */
export const pdfFileName = (kind, patientName, date = new Date()) =>
  `${documentName(kind, patientName, date)}.pdf`;

/**
 * What each image category is called in a filename.
 *
 * The gallery's own labels, singular, because a filename names one thing.
 */
export const IMAGE_CATEGORY_LABELS = {
  xrays: 'X-ray',
  photos: 'Photo',
  scans: 'Scan',
  consent: 'Signed consent',
  other: 'Image',
};

/**
 * The name to give an image the moment it is uploaded.
 *
 * Cameras, phones and X-ray sensors all name their output after themselves -
 * IMG_4821, DSC00013, 20260910_103245 - so a patient's gallery was a wall of
 * strings that said nothing about what was in the picture or who it belonged
 * to. This puts an uploaded image under the same convention as every other
 * document the clinic hands out, which is also what it will be called if
 * anyone downloads it later.
 */
export const imageName = (category, patientName, date = new Date()) =>
  documentName(IMAGE_CATEGORY_LABELS[category] || IMAGE_CATEGORY_LABELS.other, patientName, date);

/**
 * `base`, or the first "base (n)" that nobody has taken.
 *
 * Eight X-rays uploaded in one go on the same day would otherwise all be
 * called the same thing, which is worse than the camera's names: at least
 * those were distinct.
 */
export const uniqueName = (base, taken) => {
  const used = taken instanceof Set ? taken : new Set(taken || []);
  if (!used.has(base)) return base;
  let n = 2;
  while (used.has(`${base} (${n})`)) n += 1;
  return `${base} (${n})`;
};

/** Content types we can name a file for, and what to call it. */
const IMAGE_EXTENSIONS = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'image/bmp': '.bmp',
  'image/tiff': '.tif',
  'image/svg+xml': '.svg',
  'image/heic': '.heic',
  'image/heif': '.heif',
};

/**
 * The extension a stored image's own content type calls for.
 *
 * Taken from the data itself rather than from the name, because the name is
 * now something a person chose and may well have no extension on it at all.
 */
export const imageExtension = (dataUrl, fallback = '.jpg') => {
  const match = /^data:([^;,]+)/.exec(String(dataUrl ?? ''));
  const mime = match ? match[1].toLowerCase() : null;
  return (mime && IMAGE_EXTENSIONS[mime]) || fallback;
};

/**
 * A stored name with the camera's extension taken off, so appending the right
 * one does not produce "IMG_4821.JPG.jpg".
 */
export const withoutImageExtension = (name) =>
  String(name ?? '').replace(/\.(jpe?g|png|gif|webp|bmp|tiff?|svg|heic|heif)$/i, '');

/** An image's filename for download: the name it carries, correctly suffixed. */
export const imageFileName = (name, dataUrl) =>
  `${safeFileName(withoutImageExtension(name)) || 'Image'}${imageExtension(dataUrl)}`;

/** First and last name as one string, for the naming helpers above. */
export const patientFullName = (patient) =>
  `${patient?.first_name || ''} ${patient?.last_name || ''}`.trim();

export default documentName;
