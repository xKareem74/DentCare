import { escapeHtml } from '../../utils/printHtml';
import { formatCurrency } from '../../utils/currency';
import { niceDate } from '../../utils/niceDate';

export const quoteTotals = (quote) => {
  const total = (quote.items || []).reduce((sum, item) => sum + (Number(item.cost) || 0), 0);
  const discount = Number(quote.discount) || 0;
  return { total, discount, due: Math.max(0, total - discount) };
};

/** The sheet a patient takes home to think about. */
export function buildQuoteHtml(quote, patient = {}, clinicInfo = {}) {
  const { total, discount, due } = quoteTotals(quote);
  const line = (label, value, strong) =>
    `<tr class="${strong ? 'due' : 'sum'}"><td colspan="2">${label}</td><td class="n">${escapeHtml(formatCurrency(value))}</td></tr>`;
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>Quote ${escapeHtml(quote.id)}</title>
<style>
  body { font-family:'Segoe UI',Tahoma,Arial,sans-serif; color:#1F2229; margin:40px; line-height:1.5; }
  h1 { font-size:22px; margin:24px 0 4px; }
  .quiet { color:#5B616E; font-size:13px; }
  table { width:100%; border-collapse:collapse; margin-top:24px; font-size:14px; }
  th { text-align:left; font-size:13px; color:#5B616E; }
  th, td { padding:9px 6px; border-bottom:1px solid #E4E5E9; }
  .n { text-align:right; white-space:nowrap; }
  .sum td { border-bottom:0; }
  .due td { font-weight:700; font-size:16px; border-bottom:0; border-top:2px solid #1F2229; }
  .notes { margin-top:24px; white-space:pre-wrap; font-size:14px; }
  .sign { margin-top:64px; display:flex; gap:60px; font-size:12px; color:#5B616E; }
  .sign div { border-top:1px solid #1F2229; width:220px; padding-top:6px; }
</style>
</head>
<body>
  <strong>${escapeHtml(clinicInfo.name || 'DentCare')}</strong>
  <div class="quiet">${[clinicInfo.address, clinicInfo.phone].filter(Boolean).map(escapeHtml).join(', ')}</div>
  <h1>Price quote ${escapeHtml(quote.id)}</h1>
  <div class="quiet">
    For <bdi>${escapeHtml(`${patient.first_name || ''} ${patient.last_name || ''}`.trim())}</bdi>, ${niceDate(quote.quote_date)}${
      quote.valid_until ? `. These prices are good until ${niceDate(quote.valid_until)}.` : ''
    }
  </div>
  <table>
    <tr><th>Treatment</th><th>Teeth</th><th class="n">Price</th></tr>
    ${(quote.items || [])
      .map(
        (item) =>
          `<tr><td><bdi>${escapeHtml(item.procedure_name)}</bdi></td><td>${escapeHtml(item.teeth)}</td><td class="n">${escapeHtml(formatCurrency(item.cost))}</td></tr>`
      )
      .join('')}
    ${discount > 0 ? line('Total', total) + line('Discount', -discount) : ''}
    ${line('To pay', due, true)}
  </table>
  ${quote.notes ? `<div class="notes" dir="auto">${escapeHtml(quote.notes)}</div>` : ''}
  <div class="sign"><div>Accepted by (signature)</div><div>Date</div></div>
</body>
</html>`;
}
