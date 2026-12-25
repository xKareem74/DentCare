import { cleanMm, emptyTooth, isEmptyTooth, summarise } from '../gumChart';
import { surfaceText, surfacesFor } from '../../data/toothSurfaces';

describe('gum chart sums', () => {
  it('takes whole millimetres from 0 to 15 and nothing else', () => {
    expect(['3', '', 'x', '-4', '99', '0'].map(cleanMm)).toEqual([3, '', '', 4, 15, 0]);
  });

  it('counts deep pockets, the deepest, and bleeding out of the places measured', () => {
    const tooth = {
      ...emptyTooth(),
      depth: [3, 4, 6, 2, '', ''],
      bleed: [true, false, false, false, true, false],
    };
    expect(summarise({ 16: tooth })).toEqual({
      measured: 4,
      deep: 2,
      veryDeep: 1,
      deepest: 6,
      bleeding: 25,
    });
  });

  it('has nothing to say about an empty chart', () => {
    expect(summarise({}).bleeding).toBe(0);
    expect(isEmptyTooth(emptyTooth())).toBe(true);
    // A pocket of 0 is a measurement, not a blank.
    expect(isEmptyTooth({ ...emptyTooth(), depth: [0, '', '', '', '', ''] })).toBe(false);
  });
});

describe('sides of a tooth', () => {
  it('names them for the tooth they are on', () => {
    const letters = (fdi) =>
      surfacesFor(fdi)
        .map((s) => s.letter)
        .join('');
    expect(letters(16)).toBe('MODBP');
    expect(letters(36)).toBe('MODBL');
    expect(letters(11)).toBe('MIDBP');
    expect(letters(75)).toBe('MODBL');
  });

  it('writes them in the usual order, however they were pressed', () => {
    expect(surfaceText(36, ['D', 'M', 'O'])).toBe('MOD');
    expect(surfaceText(36)).toBe('');
  });
});
