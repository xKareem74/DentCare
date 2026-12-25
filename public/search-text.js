/**
 * One definition of what a search matches, shared by the database and screens.
 *
 * Top search compared the whole query with one column at a time, so a full name
 * found nobody. Arabic was compared letter for letter, so احمد missed أحمد:
 * people leave the hamza off when typing, and that is not a different name.
 *
 * Lives in public/ for the same reason as billing-math.js.
 */

function normalise(value) {
  return (
    String(value ?? '')
      // Splits letter+mark pairs (أ إ آ ؤ ئ é) so the marks can be dropped.
      .normalize('NFKD')
      .replace(/[\p{M}\u0640]/gu, '')
      .replace(/ٱ/g, 'ا')
      .replace(/ى/g, 'ي')
      .replace(/ة/g, 'ه')
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
      .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim()
  );
}

/** Without spaces and phone punctuation, so 0100-123 finds 0100 123. */
const compact = (text) => text.replace(/[\s\-()+.]/g, '');

/**
 * True when every word of the query appears somewhere in the fields, in any
 * order. An empty query matches everything.
 */
function matchesSearch(query, fields) {
  const q = normalise(query);
  if (!q) return true;
  const texts = fields.map(normalise).filter(Boolean);
  const all = texts.join(' ');
  if (q.split(' ').every((word) => all.includes(word))) return true;
  const tight = compact(q);
  return tight !== '' && texts.some((text) => compact(text).includes(tight));
}

module.exports = { normalise, matchesSearch };
