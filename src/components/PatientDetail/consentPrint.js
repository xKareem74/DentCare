/**
 * The printable consent form.
 *
 * Split out of PatientConsent so it can be tested. The print path in the app
 * ends at `webContents.print({ silent: false })`, which opens the operating
 * system's print dialog — there is no way to drive that from a test, so the
 * template was the one part of the consent feature nothing could check. As a
 * plain string builder it is checkable without printing anything.
 */

export const escapeHtml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

// Arabic block. A form written in Arabic has to print right-to-left, and the
// default Latin font stack renders it poorly.
const ARABIC = /[؀-ۿ]/;

export const isArabicBody = (body) => ARABIC.test(String(body || ''));

/**
 * @param {object} record   the stored consent_forms row
 * @param {object} patient  for the name and code in the header
 * @param {object} clinicInfo
 * @param {(value: string) => string} formatDate
 */
export function buildConsentHtml(
  record = {},
  patient = {},
  clinicInfo = {},
  formatDate = (v) => v
) {
  const clinic = clinicInfo.clinicName || clinicInfo.name || 'DentCare';
  const rtl = isArabicBody(record.body);
  const patientName = `${patient.first_name || ''} ${patient.last_name || ''}`.trim();

  const font = rtl ? "'Tahoma','Arial Unicode MS',sans-serif" : "'Segoe UI',Arial,sans-serif";

  return `<!doctype html>
<html dir="${rtl ? 'rtl' : 'ltr'}">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(record.title)}</title>
<style>
  body { font-family: ${font}; color:#0f172a; margin:40px; line-height:1.65; }
  h1 { font-size:20px; margin:0 0 4px; }
  .clinic { color:#475569; font-size:13px; margin-bottom:24px; }
  .meta { font-size:13px; color:#475569; margin-bottom:20px; }
  .meta div { margin:2px 0; }
  .body { white-space:pre-wrap; font-size:14px; border-top:1px solid #e2e8f0; padding-top:16px; }
  .sign { margin-top:40px; display:flex; gap:60px; }
  .sign img { height:70px; display:block; }
  .line { border-bottom:1px solid #0f172a; width:240px; margin-bottom:6px; height:74px; }
  .label { font-size:12px; color:#475569; }
</style>
</head>
<body>
  <h1>${escapeHtml(record.title)}</h1>
  <div class="clinic">${escapeHtml(clinic)}${clinicInfo.phone ? ` — ${escapeHtml(clinicInfo.phone)}` : ''}</div>
  <div class="meta">
    <div><strong>Patient:</strong> ${escapeHtml(patientName)}${patient.patient_code ? ` (${escapeHtml(patient.patient_code)})` : ''}</div>
    ${record.procedure_name ? `<div><strong>Procedure:</strong> ${escapeHtml(record.procedure_name)}</div>` : ''}
    ${record.tooth_numbers ? `<div><strong>Teeth:</strong> ${escapeHtml(record.tooth_numbers)}</div>` : ''}
    <div><strong>Signed:</strong> ${escapeHtml(formatDate(record.signed_at))}</div>
  </div>
  <div class="body">${escapeHtml(record.body)}</div>
  <div class="sign">
    <div>
      <div class="line">${record.signature ? `<img src="${record.signature}" alt="" />` : ''}</div>
      <div class="label">Signed by ${escapeHtml(record.signed_name || '')}</div>
    </div>
    ${
      record.witness_name
        ? `<div><div class="line"></div><div class="label">Witness: ${escapeHtml(record.witness_name)}</div></div>`
        : ''
    }
  </div>
</body>
</html>`;
}

export default buildConsentHtml;
