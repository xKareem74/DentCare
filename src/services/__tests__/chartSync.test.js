import { syncChartCondition, syncChartForPlan } from '../chartSync';

const mockGetPlans = jest.fn();
const mockGetChart = jest.fn();
const mockGetTemplates = jest.fn();
const mockUpsert = jest.fn();

jest.mock('../database', () => ({
  getTreatmentPlansAsync: (...a) => mockGetPlans(...a),
  getDentalChartAsync: (...a) => mockGetChart(...a),
  getProcedureTemplatesAsync: (...a) => mockGetTemplates(...a),
  upsertDentalChart: (...a) => mockUpsert(...a),
}));

// This clinic uses custom D1000-series codes, which fall outside the standard
// CDT ranges, so the mapping comes from the template's chart_condition.
const templates = [
  { code: 'D1000', chart_condition: 'filling' },
  { code: 'D1004', chart_condition: 'rootCanal' },
  { code: 'D1001', chart_condition: null }, // scaling — marks no tooth
];

beforeEach(() => {
  jest.clearAllMocks();
  mockGetTemplates.mockResolvedValue(templates);
  mockGetChart.mockResolvedValue({});
  mockGetPlans.mockResolvedValue([]);
});

const chartAfter = () => mockUpsert.mock.calls[0][1];

describe('syncChartCondition', () => {
  it('marks a tooth as needing work when a plan is created', async () => {
    mockGetPlans.mockResolvedValue([{ procedure_code: 'D1000', teeth: '26', status: 'planned' }]);
    await syncChartCondition(1, 'filling', '26');
    expect(chartAfter()['26'].conditions).toEqual([
      { id: 'filling', status: 'needs', source: 'plan' },
    ]);
  });

  it('marks it done once the plan is completed', async () => {
    mockGetChart.mockResolvedValue({
      26: { conditions: [{ id: 'filling', status: 'needs', source: 'plan' }] },
    });
    mockGetPlans.mockResolvedValue([{ procedure_code: 'D1000', teeth: '26', status: 'completed' }]);
    await syncChartCondition(1, 'filling', '26');
    expect(chartAfter()['26'].conditions[0].status).toBe('done');
  });

  // One finished filling out of two does not make the tooth restored.
  it('waits for every plan on that tooth before saying done', async () => {
    mockGetPlans.mockResolvedValue([
      { procedure_code: 'D1000', teeth: '26', status: 'completed' },
      { procedure_code: 'D1000', teeth: '26', status: 'planned' },
    ]);
    await syncChartCondition(1, 'filling', '26');
    expect(chartAfter()['26'].conditions[0].status).toBe('needs');
  });

  it('handles several teeth on one plan', async () => {
    mockGetPlans.mockResolvedValue([
      { procedure_code: 'D1000', teeth: '25, 26', status: 'completed' },
    ]);
    await syncChartCondition(1, 'filling', '25, 26');
    expect(chartAfter()['25'].conditions[0].status).toBe('done');
    expect(chartAfter()['26'].conditions[0].status).toBe('done');
  });

  it('leaves other conditions on the tooth alone', async () => {
    mockGetChart.mockResolvedValue({
      26: { conditions: [{ id: 'crown', status: 'done' }] },
    });
    mockGetPlans.mockResolvedValue([{ procedure_code: 'D1000', teeth: '26', status: 'planned' }]);
    await syncChartCondition(1, 'filling', '26');
    const ids = chartAfter()['26'].conditions.map((c) => c.id);
    expect(ids).toEqual(expect.arrayContaining(['crown', 'filling']));
  });

  // The deletion case: the old code returned early here, so the condition
  // stayed on the chart with nothing planning it.
  it('clears a condition once no plan needs it', async () => {
    mockGetChart.mockResolvedValue({
      26: { conditions: [{ id: 'filling', status: 'needs', source: 'plan' }] },
    });
    mockGetPlans.mockResolvedValue([]);
    await syncChartCondition(1, 'filling', '26');
    expect(chartAfter()['26'].conditions).toEqual([]);
  });

  // But a tooth charted by hand must survive an unrelated plan being deleted.
  it('never clears a condition that was charted by hand', async () => {
    mockGetChart.mockResolvedValue({
      26: { conditions: [{ id: 'filling', status: 'done' }] }, // no source tag
    });
    mockGetPlans.mockResolvedValue([]);
    await syncChartCondition(1, 'filling', '26');
    expect(chartAfter()['26'].conditions).toEqual([{ id: 'filling', status: 'done' }]);
  });

  it('does nothing without a patient, condition or teeth', async () => {
    await syncChartCondition(null, 'filling', '26');
    await syncChartCondition(1, null, '26');
    await syncChartCondition(1, 'filling', '');
    expect(mockUpsert).not.toHaveBeenCalled();
  });
});

describe('syncChartForPlan', () => {
  it('works out the condition from the procedure template', async () => {
    mockGetPlans.mockResolvedValue([{ procedure_code: 'D1004', teeth: '36', status: 'completed' }]);
    await syncChartForPlan(1, { procedure_code: 'D1004', teeth: '36', status: 'completed' });
    expect(chartAfter()['36'].conditions[0]).toMatchObject({ id: 'rootCanal', status: 'done' });
  });

  it('ignores a procedure that marks no tooth', async () => {
    await syncChartForPlan(1, { procedure_code: 'D1001', teeth: '36', status: 'completed' });
    expect(mockUpsert).not.toHaveBeenCalled();
  });

  it('ignores a plan with no teeth', async () => {
    await syncChartForPlan(1, { procedure_code: 'D1000', teeth: null });
    expect(mockUpsert).not.toHaveBeenCalled();
  });
});
