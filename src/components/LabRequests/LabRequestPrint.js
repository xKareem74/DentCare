import { format, parseISO, isValid } from 'date-fns';
import { downloadPDF, shareToWhatsApp } from '../../utils/pdfUtils';
import { toWhatsAppNumber } from '../../utils/appointmentMessages';
import { escapeHtml } from '../../utils/printHtml';
import { documentName, pdfFileName } from '../../utils/documentName';
import { TOOTH_PATHS, TOOTH_LABEL_POSITIONS } from '../PatientDetail/toothPathData';

const formatDate = (dateStr) => {
  if (!dateStr) return '—';
  try {
    const date = parseISO(dateStr);
    return isValid(date) ? format(date, 'd MMMM yyyy') : dateStr;
  } catch {
    return dateStr;
  }
};

// Which teeth this order is for, as a clean list of FDI numbers.
const parseTeeth = (value) =>
  String(value || '')
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);

const parseShadeMap = (value) => {
  if (!value) return {};
  if (typeof value === 'object') return value;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

/**
 * Special instructions, laid out the way they were typed.
 *
 * Two things used to go wrong on the printed sheet. Line breaks vanished, so
 * three separate instructions arrived at the lab as one run-on sentence. And a
 * note mixing Arabic with English material names came out reordered, with the
 * Latin words pushed to the end of the line instead of sitting where they were
 * written.
 *
 * So: one block element per line, and dir="auto" on each so a line takes the
 * direction of its own first letter. The structure lives in the markup rather
 * than in a `white-space` rule because the PDF is not a print of this page -
 * it is a screenshot taken by html2canvas - and a block element is the one
 * thing every renderer agrees on.
 *
 * The alignment is pinned left against dir="auto", which would otherwise
 * right-align an Arabic line. Direction and alignment are separate questions
 * here: the line has to read right-to-left, but this is a numbered list of
 * jobs on an otherwise left-to-right form, and a line that starts halfway
 * across the page reads as a different field rather than the next instruction.
 */
const instructionLines = (value) =>
  String(value ?? '')
    .split(/\r\n|\r|\n/)
    .map((line) => `<div dir="auto" style="text-align:left">${escapeHtml(line) || '&nbsp;'}</div>`)
    .join('');

// The biting third is called incisal at the front and occlusal at the back.
const bitingZoneLabel = (fdi) => (Number(fdi) % 10 <= 3 ? 'Incisal' : 'Occlusal');

/**
 * The tooth chart, drawn with the same artwork the app uses on screen.
 *
 * The first version of this printed the teeth as a row of numbered boxes. That
 * is still just numbers in a grid: a technician has to picture where 16 is, and
 * a mistyped number looks exactly like a correct one. Drawing the actual arch
 * and shading the teeth in the order makes it checkable at a glance, which is
 * the reason dentistry uses charts at all.
 *
 * The paths come from toothPathData - the same file the dental chart and the
 * teeth picker render - so the printed arch is the one everybody already knows.
 * A primary tooth borrows the artwork of the tooth that replaces it, exactly as
 * the chart on screen does.
 */

const PERMANENT_UPPER = [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28];
const PERMANENT_LOWER = [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38];

const isPrimary = (fdi) => {
  const q = Math.floor(Number(fdi) / 10);
  const p = Number(fdi) % 10;
  return q >= 5 && q <= 8 && p >= 1 && p <= 5;
};

// A primary tooth stands where its successor will, and its number is exactly
// forty higher, so the successor's drawing is the right shape in the right place.
const artworkFor = (fdi) => TOOTH_PATHS[fdi] || TOOTH_PATHS[Number(fdi) - 40];
const labelPosFor = (fdi) => TOOTH_LABEL_POSITIONS[fdi] || TOOTH_LABEL_POSITIONS[Number(fdi) - 40];

const INK = '#1E293B';
const MARK = '#1E293B';

// One line of numbers per arch.
//
// The stored label positions follow the curve of the arch, so a canine sits
// about eleven units lower than a molar and the row prints crooked. Only the x
// is evenly spaced and correct, so the y is flattened to a single line - the
// same fix the teeth picker on screen already carries.
const UPPER_LABEL_Y = 22;
const LOWER_LABEL_Y = 206;

const renderTooth = (fdi, marked) => {
  const paths = artworkFor(fdi);
  if (!paths) return '';

  // The crown is what the lab is making, so that is what gets filled. Blacking
  // out the root as well swallowed the tooth's shape and made the arch hard to
  // read; the root stays natural and simply carries a firmer outline.
  const piece = (part, fallbackFill, fillWhenMarked) => {
    if (!part) return '';
    const fill = marked && fillWhenMarked ? MARK : part.fill || fallbackFill;
    const transform = part.transform ? ` transform="${part.transform}"` : '';
    const stroke = marked ? INK : '#64748B';
    const width = marked ? 1.1 : 0.6;
    return `<path d="${part.d}"${transform} fill="${fill}" fill-rule="evenodd" stroke="${stroke}" stroke-width="${width}" />`;
  };

  return `<g transform="${paths.groupTransform || ''}">
      ${piece(paths.root, '#FFFFFF', false)}
      ${piece(paths.crown, '#FFFFFF', true)}
    </g>`;
};

const renderLabels = (teeth, marked, y) =>
  teeth
    .map((fdi) => {
      const pos = labelPosFor(fdi);
      if (!pos) return '';
      const on = marked.has(String(fdi));
      return `<text x="${pos.x}" y="${y}" text-anchor="middle" font-size="5.5" font-family="Segoe UI, Arial, sans-serif" font-weight="${
        on ? 800 : 600
      }" fill="${on ? INK : '#64748B'}">${fdi}</text>`;
    })
    .join('');

const buildToothChart = (selected) => {
  const marked = new Set(selected.map(String));
  const usesPrimary = selected.some(isPrimary);

  // Only the primary teeth actually in the order are drawn, in place of their
  // successors. Drawing a whole second arch would crowd the sheet for the sake
  // of teeth nobody is working on.
  const primaryInOrder = selected.filter(isPrimary).map(String);
  const supersededByPrimary = new Set(primaryInOrder.map((t) => String(Number(t) - 40)));

  const upper = PERMANENT_UPPER.filter((f) => !supersededByPrimary.has(String(f)));
  const lower = PERMANENT_LOWER.filter((f) => !supersededByPrimary.has(String(f)));
  const primaryUpper = primaryInOrder.filter((t) => Number(t) < 70);
  const primaryLower = primaryInOrder.filter((t) => Number(t) >= 70);

  const drawSet = (teeth) => teeth.map((f) => renderTooth(f, marked.has(String(f)))).join('');

  return `
    <div class="chart-wrap">
      <svg viewBox="6 2 568 226" class="chart-svg" xmlns="http://www.w3.org/2000/svg">
        <text x="290" y="9" text-anchor="middle" font-size="7" font-family="Segoe UI, Arial, sans-serif"
              letter-spacing="1.5" fill="#94A3B8">UPPER</text>
        <g transform="translate(0, 35)">
          ${drawSet(upper)}
          ${drawSet(primaryUpper)}
        </g>
        <g>
          ${drawSet(lower)}
          ${drawSet(primaryLower)}
        </g>
        <text x="290" y="219" text-anchor="middle" font-size="7" font-family="Segoe UI, Arial, sans-serif"
              letter-spacing="1.5" fill="#94A3B8">LOWER</text>
        ${renderLabels([...upper, ...primaryUpper], marked, UPPER_LABEL_Y)}
        ${renderLabels([...lower, ...primaryLower], marked, LOWER_LABEL_Y)}
      </svg>
      <div class="chart-key">
        <span class="key-swatch"></span> in this order${
          usesPrimary ? ' &nbsp;·&nbsp; primary teeth shown in place of their successors' : ''
        }
      </div>
    </div>`;
};

/** The shade table, only for teeth that actually have a shade set. */
const buildShadeTable = (shadeMap) => {
  const entries = Object.entries(shadeMap).filter(
    ([, zones]) => zones && Object.values(zones).some(Boolean)
  );
  if (entries.length === 0) return '';

  const rows = entries
    .map(
      ([tooth, zones]) => `
        <tr>
          <td class="shade-tooth">${tooth}</td>
          <td>${zones.cervical || '—'}</td>
          <td>${zones.middle || '—'}</td>
          <td>${zones.incisal || '—'}</td>
        </tr>`
    )
    .join('');

  // The column heading follows the teeth in the table: if every tooth listed is
  // a front tooth it says Incisal, otherwise Occlusal covers the mixed case.
  const allAnterior = entries.every(([tooth]) => bitingZoneLabel(tooth) === 'Incisal');

  return `
    <div class="section">
      <div class="section-title">Shade by third</div>
      <table class="shade-table">
        <thead>
          <tr>
            <th>Tooth</th>
            <th>Cervical</th>
            <th>Middle</th>
            <th>${allAnterior ? 'Incisal' : 'Occlusal / Incisal'}</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;
};

// Generate the HTML content for lab request.
//
// Exported so the template can be checked without printing: every print path
// below ends at the operating system's print dialog, which no test can drive.
export const generateLabRequestHTML = (request, clinicInfo = {}) => {
  const teeth = parseTeeth(request.teeth);
  const shadeMap = parseShadeMap(request.shade_map);

  return `
    <!DOCTYPE html>
    <html>
    <head>
      <title>${documentName('Lab Request', request.patient_name)}</title>
      <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body {
          font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
          padding: 24px;
          max-width: 760px;
          margin: 0 auto;
          color: #1E293B;
          font-size: 13px;
          line-height: 1.5;
        }
        .header {
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          border-bottom: 2px solid #1E293B;
          padding-bottom: 12px;
          margin-bottom: 20px;
        }
        .clinic-name { font-size: 20px; font-weight: 700; }
        .clinic-info { font-size: 11px; color: #64748B; margin-top: 2px; }
        .doc-title { font-size: 13px; font-weight: 700; text-transform: uppercase;
                     letter-spacing: 1px; text-align: right; }
        .doc-meta { font-size: 11px; color: #64748B; text-align: right; margin-top: 4px; }

        .section { margin-bottom: 18px; }
        .section-title {
          font-size: 10px; font-weight: 700; text-transform: uppercase;
          letter-spacing: 0.6px; color: #64748B;
          border-bottom: 1px solid #E2E8F0; padding-bottom: 3px; margin-bottom: 8px;
        }
        .cols { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; }
        .work-banner {
          display: flex; justify-content: space-between; align-items: flex-end;
          border: 1px solid #1E293B; border-radius: 6px;
          padding: 12px 16px; margin-bottom: 18px;
        }
        .work-type { font-size: 24px; font-weight: 700; line-height: 1.15; }
        .work-sub { font-size: 12px; color: #475569; margin-top: 2px; }
        .due { text-align: right; }
        .due-date { font-size: 16px; font-weight: 700; }
        .field { margin-bottom: 8px; }
        .field-label { font-size: 10px; color: #64748B; text-transform: uppercase; }
        .field-value { font-size: 14px; font-weight: 600; }
        .headline { font-size: 18px; font-weight: 700; }

        /* The chart, drawn with the app's own tooth artwork */
        .chart-wrap {
          border: 1px solid #CBD5E1; border-radius: 6px; padding: 8px 10px 6px;
          background: #F8FAFC;
          -webkit-print-color-adjust: exact; print-color-adjust: exact;
        }
        .chart-svg {
          width: 100%; max-height: 250px; display: block;
          -webkit-print-color-adjust: exact; print-color-adjust: exact;
        }
        .chart-key { text-align: center; font-size: 10px; color: #64748B; margin-top: 2px; }
        .key-swatch {
          display: inline-block; width: 10px; height: 10px; background: #1E293B;
          border-radius: 2px; vertical-align: -1px; margin-right: 4px;
          -webkit-print-color-adjust: exact; print-color-adjust: exact;
        }
        .teeth-list {
          text-align: center; font-size: 13px; margin-top: 8px; letter-spacing: 0.5px;
        }

        .shade-table, .spec-table { width: 100%; border-collapse: collapse; }
        .shade-table th, .shade-table td, .spec-table td {
          border: 1px solid #E2E8F0; padding: 6px 8px; text-align: left; font-size: 12px;
        }
        .shade-table th {
          background: #F8FAFC; font-size: 10px; text-transform: uppercase;
          letter-spacing: 0.4px; color: #64748B;
          -webkit-print-color-adjust: exact; print-color-adjust: exact;
        }
        .shade-tooth { font-weight: 700; width: 70px; }

        .instructions-box {
          border: 1px solid #E2E8F0; border-radius: 6px; padding: 10px; min-height: 60px;
        }
        /* One block per typed line - see instructionLines. */
        .instructions-box div { min-height: 1em; }
        .signature-section {
          margin-top: 36px; display: grid; grid-template-columns: 1fr 1fr; gap: 40px;
        }
        .signature-line { border-top: 1px solid #1E293B; padding-top: 6px; text-align: center; }
        .signature-label { font-size: 10px; color: #64748B; }
        .footer {
          margin-top: 24px; text-align: center; font-size: 10px; color: #64748B;
          border-top: 1px solid #E2E8F0; padding-top: 10px;
        }
        @media print {
          body { padding: 0; }
          .no-print { display: none; }
        }
      </style>
    </head>
    <body>
      <div class="header">
        <div>
          <div class="clinic-name">${clinicInfo.name || clinicInfo.clinicName || 'Dental Clinic'}</div>
          <div class="clinic-info">
            ${clinicInfo.address ? `${clinicInfo.address} · ` : ''}
            ${clinicInfo.phone ? `${clinicInfo.phone}` : ''}
            ${clinicInfo.email ? ` · ${clinicInfo.email}` : ''}
          </div>
        </div>
        <div>
          <div class="doc-title">Laboratory Work Order</div>
          <div class="doc-meta">
            No. ${request.id || '—'} · ${format(new Date(), 'd MMM yyyy')}
          </div>
        </div>
      </div>

      <div class="section cols">
        <div>
          <div class="section-title">Patient</div>
          <div class="field-value headline">${request.patient_name || '—'}</div>
          ${request.dob ? `<div class="clinic-info">DOB ${formatDate(request.dob)}</div>` : ''}
        </div>
        <div>
          <div class="section-title">Laboratory</div>
          <div class="field-value headline">${request.lab_name || '—'}</div>
          ${request.lab_phone ? `<div class="clinic-info">${request.lab_phone}</div>` : ''}
        </div>
      </div>

      <div class="work-banner">
        <div>
          <div class="field-label">The work</div>
          <div class="work-type">${request.request_type || '—'}</div>
          <div class="work-sub">
            ${request.material || 'Material not specified'}${
              request.shade ? ` · shade ${request.shade}` : ''
            }
          </div>
        </div>
        <div class="due">
          <div class="field-label">Due back</div>
          <div class="due-date">${formatDate(request.due_date)}</div>
        </div>
      </div>

      ${
        teeth.length > 0
          ? `
      <div class="section">
        <div class="section-title">Teeth</div>
        ${buildToothChart(teeth)}
        <div class="teeth-list"><strong>${teeth.join(', ')}</strong></div>
      </div>`
          : ''
      }

      ${buildShadeTable(shadeMap)}

      <div class="section">
        <div class="section-title">Special instructions</div>
        <div class="instructions-box">
          ${request.special_instructions ? instructionLines(request.special_instructions) : '—'}
        </div>
      </div>

      <div class="signature-section">
        <div>
          <div class="signature-line">
            <div class="signature-label">Dentist</div>
          </div>
          <div style="text-align:center; margin-top:6px; font-size:11px;">
            ${clinicInfo.doctorName || ''}
          </div>
        </div>
        <div>
          <div class="signature-line">
            <div class="signature-label">Received by / date</div>
          </div>
        </div>
      </div>

      <div class="footer">
        Please return the completed work by ${formatDate(request.due_date)}.
        Contact the clinic with any question before proceeding.
      </div>
    </body>
    </html>
  `;
};

// Print lab request using hidden iframe (avoids popup blockers)
export const printLabRequest = (request, clinicInfo = {}) => {
  const previousFocus = document.activeElement;
  const html = generateLabRequestHTML(request, clinicInfo);

  // Create hidden iframe for printing
  const printFrame = document.createElement('iframe');
  printFrame.style.cssText = 'position:absolute;width:0;height:0;border:none;left:-9999px';
  document.body.appendChild(printFrame);

  const doc = printFrame.contentWindow.document;
  doc.open();
  doc.write(html);
  doc.close();

  setTimeout(() => {
    try {
      printFrame.contentWindow.focus();
      printFrame.contentWindow.print();
    } catch (e) {
      console.error('Print failed:', e);
    }
    setTimeout(() => {
      if (document.body.contains(printFrame)) {
        document.body.removeChild(printFrame);
      }
      // Restore focus after printing
      if (previousFocus && previousFocus.focus) {
        previousFocus.focus();
      }
    }, 1000);
  }, 300);
};

// Download lab request as PDF
export const downloadLabRequestPDF = async (request, clinicInfo = {}) => {
  const html = generateLabRequestHTML(request, clinicInfo);
  const filename = pdfFileName('Lab Request', request.patient_name);

  try {
    await downloadPDF(html, filename);
    return true;
  } catch (error) {
    console.error('Failed to download PDF:', error);
    throw error;
  }
};

/**
 * Send a lab request to the lab over WhatsApp.
 *
 * This used to build the whole printable page, inject it into the live document
 * and photograph it with html2canvas at double resolution to make a PDF, save
 * that, and only then open WhatsApp — with a message naming the file. The
 * rasterising is what froze and flickered the screen, and it was all wasted: a
 * wa.me link carries text and nothing else, so the PDF was never attached to
 * anything. It is the message that goes; sending it should cost a message.
 *
 * The PDF is still available on its own button for anyone who wants the sheet.
 */
export const shareLabRequestToWhatsApp = async (request, clinicInfo = {}) => {
  const lines = [
    `*Lab request${
      clinicInfo?.name || clinicInfo?.clinicName
        ? ` — ${clinicInfo.name || clinicInfo.clinicName}`
        : ''
    }*`,
    '',
    `Patient: ${request.patient_name || 'Patient'}`,
    `Type: ${request.request_type || '—'}`,
    request.teeth ? `Teeth: ${request.teeth}` : null,
    request.shade ? `Shade: ${request.shade}` : null,
    // Per-third shades matter most on the front teeth, and a message that
    // leaves them out sends the technician the wrong colour with no hint that
    // anything was specified.
    ...(() => {
      const map = parseShadeMap(request.shade_map);
      return Object.entries(map)
        .filter(([, zones]) => zones && Object.values(zones).some(Boolean))
        .map(
          ([tooth, zones]) =>
            `  Tooth ${tooth} — cervical ${zones.cervical || '—'}, middle ${
              zones.middle || '—'
            }, ${bitingZoneLabel(tooth).toLowerCase()} ${zones.incisal || '—'}`
        );
    })(),
    request.material ? `Material: ${request.material}` : null,
    request.due_date ? `Needed by: ${formatDate(request.due_date)}` : null,
    request.special_instructions ? `\nNotes: ${request.special_instructions}` : null,
  ].filter((line) => line !== null);

  // The lab's own number where we have it, so it opens the right conversation
  // rather than a contact picker.
  shareToWhatsApp(lines.join('\n'), toWhatsAppNumber(request.lab_phone, clinicInfo?.countryCode));
  return true;
};

export default printLabRequest;
