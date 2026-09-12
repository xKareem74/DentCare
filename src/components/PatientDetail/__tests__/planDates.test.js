/**
 * A procedure is dated by the day it was done.
 *
 * Completing a planned step used to set no date at all. The step kept its
 * planned_date and left date_performed empty, and everything downstream then
 * fell back to created_at — the day the step was *added to the plan*. So a
 * crown planned in January and fitted in March counted as January's
 * production, its charge reached billing with no service date, and the printed
 * plan told the patient it was still due in January.
 */

import { planRowDate } from '../TreatmentPlan';

const step = (over = {}) => ({
  status: 'pending',
  planned_date: '2026-01-15',
  date_performed: '',
  ...over,
});

describe('which date a plan row shows', () => {
  it('shows the planned date for work still to come', () => {
    expect(planRowDate(step())).toBe('15/01/2026');
  });

  it('shows the day it was done once it is done', () => {
    expect(planRowDate(step({ status: 'completed', date_performed: '2026-03-04' }))).toBe(
      '04/03/2026'
    );
  });

  it('shows the day it started for work partway through', () => {
    // A step spread over several visits — the teeth dialog marks it in_progress.
    expect(planRowDate(step({ status: 'in_progress', date_performed: '2026-03-04' }))).toBe(
      '04/03/2026'
    );
  });

  it('falls back to the planned date for older steps that never got one', () => {
    // Steps completed before this change carry no date_performed. Showing the
    // planned date is wrong-but-honest; showing nothing would lose the row.
    expect(planRowDate(step({ status: 'completed' }))).toBe('15/01/2026');
  });

  it('says so plainly when there is no date either way', () => {
    expect(planRowDate({ status: 'pending' })).toBe('-');
  });

  it('does not choke on a date it cannot read', () => {
    expect(planRowDate(step({ planned_date: 'sometime' }))).toBe('sometime');
  });
});
