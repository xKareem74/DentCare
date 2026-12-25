import {
  PERMANENT_TEETH,
  PRIMARY_TEETH,
  TOOTH_NAMES,
  isPrimaryTooth,
  successorOf,
  toothLabel,
  universalLetter,
  teethForDentition,
  dentitionForAge,
  ageFromDateOfBirth,
} from '../teeth';

describe('the two dentitions', () => {
  it('has a full adult set', () => {
    expect(PERMANENT_TEETH).toHaveLength(32);
    expect(new Set(PERMANENT_TEETH).size).toBe(32);
  });

  it('has a full child set', () => {
    expect(PRIMARY_TEETH).toHaveLength(20);
    expect(new Set(PRIMARY_TEETH).size).toBe(20);
  });

  it('names every tooth in both sets', () => {
    [...PERMANENT_TEETH, ...PRIMARY_TEETH].forEach((fdi) => {
      expect(TOOTH_NAMES[fdi]).toBeTruthy();
    });
  });

  it('does not reuse a number across the two sets', () => {
    const overlap = PERMANENT_TEETH.filter((t) => PRIMARY_TEETH.includes(t));
    expect(overlap).toEqual([]);
  });
});

describe('telling a child tooth from an adult one', () => {
  it('recognises every primary tooth', () => {
    PRIMARY_TEETH.forEach((fdi) => expect(isPrimaryTooth(fdi)).toBe(true));
  });

  it('does not mistake a permanent tooth for one', () => {
    PERMANENT_TEETH.forEach((fdi) => expect(isPrimaryTooth(fdi)).toBe(false));
  });

  it('works on the string forms the chart stores', () => {
    expect(isPrimaryTooth('63')).toBe(true);
    expect(isPrimaryTooth('23')).toBe(false);
  });

  it('rejects numbers that are not teeth', () => {
    // 56-58 and 66-68 are not primary teeth: a child has five per quadrant.
    [56, 57, 58, 66, 76, 86, 99, 0].forEach((n) => expect(isPrimaryTooth(n)).toBe(false));
  });
});

describe('the tooth that replaces a baby tooth', () => {
  it('is always forty lower, which is how the chart borrows its drawing', () => {
    PRIMARY_TEETH.forEach((fdi) => {
      const successor = successorOf(fdi);
      expect(successor).toBe(fdi - 40);
      expect(PERMANENT_TEETH).toContain(successor);
    });
  });

  it('is nothing for a tooth that is already permanent', () => {
    expect(successorOf(11)).toBeNull();
    expect(successorOf(48)).toBeNull();
  });
});

describe('how a tooth is written on screen', () => {
  it('gives a primary tooth its Universal letter as well', () => {
    expect(toothLabel(51)).toBe('51 (E)');
    expect(toothLabel(85)).toBe('85 (T)');
  });

  it('leaves a permanent tooth as its number', () => {
    expect(toothLabel(11)).toBe('11');
  });

  it('letters every primary tooth exactly once, A through T', () => {
    const letters = PRIMARY_TEETH.map(universalLetter);
    expect(new Set(letters).size).toBe(20);
    expect(letters.every((l) => /^[A-T]$/.test(l))).toBe(true);
  });
});

describe('which teeth to show', () => {
  it('shows adult, child or both', () => {
    expect(teethForDentition('permanent')).toHaveLength(32);
    expect(teethForDentition('primary')).toHaveLength(20);
    expect(teethForDentition('mixed')).toHaveLength(52);
  });

  it('falls back to the adult set for anything unrecognised', () => {
    expect(teethForDentition('nonsense')).toHaveLength(32);
    expect(teethForDentition(undefined)).toHaveLength(32);
  });
});

describe('picking a starting dentition from age', () => {
  it('starts a toddler on their own teeth', () => {
    expect(dentitionForAge(2)).toBe('primary');
    expect(dentitionForAge(5)).toBe('primary');
  });

  it('shows both while they are changing over', () => {
    expect(dentitionForAge(6)).toBe('mixed');
    expect(dentitionForAge(12)).toBe('mixed');
  });

  it('starts a teenager and an adult on the permanent set', () => {
    expect(dentitionForAge(13)).toBe('permanent');
    expect(dentitionForAge(40)).toBe('permanent');
  });

  it('falls back to adult when the age is unknown', () => {
    [null, undefined, NaN, 'not a number'].forEach((v) =>
      expect(dentitionForAge(v)).toBe('permanent')
    );
  });
});

describe('working out age from a date of birth', () => {
  const yearsAgo = (years, monthOffset = 0) => {
    const d = new Date();
    d.setFullYear(d.getFullYear() - years);
    d.setMonth(d.getMonth() + monthOffset);
    return d.toISOString().slice(0, 10);
  };

  it('counts whole years', () => {
    expect(ageFromDateOfBirth(yearsAgo(8))).toBe(8);
  });

  it('does not count a birthday that has not happened yet', () => {
    // Born eight years ago but two months from now: still seven.
    expect(ageFromDateOfBirth(yearsAgo(8, 2))).toBe(7);
  });

  it('gives nothing for a missing or unusable date', () => {
    [null, undefined, '', 'not a date'].forEach((v) => expect(ageFromDateOfBirth(v)).toBeNull());
  });
});
