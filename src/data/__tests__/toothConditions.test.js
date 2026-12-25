import { TOOTH_CONDITIONS, EXCLUSIVE_CONDITIONS, isConditionDone } from '../toothConditions';

const conditionById = (id) => TOOTH_CONDITIONS.find((c) => c.id === id) || null;

describe('the shared tooth vocabulary', () => {
  // The three ways the chart and the picker had drifted before they shared
  // this list. Each is a state a dentist can see on one screen and not the
  // other, which is worse than not having the state at all.
  it('includes bridge, which the picker used to ignore', () => {
    expect(conditionById('bridge')).toMatchObject({ label: 'Bridge' });
  });

  it('has no decay, which nothing could ever set', () => {
    expect(conditionById('decay')).toBeNull();
  });

  it('gives missing exactly one colour', () => {
    const missing = TOOTH_CONDITIONS.filter((c) => c.id === 'missing');
    expect(missing).toHaveLength(1);
    expect(missing[0].color).toBe('#6B7280');
  });

  it('gives every condition an id, a label and a colour', () => {
    for (const c of TOOTH_CONDITIONS) {
      expect(c.id).toEqual(expect.any(String));
      expect(c.label).toEqual(expect.any(String));
      expect(c.color).toMatch(/^#[0-9A-Fa-f]{6}$/);
    }
  });

  it('has no duplicate ids or colours', () => {
    const ids = TOOTH_CONDITIONS.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    const colors = TOOTH_CONDITIONS.map((c) => c.color.toLowerCase());
    expect(new Set(colors).size).toBe(colors.length);
  });

  it('only marks conditions that really do replace the others', () => {
    expect(EXCLUSIVE_CONDITIONS).toEqual(['missing', 'implant', 'extraction']);
    for (const id of EXCLUSIVE_CONDITIONS) {
      expect(conditionById(id)).not.toBeNull();
    }
  });
});

describe('isConditionDone', () => {
  // Two vocabularies reach the stored chart: the treatment-plan sync writes
  // 'done', DentalChart converts to 'completed' when it loads. Anything
  // reading status has to accept both or plan-completed work shows as planned.
  it('accepts both spellings of done', () => {
    expect(isConditionDone('done')).toBe(true);
    expect(isConditionDone('completed')).toBe(true);
  });

  it('treats everything else as still to do', () => {
    expect(isConditionDone('needs')).toBe(false);
    expect(isConditionDone('incomplete')).toBe(false);
    expect(isConditionDone(undefined)).toBe(false);
  });
});
