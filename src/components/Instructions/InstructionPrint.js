import { downloadPDF, shareToWhatsApp } from '../../utils/pdfUtils';
import { tracking } from '../../utils/bidi';
import { documentName, pdfFileName, patientFullName } from '../../utils/documentName';

// Section type config
const SECTION_STYLES = {
  do: { color: '#15803d', bg: '#f0fdf4', border: '#86efac', bullet: '✓', headerBg: '#dcfce7' },
  dont: { color: '#b91c1c', bg: '#fff5f5', border: '#fca5a5', bullet: '✗', headerBg: '#fee2e2' },
  warning: { color: '#92400e', bg: '#fffbeb', border: '#fde68a', bullet: '⚠', headerBg: '#fef3c7' },
  info: { color: '#1e40af', bg: '#eff6ff', border: '#bfdbfe', bullet: 'ℹ', headerBg: '#dbeafe' },
};

/**
 * Isolate a value whose own direction differs from the page's.
 *
 * A date, a phone number, an address or a tooth number is Latin text sitting
 * in an Arabic paragraph. Left to itself the bidirectional algorithm reorders
 * it against the surrounding run - "10 September 2026" printed as "September
 * 2026 10", and "+20 100 000 0000" came out backwards - because the digits and
 * the Arabic around them belong to different runs of the same line. <bdi> says
 * "this is a self-contained value, lay it out on its own terms", which is
 * exactly the case for every field the clinic fills in.
 */
const bdi = (value) => (value ? `<bdi>${value}</bdi>` : '');

/**
 * Build the inner <body> HTML for a given language.
 * language: 'en' | 'ar' | 'both'
 */
function buildSectionsHTML(template, language) {
  const isBoth = language === 'both';

  return template.sections
    .map((section) => {
      const s = SECTION_STYLES[section.type] || SECTION_STYLES.info;

      if (isBoth) {
        // Two-column bilingual table
        const rows = section.items
          .map(
            (item) => `
          <tr>
            <td style="padding:7px 10px; border-bottom:1px solid #E2E8F0; line-height:1.5; font-size:12px; width:50%; vertical-align:top;">
              <span style="color:${s.color}; font-weight:600; margin-right:5px;">${s.bullet}</span>${item.en}
            </td>
            <td style="padding:7px 10px; border-bottom:1px solid #E2E8F0; line-height:1.5; font-size:12px; width:50%; text-align:right; vertical-align:top; direction:rtl; font-family:'Tahoma','Arial Unicode MS',sans-serif;">
              ${item.ar}<span style="color:${s.color}; font-weight:600; margin-left:5px;">${s.bullet}</span>
            </td>
          </tr>`
          )
          .join('');

        return `
        <div class="instr-section" style="margin-bottom:10px; border-radius:8px; overflow:hidden; border:1px solid ${s.border};">
          <table style="width:100%; border-collapse:collapse;">
            <thead>
              <tr style="background:${s.headerBg};">
                <th style="padding:7px 10px; text-align:left; font-size:11px; font-weight:700; color:${s.color}; text-transform:uppercase; letter-spacing:0.05em; border-bottom:1px solid ${s.border};">
                  ${section.title}
                </th>
                <th style="padding:7px 10px; text-align:right; font-size:11px; font-weight:700; color:${s.color}; letter-spacing:normal; border-bottom:1px solid ${s.border}; direction:rtl; font-family:'Tahoma','Arial Unicode MS',sans-serif;">
                  ${section.titleAr}
                </th>
              </tr>
            </thead>
            <tbody style="background:${s.bg};">${rows}</tbody>
          </table>
        </div>`;
      }

      // Single language
      const items = (
        language === 'ar' ? section.items.map((i) => i.ar) : section.items.map((i) => i.en)
      )
        .map(
          (text) =>
            `<div style="padding:6px 10px; border-bottom:1px solid #E2E8F0; font-size:12px; line-height:1.55;">
              <span style="color:${s.color}; font-weight:600; margin-${language === 'ar' ? 'left' : 'right'}:6px;">${s.bullet}</span>${text}
            </div>`
        )
        .join('');

      const headerText = language === 'ar' ? section.titleAr : section.title;

      return `
      <div class="instr-section" style="margin-bottom:10px; border-radius:8px; overflow:hidden; border:1px solid ${s.border};">
        <div style="background:${s.headerBg}; padding:7px 10px; border-bottom:1px solid ${s.border};">
          <span style="font-size:11px; font-weight:700; color:${s.color}; ${tracking(headerText)}">${headerText}</span>
        </div>
        <div style="background:${s.bg};">${items}</div>
      </div>`;
    })
    .join('');
}

/**
 * Generate complete printable HTML for a patient instruction sheet.
 *
 * @param {object} patient
 * @param {object} template    - From INSTRUCTION_TEMPLATES
 * @param {'en'|'ar'|'both'} language
 * @param {object} clinicInfo
 * @param {object} [options]   - { customNote, siteNote }
 */
export function generateInstructionHTML(patient, template, language, clinicInfo, options = {}) {
  const isRtl = language === 'ar';
  const isBoth = language === 'both';
  const clinic = clinicInfo || {};
  const patientName = `${patient?.first_name || ''} ${patient?.last_name || ''}`.trim();
  const today = new Date().toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  const titleEn = template.name;
  const titleAr = template.nameAr;

  const arabicFont = `'Tahoma', 'Arial Unicode MS', 'Segoe UI', Arial, sans-serif`;
  const latinFont = `'Segoe UI', Arial, sans-serif`;
  const bodyFont = isRtl ? arabicFont : latinFont;

  const customNoteLabel = isRtl
    ? 'ملاحظة إضافية:'
    : isBoth
      ? 'Additional Note / ملاحظة إضافية:'
      : 'Additional Note:';
  const customNoteHTML = options.customNote
    ? `<div style="margin-top:12px; padding:10px 14px; background:#f8fafc; border-radius:8px; border:1px solid #e2e8f0; font-size:12px; line-height:1.6; ${isRtl ? 'direction:rtl; text-align:right;' : ''}">
        <span style="font-weight:700; color:#64748B; font-family:${isBoth || isRtl ? `'Tahoma','Arial Unicode MS',sans-serif` : 'inherit'};">${customNoteLabel}</span><br>${options.customNote}
       </div>`
    : '';

  const siteNoteHTML = options.siteNote
    ? `<div style="margin-bottom:8px; font-size:12px; color:#64748B;">
        <span style="font-weight:600;">${isRtl ? 'موضع العلاج:' : isBoth ? 'Site / موضع العلاج:' : 'Treatment site:'}</span> ${bdi(options.siteNote)}
       </div>`
    : '';

  return `<!DOCTYPE html>
<html lang="${isRtl ? 'ar' : 'en'}" dir="${isRtl ? 'rtl' : 'ltr'}">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${documentName(titleEn, patientName)}</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    font-family: ${bodyFont};
    color: #1e293b;
    background: #ffffff;
    font-size: 13px;
    line-height: 1.5;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  @page { margin: 10mm; size: A4; }
  @media print {
    .no-print { display: none !important; }
  }

  /* A section is one topic - the do's, the don'ts, the warning signs. Splitting
     one across a page break leaves a patient reading half a rule, so a section
     moves to the next page whole. Same for a bilingual row: the Arabic and the
     English of one instruction have to stay side by side. */
  .instr-section { break-inside: avoid; page-break-inside: avoid; }
  tr { break-inside: avoid; page-break-inside: avoid; }

  /* Trailing whitespace after the last section is what tipped several sheets
     onto a second, empty-looking page. */
  .instr-section:last-of-type { margin-bottom: 0; }
</style>
</head>
<body>

<!-- HEADER -->
<div style="background:${template.color}; color:white; padding:12px 18px; border-radius:0 0 12px 12px; margin-bottom:12px;">
  <table style="width:100%; border-collapse:collapse;">
    <tr>
      <td style="vertical-align:top;">
        <div style="font-size:17px; font-weight:800; ${tracking(clinic.clinicName || clinic.name, '-0.02em')}">${clinic.clinicName || clinic.name || 'DentCare Clinic'}</div>
        ${clinic.doctorName ? `<div style="font-size:12px; opacity:0.85; margin-top:2px;">${clinic.doctorName}</div>` : ''}
        ${clinic.phone ? `<div style="font-size:11px; opacity:0.75; margin-top:1px;">📞 ${bdi(clinic.phone)}</div>` : ''}
        ${clinic.address ? `<div style="font-size:11px; opacity:0.75;">📍 ${bdi(clinic.address)}</div>` : ''}
      </td>
      <td style="text-align:right; vertical-align:top;">
        <div style="font-size:15px; font-weight:800;">${titleEn}</div>
        ${isBoth || isRtl ? `<div style="font-size:14px; font-weight:700; font-family:${arabicFont}; margin-top:3px;">${titleAr}</div>` : ''}
        <div style="font-size:11px; opacity:0.8; margin-top:6px;">${bdi(today)}</div>
      </td>
    </tr>
  </table>
</div>

<!-- PATIENT INFO -->
<div style="margin-bottom:10px; padding:8px 14px; background:#f8fafc; border-radius:8px; border:1px solid #e2e8f0;">
  <table style="width:100%; border-collapse:collapse;">
    <tr>
      <td style="font-size:12px;">
        ${
          patientName
            ? `<span style="color:#64748b; font-weight:600;">${isRtl ? 'المريض:' : isBoth ? 'Patient / المريض:' : 'Patient:'}</span>
        <strong style="margin-${isRtl ? 'right' : 'left'}:6px;">${bdi(patientName)}</strong>
        ${patient?.patient_code ? `<span style="color:#64748B; font-size:11px; margin-${isRtl ? 'right' : 'left'}:8px;">${bdi(`#${patient.patient_code}`)}</span>` : ''}`
            : ''
        }
      </td>
      <td style="text-align:right; font-size:12px; color:#64748b;">
        ${isRtl ? 'التاريخ:' : 'Date:'} <strong>${bdi(today)}</strong>
      </td>
    </tr>
  </table>
</div>

${siteNoteHTML}

<!-- INSTRUCTION SECTIONS -->
${buildSectionsHTML(template, language)}

${customNoteHTML}

<!-- FOOTER -->
<div style="margin-top:12px; padding:8px 14px; background:#f8fafc; border-radius:8px; border:1px solid #e2e8f0; text-align:center;">
  <div style="font-size:11px; color:#64748b;">
    ${(() => {
      const parts = [clinic.phone, clinic.email].filter(Boolean).map(bdi);
      const contact = parts.join(' | ');
      if (isRtl) return `لأي استفسار، تواصل معنا على ${contact}`;
      if (isBoth) return `For questions: ${contact}  •  للاستفسار: ${contact}`;
      return `For questions or concerns, please contact us: ${contact}`;
    })()}
  </div>
  <div style="font-size:10px; color:#64748B; margin-top:4px;">
    ${clinic.name || clinic.clinicName || 'DentCare'} — ${isRtl ? 'رعاية عملائنا هي أولويتنا' : 'Your care is our priority'}
  </div>
</div>

</body>
</html>`;
}

/**
 * Open print dialog using a hidden iframe (avoids popup blockers).
 */
export function printInstruction(patient, template, language, clinicInfo, options = {}) {
  const html = generateInstructionHTML(patient, template, language, clinicInfo, options);
  const iframe = document.createElement('iframe');
  iframe.style.cssText = 'position:absolute;width:0;height:0;border:none;left:-9999px;top:-9999px;';
  document.body.appendChild(iframe);
  iframe.contentDocument.open();
  iframe.contentDocument.write(html);
  iframe.contentDocument.close();
  setTimeout(() => {
    iframe.contentWindow.focus();
    iframe.contentWindow.print();
    setTimeout(() => document.body.removeChild(iframe), 1000);
  }, 300);
}

/**
 * Download a PDF of the instruction sheet.
 */
export async function downloadInstructionPDF(
  patient,
  template,
  language,
  clinicInfo,
  options = {}
) {
  const html = generateInstructionHTML(patient, template, language, clinicInfo, options);
  return downloadPDF(html, pdfFileName(template.name, patientFullName(patient)));
}

/**
 * Build a WhatsApp text message summarising the instructions.
 */
export function buildWhatsAppMessage(patient, template, language, clinicInfo) {
  const clinic = clinicInfo || {};
  const patientName = `${patient?.first_name || ''} ${patient?.last_name || ''}`.trim();
  const showAr = language === 'ar' || language === 'both';
  const showEn = language === 'en' || language === 'both';

  const lines = [];

  if (showEn && showAr) {
    lines.push(`*${template.name} | ${template.nameAr}*`);
  } else if (showAr) {
    lines.push(`*${template.nameAr}*`);
  } else {
    lines.push(`*${template.name}*`);
  }

  lines.push(
    `*${clinic.clinicName || clinic.name || 'DentCare'}*${clinic.phone ? ' — ' + clinic.phone : ''}`
  );
  lines.push('');

  if (patientName) {
    if (showEn) lines.push(`Dear ${patientName},`);
    if (showAr) lines.push(`عزيزي/عزيزتي ${patientName}،`);
  }
  lines.push('');

  for (const section of template.sections) {
    const emojiMap = { do: '✅', dont: '❌', warning: '⚠️', info: 'ℹ️' };
    const emoji = emojiMap[section.type] || 'ℹ️';

    if (showEn && showAr) {
      lines.push(`${emoji} *${section.title} / ${section.titleAr}*`);
      section.items.forEach((item) => {
        lines.push(`• ${item.en}`);
        lines.push(`  ${item.ar}`);
      });
    } else if (showAr) {
      lines.push(`${emoji} *${section.titleAr}*`);
      section.items.forEach((item) => lines.push(`• ${item.ar}`));
    } else {
      lines.push(`${emoji} *${section.title}*`);
      section.items.forEach((item) => lines.push(`• ${item.en}`));
    }
    lines.push('');
  }

  if (clinic.phone) {
    if (showEn) lines.push(`📞 For questions: ${clinic.phone}`);
    if (showAr) lines.push(`📞 للاستفسار: ${clinic.phone}`);
  }

  lines.push(
    showEn && showAr
      ? `Thank you | شكراً 🦷 — ${clinic.clinicName || clinic.name || 'DentCare'}`
      : showAr
        ? `شكراً 🦷 — ${clinic.clinicName || clinic.name || 'DentCare'}`
        : `Thank you 🦷 — ${clinic.clinicName || clinic.name || 'DentCare'}`
  );

  return lines.join('\n');
}

/**
 * Open WhatsApp with the instruction message pre-filled.
 * Strips non-digit chars from the phone number.
 */
export function shareInstructionViaWhatsApp(patient, template, language, clinicInfo) {
  const message = buildWhatsAppMessage(patient, template, language, clinicInfo);
  const rawPhone = patient?.phone || '';
  const phone = rawPhone.replace(/\D/g, '');
  shareToWhatsApp(message, phone);
}
