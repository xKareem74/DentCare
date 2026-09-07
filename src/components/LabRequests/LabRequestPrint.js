import { format, parseISO, isValid } from 'date-fns';
import { downloadPDF, shareToWhatsApp } from '../../utils/pdfUtils';
import { toWhatsAppNumber } from '../../utils/appointmentMessages';

const formatDate = (dateStr) => {
  if (!dateStr) return '—';
  try {
    const date = parseISO(dateStr);
    return isValid(date) ? format(date, 'MMMM d, yyyy') : dateStr;
  } catch {
    return dateStr;
  }
};

// Generate the HTML content for lab request
const generateLabRequestHTML = (request, clinicInfo = {}) => {
  return `
    <!DOCTYPE html>
    <html>
    <head>
      <title>Lab Request - ${request.patient_name || 'Patient'}</title>
      <style>
        * {
          margin: 0;
          padding: 0;
          box-sizing: border-box;
        }
        body {
          font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
          padding: 20px;
          max-width: 800px;
          margin: 0 auto;
          color: #1e293b;
        }
        .header {
          text-align: center;
          border-bottom: 2px solid #3b82f6;
          padding-bottom: 15px;
          margin-bottom: 20px;
        }
        .clinic-name {
          font-size: 24px;
          font-weight: 700;
          color: #1e40af;
          margin-bottom: 5px;
        }
        .clinic-info {
          font-size: 12px;
          color: #64748b;
        }
        .title {
          font-size: 18px;
          font-weight: 600;
          text-transform: uppercase;
          letter-spacing: 1px;
          margin-top: 10px;
          color: #334155;
        }
        .section {
          margin-bottom: 20px;
        }
        .section-title {
          font-size: 12px;
          font-weight: 600;
          text-transform: uppercase;
          color: #64748b;
          margin-bottom: 8px;
          border-bottom: 1px solid #e2e8f0;
          padding-bottom: 4px;
        }
        .grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 15px;
        }
        .field {
          margin-bottom: 10px;
        }
        .field-label {
          font-size: 11px;
          color: #64748b;
          text-transform: uppercase;
          margin-bottom: 2px;
        }
        .field-value {
          font-size: 14px;
          font-weight: 500;
        }
        .field-value.large {
          font-size: 16px;
        }
        .instructions-box {
          border: 1px solid #e2e8f0;
          border-radius: 8px;
          padding: 12px;
          min-height: 80px;
          background: #f8fafc;
        }
        .teeth-diagram {
          text-align: center;
          padding: 15px;
          background: #f1f5f9;
          border-radius: 8px;
          margin-top: 10px;
        }
        .teeth-numbers {
          font-size: 18px;
          font-weight: 600;
          color: #1e40af;
        }
        .signature-section {
          margin-top: 40px;
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 40px;
        }
        .signature-line {
          border-top: 1px solid #334155;
          padding-top: 8px;
          text-align: center;
        }
        .signature-label {
          font-size: 11px;
          color: #64748b;
        }
        .footer {
          margin-top: 30px;
          text-align: center;
          font-size: 11px;
          color: #94a3b8;
          border-top: 1px solid #e2e8f0;
          padding-top: 15px;
        }
        .status-badge {
          display: inline-block;
          padding: 4px 12px;
          border-radius: 20px;
          font-size: 12px;
          font-weight: 600;
          background: #dbeafe;
          color: #1e40af;
        }
        .highlight {
          background: #fef3c7;
          padding: 2px 6px;
          border-radius: 4px;
        }
        @media print {
          body {
            padding: 0;
          }
          .no-print {
            display: none;
          }
        }
      </style>
    </head>
    <body>
      <div class="header">
        <div class="clinic-name">${clinicInfo.clinicName || 'Dental Clinic'}</div>
        <div class="clinic-info">
          ${clinicInfo.address ? `${clinicInfo.address}<br>` : ''}
          ${clinicInfo.phone ? `Tel: ${clinicInfo.phone}` : ''} 
          ${clinicInfo.email ? `| Email: ${clinicInfo.email}` : ''}
        </div>
        <div class="title">Dental Laboratory Work Order</div>
      </div>

      <div class="grid">
        <div class="section">
          <div class="section-title">Patient Information</div>
          <div class="field">
            <div class="field-label">Patient Name</div>
            <div class="field-value large">${request.patient_name || '—'}</div>
          </div>
          <div class="field">
            <div class="field-label">Date of Birth</div>
            <div class="field-value">${request.dob ? formatDate(request.dob) : '—'}</div>
          </div>
        </div>

        <div class="section">
          <div class="section-title">Lab Information</div>
          <div class="field">
            <div class="field-label">Laboratory</div>
            <div class="field-value large">${request.lab_name || '—'}</div>
          </div>
          ${
            request.lab_phone
              ? `
            <div class="field">
              <div class="field-label">Lab Phone</div>
              <div class="field-value">${request.lab_phone}</div>
            </div>
          `
              : ''
          }
        </div>
      </div>

      <div class="section">
        <div class="section-title">Work Order Details</div>
        <div class="grid">
          <div class="field">
            <div class="field-label">Request Type</div>
            <div class="field-value large highlight">${request.request_type || '—'}</div>
          </div>
          <div class="field">
            <div class="field-label">Due Date</div>
            <div class="field-value large">${formatDate(request.due_date)}</div>
          </div>
        </div>

        ${
          request.teeth
            ? `
          <div class="teeth-diagram">
            <div class="field-label">Teeth Numbers</div>
            <div class="teeth-numbers">${request.teeth}</div>
          </div>
        `
            : ''
        }

        <div class="grid" style="margin-top: 15px;">
          <div class="field">
            <div class="field-label">Shade</div>
            <div class="field-value">${request.shade || '—'}</div>
          </div>
          <div class="field">
            <div class="field-label">Material</div>
            <div class="field-value">${request.material || '—'}</div>
          </div>
        </div>
      </div>

      <div class="section">
        <div class="section-title">Special Instructions</div>
        <div class="instructions-box">
          ${request.special_instructions || 'No special instructions'}
        </div>
      </div>

      <div class="signature-section">
        <div>
          <div class="signature-line">
            <div class="signature-label">Doctor's Signature</div>
          </div>
          <div style="text-align: center; margin-top: 8px; font-size: 12px;">
            ${clinicInfo.doctorName || ''}
          </div>
        </div>
        <div>
          <div class="signature-line">
            <div class="signature-label">Date</div>
          </div>
          <div style="text-align: center; margin-top: 8px; font-size: 12px;">
            ${format(new Date(), 'MMMM d, yyyy')}
          </div>
        </div>
      </div>

      <div class="footer">
        <p>Request ID: #${request.id} | Created: ${formatDate(request.created_at)}</p>
        <p style="margin-top: 5px;">Please return completed work by the due date. Contact clinic for any questions.</p>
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
  const filename = `Lab_Request_${request.patient_name?.replace(/\s+/g, '_') || 'Patient'}_${format(new Date(), 'yyyyMMdd')}.pdf`;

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
    `*Lab request${clinicInfo?.clinicName ? ` — ${clinicInfo.clinicName}` : ''}*`,
    '',
    `Patient: ${request.patient_name || 'Patient'}`,
    `Type: ${request.request_type || '—'}`,
    request.teeth ? `Teeth: ${request.teeth}` : null,
    request.shade ? `Shade: ${request.shade}` : null,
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
