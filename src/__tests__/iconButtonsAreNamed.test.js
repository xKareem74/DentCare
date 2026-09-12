/**
 * Every icon-only button has to say what it is.
 *
 * The app had 118 icon buttons and 7 aria-labels between them. Most sat inside
 * a Tooltip, which does supply a name — but 43 did not, and those announced as
 * "button" and nothing else. Beyond screen readers it is the cheapest
 * credibility a medical product can buy, and a procurement checkbox.
 *
 * A source scan rather than a render test: the alternative is mounting twenty
 * screens with their data, and this catches the next unnamed button on the day
 * it is written.
 */

const fs = require('fs');
const path = require('path');

const COMPONENTS = path.join(__dirname, '..', 'components');

function sourceFiles(dir, found = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== '__tests__') sourceFiles(full, found);
    } else if (/\.(js|jsx)$/.test(entry.name)) {
      found.push(full);
    }
  }
  return found;
}

/**
 * Icon buttons with no accessible name.
 *
 * A name can come from an aria-label on the button itself, or from a Tooltip
 * wrapping it — MUI passes the tooltip title through as the child's label.
 */
function unnamedIconButtons() {
  const offenders = [];
  let total = 0;

  for (const file of sourceFiles(COMPONENTS)) {
    const lines = fs.readFileSync(file, 'utf8').split('\n');
    lines.forEach((line, i) => {
      if (!line.includes('<IconButton')) return;
      total++;
      const tag = lines.slice(i, i + 16).join('\n');
      const surrounding = lines.slice(Math.max(0, i - 6), i + 14).join('\n');
      const named = /aria-label=/.test(tag) || /<Tooltip/.test(surrounding);
      if (!named) {
        offenders.push(`${path.relative(COMPONENTS, file)}:${i + 1}`);
      }
    });
  }

  return { total, offenders };
}

describe('icon-only buttons', () => {
  it('all have an accessible name', () => {
    const { offenders } = unnamedIconButtons();
    expect(offenders).toEqual([]);
  });

  it('scans a realistic number of them, so a broken scan cannot pass silently', () => {
    const { total } = unnamedIconButtons();
    expect(total).toBeGreaterThan(80);
  });
});
