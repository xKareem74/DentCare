/**
 * CSV export, in one place.
 *
 * Eight export paths across seven components each built their own string and
 * repeated the same download boilerplate, and most shared the same three bugs:
 * only some columns were quoted, there was no UTF-8 byte order mark, and
 * nothing guarded against formula injection.
 */

// Excel and Sheets treat a cell beginning with one of these as a formula, so a
// patient named `=HYPERLINK(...)` executes when the file is opened. Prefixing
// with an apostrophe is the standard mitigation: the cell reads as text, and
// the apostrophe is not shown.
const FORMULA_LEAD = /^[=+\-@\t\r]/;

/**
 * Quote one cell. Every field is quoted rather than only the ones that look
 * risky — a name like "Smith, Jane" or a phone field holding two numbers used
 * to shift every following column.
 */
export function escapeCell(value) {
  if (value === null || value === undefined) return '""';
  let text = String(value);
  if (FORMULA_LEAD.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

/**
 * Build a CSV document.
 *
 * Starts with a byte order mark, without which Excel reads the file as the
 * local codepage and mangles any non-ASCII name — and this app ships Arabic
 * patient instruction templates, so Arabic names are expected. Rows end CRLF,
 * which is what the CSV spec and Excel both want.
 *
 * Then `sep=,`. Excel does not take the comma in "comma separated values" as a
 * given: it uses whatever list separator the machine's region names, and plenty
 * of regions — Egypt among them — say semicolon. On those machines a correct
 * comma-separated file opens with every row crammed into column A. This line is
 * Excel's own instruction for which separator to expect. Tools that do not
 * recognise it show one stray first row, a far smaller problem than an
 * unreadable export.
 */
export function toCsv(headers, rows) {
  const lines = [headers, ...rows].map((row) => row.map(escapeCell).join(','));
  // \ufeff written as an escape rather than a literal: an invisible character
  // is too easy to lose in an edit, and losing it breaks non-ASCII names.
  return `\ufeffsep=,\r\n${lines.join(`\r\n`)}\r\n`;
}

/** Build a CSV and hand it to the browser as a download. */
export function downloadCsv(filename, headers, rows) {
  const blob = new Blob([toCsv(headers, rows)], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export default downloadCsv;
