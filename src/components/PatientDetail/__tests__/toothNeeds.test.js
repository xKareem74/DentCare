import { toothNeeds } from '../PatientOverview';

const chart = {
  16: { conditions: [{ id: 'filling', status: 'done' }] },
  26: { conditions: [{ id: 'crown', status: 'needs' }] },
  38: { conditions: [{ id: 'missing', status: 'incomplete' }] },
};
const plans = [{ type: 'step', status: 'in_progress', teeth: '26, 27' }];

it.each([
  [16, 'treated'],
  [26, 'progress'],
  [27, 'progress'],
  [38, 'missing'],
  [11, 'healthy'],
])('tooth %i is %s', (tooth, need) => {
  expect(toothNeeds(tooth, chart, plans)).toBe(need);
});

it('shows charted work as planned when no step has started it', () => {
  expect(toothNeeds(26, chart, [])).toBe('planned');
});

it('follows a half-done step tooth by tooth', () => {
  const half = [
    { type: 'step', status: 'in_progress', teeth: '14, 15', teeth_status: '{"14":"completed"}' },
  ];
  expect(toothNeeds(14, {}, half)).toBe('treated');
  expect(toothNeeds(15, {}, half)).toBe('planned');
});
