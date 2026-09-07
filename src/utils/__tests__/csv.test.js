import { escapeCell, toCsv } from '../csv';

describe('CSV export', () => {
  describe('escapeCell', () => {
    it('quotes every field, not just the risky-looking ones', () => {
      expect(escapeCell('Jane')).toBe('"Jane"');
    });

    // The old exports quoted only address and tags, so a name or phone field
    // containing a comma shifted every column after it.
    it('survives a comma in a name', () => {
      expect(escapeCell('Smith, Jane')).toBe('"Smith, Jane"');
    });

    it('doubles embedded quotes', () => {
      expect(escapeCell('He said "hello"')).toBe('"He said ""hello"""');
    });

    it('renders null and undefined as empty, not as the words', () => {
      expect(escapeCell(null)).toBe('""');
      expect(escapeCell(undefined)).toBe('""');
    });

    it('keeps zero rather than blanking it', () => {
      expect(escapeCell(0)).toBe('"0"');
    });

    // A cell starting with these executes as a formula when opened.
    it.each(['=1+1', '+44 20 7946 0000', '-5', '@SUM(A1)'])(
      'defuses the formula lead in %p',
      (input) => {
        expect(escapeCell(input)).toBe(`"'${input}"`);
      }
    );

    it('leaves an ordinary number alone', () => {
      expect(escapeCell('44.50')).toBe('"44.50"');
    });
  });

  describe('toCsv', () => {
    const doc = toCsv(['Name', 'Balance'], [['Amira Hassan', '120.00']]);

    it('starts with a byte order mark so Excel reads UTF-8', () => {
      expect(doc.charCodeAt(0)).toBe(0xfeff);
    });

    it('uses CRLF line endings', () => {
      expect(doc).toContain('\r\n');
    });

    // Excel picks its separator from the machine's region, and several regions
    // say semicolon — on those, a comma file lands entirely in column A.
    it('tells Excel the separator is a comma, before anything else', () => {
      expect(doc.split('\r\n')[0]).toBe('﻿sep=,');
    });

    it('puts the header immediately after that', () => {
      expect(doc.split('\r\n')[1]).toBe('"Name","Balance"');
    });

    it('ends with a trailing newline', () => {
      expect(doc.endsWith('\r\n')).toBe(true);
    });

    it('keeps non-ASCII names intact', () => {
      expect(toCsv(['Name'], [['نادية فاروق']])).toContain('"نادية فاروق"');
    });

    it('produces one line per row plus the header and the separator hint', () => {
      const rows = [
        ['a', '1'],
        ['b', '2'],
        ['c', '3'],
      ];
      expect(toCsv(['x', 'y'], rows).trimEnd().split('\r\n')).toHaveLength(5);
    });

    it('handles an empty row set', () => {
      expect(toCsv(['Name'], []).trimEnd()).toBe('﻿sep=,' + '\r\n' + '"Name"');
    });
  });
});
