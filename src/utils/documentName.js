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

/** First and last name as one string, for the naming helpers above. */
export const patientFullName = (patient) =>
  `${patient?.first_name || ''} ${patient?.last_name || ''}`.trim();

export default documentName;
