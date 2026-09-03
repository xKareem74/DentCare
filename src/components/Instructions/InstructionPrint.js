import { downloadPDF, shareToWhatsApp } from '../../utils/pdfUtils';

// Section type config
const SECTION_STYLES = {
  do: { color: '#15803d', bg: '#f0fdf4', border: '#86efac', bullet: '✓', headerBg: '#dcfce7' },
  dont: { color: '#b91c1c', bg: '#fff5f5', border: '#fca5a5', bullet: '✗', headerBg: '#fee2e2' },
  warning: { color: '#92400e', bg: '#fffbeb', border: '#fde68a', bullet: '⚠', headerBg: '#fef3c7' },
  info: { color: '#1e40af', bg: '#eff6ff', border: '#bfdbfe', bullet: 'ℹ', headerBg: '#dbeafe' },
};

/**
 * Build the inner <body> HTML for a given language.
 * language: 'en' | 'ar' | 'both'
 */
function buildSectionsHTML(template, language) {
  const showEn = language === 'en' || language === 'both';
  const showAr = language === 'ar' || language === 'both';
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
            <td style="padding:7px 10px; border-bottom:1px solid #f1f5f9; line-height:1.5; font-size:12px; width:50%; vertical-align:top;">
              <span style="color:${s.color}; font-weight:600; margin-right:5px;">${s.bullet}</span>${item.en}
            </td>
            <td style="padding:7px 10px; border-bottom:1px solid #f1f5f9; line-height:1.5; font-size:12px; width:50%; text-align:right; vertical-align:top; direction:rtl; font-family:'Tahoma','Arial Unicode MS',sans-serif;">
              ${item.ar}<span style="color:${s.color}; font-weight:600; margin-left:5px;">${s.bullet}</span>
            </td>
          </tr>`
          )
          .join('');

        return `
        <div style="margin-bottom:14px; border-radius:8px; overflow:hidden; border:1px solid ${s.border};">
          <table style="width:100%; border-collapse:collapse;">
            <thead>
              <tr style="background:${s.headerBg};">
                <th style="padding:7px 10px; text-align:left; font-size:11px; font-weight:700; color:${s.color}; text-transform:uppercase; letter-spacing:0.05em; border-bottom:1px solid ${s.border};">
                  ${section.title}
                </th>
                <th style="padding:7px 10px; text-align:right; font-size:11px; font-weight:700; color:${s.color}; text-transform:uppercase; letter-spacing:0.05em; border-bottom:1px solid ${s.border}; direction:rtl; font-family:'Tahoma','Arial Unicode MS',sans-serif;">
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
            `<div style="padding:6px 10px; border-bottom:1px solid #f1f5f9; font-size:12px; line-height:1.55;">
              <span style="color:${s.color}; font-weight:600; margin-${language === 'ar' ? 'left' : 'right'}:6px;">${s.bullet}</span>${text}
            </div>`
        )
        .join('');

      const headerText = language === 'ar' ? section.titleAr : section.title;

      return `
      <div style="margin-bottom:14px; border-radius:8px; overflow:hidden; border:1px solid ${s.border};">
        <div style="background:${s.headerBg}; padding:7px 10px; border-bottom:1px solid ${s.border};">
          <span style="font-size:11px; font-weight:700; color:${s.color}; text-transform:uppercase; letter-spacing:0.05em;">${headerText}</span>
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
        <span style="font-weight:700; color:#475569; font-family:${isBoth || isRtl ? `'Tahoma','Arial Unicode MS',sans-serif` : 'inherit'};">${customNoteLabel}</span><br>${options.customNote}
       </div>`
    : '';

  const siteNoteHTML = options.siteNote
    ? `<div style="margin-bottom:8px; font-size:12px; color:#475569;">
        <span style="font-weight:600;">${isRtl ? 'موضع العلاج:' : isBoth ? 'Site / موضع العلاج:' : 'Treatment site:'}</span> ${options.siteNote}
       </div>`
    : '';

  return `<!DOCTYPE html>
<html lang="${isRtl ? 'ar' : 'en'}" dir="${isRtl ? 'rtl' : 'ltr'}">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${titleEn}</title>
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
  @page { margin: 14mm 14mm 14mm 14mm; size: A4; }
  @media print {
    .no-print { display: none !important; }
  }
</style>
</head>
<body>

<!-- HEADER -->
<div style="background:linear-gradient(135deg,${template.color} 0%,${adjustColor(template.color, -20)} 100%); color:white; padding:16px 20px; border-radius:0 0 12px 12px; margin-bottom:16px;">
  <table style="width:100%; border-collapse:collapse;">
    <tr>
      <td style="vertical-align:top;">
        <div style="font-size:17px; font-weight:800; letter-spacing:-0.02em;">${clinic.clinicName || clinic.name || 'DentCare Clinic'}</div>
        ${clinic.doctorName ? `<div style="font-size:12px; opacity:0.85; margin-top:2px;">${clinic.doctorName}</div>` : ''}
        ${clinic.phone ? `<div style="font-size:11px; opacity:0.75; margin-top:1px;">📞 ${clinic.phone}</div>` : ''}
        ${clinic.address ? `<div style="font-size:11px; opacity:0.75;">📍 ${clinic.address}</div>` : ''}
      </td>
      <td style="text-align:right; vertical-align:top;">
        <div style="font-size:15px; font-weight:800;">${titleEn}</div>
        ${isBoth || isRtl ? `<div style="font-size:14px; font-weight:700; font-family:${arabicFont}; margin-top:3px;">${titleAr}</div>` : ''}
        <div style="font-size:11px; opacity:0.8; margin-top:6px;">${today}</div>
      </td>
    </tr>
  </table>
</div>

<!-- PATIENT INFO -->
<div style="margin-bottom:14px; padding:10px 14px; background:#f8fafc; border-radius:8px; border:1px solid #e2e8f0;">
  <table style="width:100%; border-collapse:collapse;">
    <tr>
      <td style="font-size:12px;">
        <span style="color:#64748b; font-weight:600;">${isRtl ? 'المريض:' : isBoth ? 'Patient / المريض:' : 'Patient:'}</span>
        <strong style="margin-${isRtl ? 'right' : 'left'}:6px;">${patientName}</strong>
        ${patient?.patient_code ? `<span style="color:#94a3b8; font-size:11px; margin-${isRtl ? 'right' : 'left'}:8px;">#${patient.patient_code}</span>` : ''}
      </td>
      <td style="text-align:right; font-size:12px; color:#64748b;">
        ${isRtl ? 'التاريخ:' : 'Date:'} <strong>${today}</strong>
      </td>
    </tr>
  </table>
</div>

${siteNoteHTML}

<!-- INSTRUCTION SECTIONS -->
${buildSectionsHTML(template, language)}

${customNoteHTML}

<!-- FOOTER -->
<div style="margin-top:18px; padding:10px 14px; background:#f8fafc; border-radius:8px; border:1px solid #e2e8f0; text-align:center;">
  <div style="font-size:11px; color:#64748b;">
    ${(() => {
      const parts = [clinic.phone, clinic.email].filter(Boolean);
      const contact = parts.join(' | ');
      if (isRtl) return `لأي استفسار، تواصل معنا على ${contact}`;
      if (isBoth) return `For questions: ${contact}  •  للاستفسار: ${contact}`;
      return `For questions or concerns, please contact us: ${contact}`;
    })()}
  </div>
  <div style="font-size:10px; color:#94a3b8; margin-top:4px;">
    ${clinic.clinicName || 'DentCare'} — ${isRtl ? 'رعاية عملائنا هي أولويتنا' : 'Your care is our priority'}
  </div>
</div>

</body>
</html>`;
}

/** Simple hex color darkener/lightener (+/- amount on each channel) */
function adjustColor(hex, amount) {
  const num = parseInt(hex.replace('#', ''), 16);
  const r = Math.min(255, Math.max(0, (num >> 16) + amount));
  const g = Math.min(255, Math.max(0, ((num >> 8) & 0xff) + amount));
  const b = Math.min(255, Math.max(0, (num & 0xff) + amount));
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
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
  const patientName = `${patient?.first_name || ''}${patient?.last_name ? '_' + patient.last_name : ''}`;
  const dateStr = new Date().toISOString().split('T')[0];
  const filename = `Instructions_${template.id}_${patientName}_${dateStr}.pdf`;
  return downloadPDF(html, filename);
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

  if (showEn) lines.push(`Dear ${patientName},`);
  if (showAr) lines.push(`عزيزي/عزيزتي ${patientName}،`);
  lines.push('');

  for (const section of template.sections) {
    const s = SECTION_STYLES[section.type] || SECTION_STYLES.info;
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
