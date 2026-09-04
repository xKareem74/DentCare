import React from 'react';
import { render } from '@testing-library/react';
import Tooth, { toothState, toothOpacity, highlightPath } from '../Tooth';
import { TOOTH_PATHS } from '../../PatientDetail/toothPathData';

// A real molar, so the artwork's own paths are exercised rather than stubs.
const paths = TOOTH_PATHS[26];

const draw = (toothData, props = {}) =>
  render(
    <svg>
      <Tooth paths={paths} toothData={toothData} {...props} />
    </svg>
  ).container;

const pathsWithShape = (container, key) =>
  [...container.querySelectorAll('path')].filter((p) => p.getAttribute('d') === key.d);

const has = (container, key) => pathsWithShape(container, key).length > 0;

// On a molar the crown's anatomy and the crown condition are the same shape,
// so a condition layer has to be told apart by how it is painted, not where.
const conditionLayers = (container, key) =>
  pathsWithShape(container, key).filter((p) => p.getAttribute('fill-opacity') === '0.65');

const hasCondition = (container, key) => conditionLayers(container, key).length > 0;

describe('what an implant replaces', () => {
  // The bug the user caught: the chart hides root, crown and outline for an
  // implant, so the implant body IS the tooth. The picker hid only the crown,
  // leaving a natural tooth showing through the implant.
  const implanted = { conditions: [{ id: 'implant', status: 'done' }] };

  it('draws no natural root, crown or outline', () => {
    const c = draw(implanted);
    expect(has(c, paths.root)).toBe(false);
    expect(has(c, paths.crown)).toBe(false);
    expect(has(c, paths.outline)).toBe(false);
  });

  it('draws the implant body instead', () => {
    expect(hasCondition(draw(implanted), paths.conditionImplant)).toBe(true);
  });

  it('sends a highlight round the implant, not round a tooth that is not there', () => {
    expect(highlightPath(toothState(implanted), paths)).toBe(paths.conditionImplant);
    expect(highlightPath(toothState({ conditions: [] }), paths)).toBe(paths.outline);
  });
});

describe('a bridge', () => {
  // A pontic is a false tooth slung between two anchors. Nothing holds it in
  // the bone, so its root is faded. The picker used to draw it solid, which
  // showed a tooth where the chart showed a gap.
  it('fades the root of the false tooth', () => {
    const c = draw({ conditions: [{ id: 'bridge', status: 'done' }], bridgeRole: 'pontic' });
    const root = [...c.querySelectorAll('path')].find((p) => p.getAttribute('d') === paths.root.d);
    expect(root).toHaveAttribute('opacity', '0.3');
  });

  it('leaves an anchor tooth solid', () => {
    const c = draw({ conditions: [{ id: 'bridge', status: 'done' }], bridgeRole: 'abutment' });
    const root = [...c.querySelectorAll('path')].find((p) => p.getAttribute('d') === paths.root.d);
    expect(root).toHaveAttribute('opacity', '1');
  });

  it('crowns an anchor tooth', () => {
    const c = draw({ conditions: [{ id: 'bridge', status: 'needs' }], bridgeRole: 'abutment' });
    expect(hasCondition(c, paths.conditionCrown)).toBe(true);
  });

  // Drawn twice at 65% opacity, a tooth that is both crowned and an anchor
  // came out darker than either state alone.
  it('paints a crowned anchor once, not twice', () => {
    const c = draw({
      conditions: [
        { id: 'crown', status: 'needs' },
        { id: 'bridge', status: 'needs' },
      ],
      bridgeRole: 'abutment',
    });
    expect(conditionLayers(c, paths.conditionCrown)).toHaveLength(1);
  });
});

describe('several conditions on one tooth', () => {
  it('draws each on its own anatomy', () => {
    const c = draw({
      conditions: [
        { id: 'filling', status: 'done' },
        { id: 'crown', status: 'needs' },
      ],
    });
    expect(hasCondition(c, paths.conditionFilling)).toBe(true);
    expect(hasCondition(c, paths.conditionCrown)).toBe(true);
  });

  it('draws nothing on a missing tooth', () => {
    const c = draw({
      conditions: [
        { id: 'missing', status: 'done' },
        { id: 'filling', status: 'done' },
      ],
    });
    expect(hasCondition(c, paths.conditionFilling)).toBe(false);
  });
});

describe('colour follows whether the work is done', () => {
  const fillOf = (status) => {
    const c = draw({ conditions: [{ id: 'filling', status }] });
    return [...c.querySelectorAll('path')]
      .find((p) => p.getAttribute('d') === paths.conditionFilling.d)
      .getAttribute('fill');
  };

  it('is red while the work is planned', () => {
    expect(fillOf('needs')).toBe('#EF4444');
  });

  // Two spellings of done reach a stored chart: the plan sync writes 'done',
  // the chart screen saves 'completed'. Both mean the work is finished.
  it('is green for either spelling of done', () => {
    expect(fillOf('done')).toBe('#22C55E');
    expect(fillOf('completed')).toBe('#22C55E');
  });
});

describe('a tooth marked for extraction', () => {
  it('gets a dashed border, which the picker never drew', () => {
    const c = draw({ conditions: [{ id: 'extraction', status: 'needs' }] });
    const dashed = [...c.querySelectorAll('path')].filter((p) =>
      p.getAttribute('stroke-dasharray')
    );
    expect(dashed.length).toBeGreaterThan(0);
    expect(dashed[0]).toHaveAttribute('stroke', '#991B1B');
  });

  it('dims the whole tooth, and a missing one further', () => {
    expect(toothOpacity(toothState({ conditions: [{ id: 'extraction' }] }))).toBe(0.6);
    expect(toothOpacity(toothState({ conditions: [{ id: 'missing' }] }))).toBe(0.3);
    expect(toothOpacity(toothState({ conditions: [] }))).toBe(1);
  });
});

describe('the outline each screen asks for', () => {
  // The chart draws the artwork's own heavy border. The picker's teeth are
  // small and sit on a dark panel, where that border swamps them.
  it('fills it for the chart', () => {
    const c = draw({ conditions: [] }, { outline: 'filled' });
    const o = [...c.querySelectorAll('path')].find((p) => p.getAttribute('d') === paths.outline.d);
    expect(o).toHaveAttribute('fill', '#1a1a1a');
  });

  it('traces it thinly, in the given colour, for the picker', () => {
    const c = draw({ conditions: [] }, { outline: 'stroke', outlineColor: '#94a3b8' });
    const o = [...c.querySelectorAll('path')].find((p) => p.getAttribute('d') === paths.outline.d);
    expect(o).toHaveAttribute('fill', 'none');
    expect(o).toHaveAttribute('stroke', '#94a3b8');
  });
});

describe('older charts', () => {
  // Some charts stored one condition as `status` with no conditions list. The
  // picker knew that shape and the chart did not, so the tooth was drawn on
  // one screen and blank on the other.
  it('still reads a tooth stored the old way', () => {
    expect(hasCondition(draw({ status: 'filling' }), paths.conditionFilling)).toBe(true);
  });

  it('copes with no data at all', () => {
    expect(() => draw(undefined)).not.toThrow();
    expect(has(draw(undefined), paths.outline)).toBe(true);
  });
});
