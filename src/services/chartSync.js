import {
  getDentalChartAsync,
  getProcedureTemplatesAsync,
  getTreatmentPlansAsync,
  upsertDentalChart,
} from './database';
import { getChartCondition } from '../data/procedures';

/**
 * Keep the dental chart in step with the treatment plan.
 *
 * Planning work on a tooth should mark that tooth on the chart, and completing
 * the work should mark it done. That was implemented inside the treatment plan
 * screen, which left two holes:
 *
 *   - recording a procedure from the patient's quick actions created a plan
 *     without ever touching the chart, so the tooth stayed blank;
 *   - deleting a plan left its condition on the chart for good, because the
 *     sync returned early when it found no plans to derive a status from.
 *
 * Living here means both screens use the same logic and the removal case has
 * somewhere to go.
 *
 * Conditions this function adds are tagged `source: 'plan'`. Anything without
 * that tag was put on the chart by hand and is never removed automatically —
 * a manually charted filling must not disappear because an unrelated plan was
 * deleted.
 */

const CHART_SOURCE = 'plan';

const teethOf = (value) =>
  String(value || '')
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);

/**
 * @param {number} patientId
 * @param {string} condition  chart condition id, e.g. 'filling'
 * @param {string} teeth      comma-separated tooth numbers
 */
export async function syncChartCondition(patientId, condition, teeth) {
  if (!patientId || !condition || !teeth) return;

  const [allPlans, chart, templates] = await Promise.all([
    getTreatmentPlansAsync(patientId),
    getDentalChartAsync(patientId),
    getProcedureTemplatesAsync(),
  ]);

  const templateFor = (code) => (templates || []).find((t) => t.code === code) || null;
  const conditionOf = (plan) =>
    getChartCondition(plan.procedure_code, templateFor(plan.procedure_code)?.chart_condition);

  const updated = { ...(chart || {}) };

  teethOf(teeth).forEach((tooth) => {
    const matching = (allPlans || []).filter(
      (plan) => teethOf(plan.teeth).includes(tooth) && conditionOf(plan) === condition
    );

    const existing = updated[tooth] || { conditions: [], bridgeRole: null, notes: '' };
    const conditions = [...(existing.conditions || [])];
    const index = conditions.findIndex((c) => c.id === condition);

    if (matching.length === 0) {
      // Nothing plans this any more. Clear it, but only if this function is
      // what put it there.
      if (index >= 0 && conditions[index].source === CHART_SOURCE) {
        conditions.splice(index, 1);
        updated[tooth] = { ...existing, conditions };
      }
      return;
    }

    // 'done' only once every plan for this tooth and condition is complete —
    // one finished filling out of two does not make the tooth restored.
    const status = matching.every((p) => p.status === 'completed') ? 'done' : 'needs';

    if (index >= 0) {
      conditions[index] = {
        ...conditions[index],
        status,
        source: conditions[index].source ?? CHART_SOURCE,
      };
    } else {
      conditions.push({ id: condition, status, source: CHART_SOURCE });
    }
    updated[tooth] = { ...existing, conditions };
  });

  upsertDentalChart(patientId, updated);
  return updated;
}

/**
 * Sync straight from a treatment plan row, working out its condition itself.
 * The quick-action path has no procedure template to hand.
 */
export async function syncChartForPlan(patientId, plan) {
  if (!patientId || !plan?.teeth) return;
  const templates = await getProcedureTemplatesAsync();
  const template = (templates || []).find((t) => t.code === plan.procedure_code) || null;
  const condition = getChartCondition(plan.procedure_code, template?.chart_condition);
  if (!condition) return; // a cleaning or a consultation marks no tooth
  return syncChartCondition(patientId, condition, plan.teeth);
}

export default syncChartCondition;
