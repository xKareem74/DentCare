import { printHtml, escapeHtml } from '../../utils/printHtml';
import { documentName, patientFullName } from '../../utils/documentName';
import { currencySymbol } from '../../utils/currency';
import { detailsLine, realClinicDetails } from '../../utils/clinicDetails';
import { issueDocumentNumberAsync } from '../../services/database';
import { invoiceTotals, netAmount } from '../../../public/billing-math';
import { format, parseISO, isValid } from 'date-fns';

const money = (value) => `${currencySymbol()}${parseFloat(value || 0).toFixed(2)}`;

/**
 * The day the work was done, which is the date that belongs on an invoice
 * line. This used to print `created_at` — the moment the row was typed in —
 * so a charge entered a week late was invoiced against the wrong day.
 */
const lineDate = (item) => {
  const raw = item.service_date || (item.created_at || '').split('T')[0];
  if (!raw) return '—';
  const parsed = parseISO(raw);
  return isValid(parsed) ? format(parsed, 'd MMM yyyy') : raw;
};

/**
 * One row of the totals block, or nothing when it does not apply.
 *
 * A patient with no insurance should not be shown a zero line for it, and a
 * bill with no discount should not imply one was considered.
 */
const totalsRow = (label, value, options = {}) => {
  if (options.omitWhenZero && Math.abs(value) < 0.005) return '';
  const classes = ['totals-row', options.className].filter(Boolean).join(' ');
  const sign = options.negative ? '− ' : '';
  return `
        <div class="${classes}">
          <span>${escapeHtml(label)}</span>
          <span>${sign}${money(value)}</span>
        </div>`;
};

export const generateInvoiceHTML = (
  patient,
  billingItems,
  invoiceNumber = null,
  clinicInfo = null
) => {
  const clinic = realClinicDetails(clinicInfo);
  const today = format(new Date(), 'd MMMM yyyy');
  // No fallback number. A made-up one was worse than none: it looked like a
  // reference the clinic could look up, and it could not.
  const invNumber = invoiceNumber || null;

  // The same arithmetic the Billing screen uses. All of it used to live here,
  // and disagreed with the screen on discounts, on insurance, and on any bill
  // that was part paid — see invoiceTotals() for what that cost.
  const t = invoiceTotals(billingItems);

  return `
    <!DOCTYPE html>
    <html>
    <head>
      <title>${documentName('Invoice', patientFullName(patient))}</title>
      <style>
        * {
          margin: 0;
          padding: 0;
          box-sizing: border-box;
        }
        body {
          font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
          line-height: 1.6;
          color: #333;
          padding: 40px;
          max-width: 800px;
          margin: 0 auto;
        }
        .header {
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          margin-bottom: 40px;
          padding-bottom: 20px;
          border-bottom: 3px solid #4F46E5;
        }
        .clinic-info h1 {
          color: #4F46E5;
          font-size: 28px;
          margin-bottom: 5px;
        }
        .clinic-info p {
          color: #666;
          font-size: 14px;
        }
        .invoice-info {
          text-align: right;
        }
        .invoice-info h2 {
          color: #4F46E5;
          font-size: 24px;
          margin-bottom: 10px;
        }
        .invoice-info p {
          font-size: 14px;
          color: #666;
        }
        .invoice-number {
          font-weight: bold;
          color: #333;
        }
        .parties {
          display: flex;
          justify-content: space-between;
          margin-bottom: 40px;
        }
        .party {
          width: 45%;
        }
        .party h3 {
          color: #4F46E5;
          font-size: 12px;
          text-transform: uppercase;
          letter-spacing: 1px;
          margin-bottom: 10px;
        }
        .party p {
          font-size: 14px;
          margin-bottom: 3px;
        }
        .items-table {
          width: 100%;
          border-collapse: collapse;
          margin-bottom: 30px;
        }
        .items-table th {
          background: #4F46E5;
          color: white;
          padding: 12px 15px;
          text-align: left;
          font-size: 12px;
          text-transform: uppercase;
          letter-spacing: 0.5px;
        }
        .items-table th:last-child {
          text-align: right;
        }
        .items-table td {
          padding: 12px 15px;
          border-bottom: 1px solid #eee;
          font-size: 14px;
        }
        .items-table td:last-child {
          text-align: right;
          font-weight: 500;
        }
        .items-table tr:nth-child(even) {
          background: #f8fafc;
        }
        .status-badge {
          display: inline-block;
          padding: 3px 8px;
          border-radius: 4px;
          font-size: 11px;
          font-weight: 600;
          text-transform: uppercase;
        }
        .status-paid {
          background: #ECFDF5;
          color: #059669;
        }
        .status-pending,
        /* The app's own word for an untouched bill is "unpaid"; only
           "pending" was styled, so every unpaid line printed unstyled. */
        .status-unpaid {
          background: #FEF2F2;
          color: #dc2626;
        }
        .status-partial {
          background: #FFFBEB;
          color: #B45309;
        }
        .totals {
          margin-left: auto;
          width: 300px;
        }
        .totals-row {
          display: flex;
          justify-content: space-between;
          padding: 8px 0;
          border-bottom: 1px solid #eee;
        }
        .totals-row.total {
          border-bottom: none;
          border-top: 2px solid #4F46E5;
          margin-top: 10px;
          padding-top: 15px;
          font-size: 18px;
          font-weight: bold;
        }
        .totals-row.due {
          color: #dc2626;
        }
        .claim-note {
          clear: both;
          margin-top: 16px;
          padding: 12px 16px;
          background: #EFF6FF;
          border-left: 3px solid #4F46E5;
          font-size: 13px;
          color: #334155;
        }
        .footer {
          margin-top: 60px;
          padding-top: 20px;
          border-top: 1px solid #eee;
          text-align: center;
          color: #999;
          font-size: 12px;
        }
        .payment-info {
          background: #f8fafc;
          padding: 20px;
          border-radius: 8px;
          margin-top: 30px;
        }
        .payment-info h4 {
          color: #4F46E5;
          margin-bottom: 10px;
        }
        .payment-info p {
          font-size: 13px;
          color: #666;
        }
        @media print {
          body {
            padding: 20px;
          }
          .no-print {
            display: none;
          }
        }
      </style>
    </head>
    <body>
      <div class="header">
        <div class="clinic-info">
          <h1>${escapeHtml(clinic.name || 'Dental Clinic')}</h1>
          ${clinic.address ? `<p>${escapeHtml(clinic.address)}</p>` : ''}
          ${clinic.phone ? `<p>Phone: ${escapeHtml(clinic.phone)}</p>` : ''}
          ${clinic.email ? `<p>Email: ${escapeHtml(clinic.email)}</p>` : ''}
        </div>
        <div class="invoice-info">
          <h2>INVOICE</h2>
          ${invNumber ? `<p class="invoice-number">${escapeHtml(invNumber)}</p>` : ''}
          <p>Date: ${today}</p>
        </div>
      </div>

      <div class="parties">
        <div class="party">
          <h3>Bill To</h3>
          <p><strong>${escapeHtml(patientFullName(patient))}</strong></p>
          ${patient.address ? `<p>${escapeHtml(patient.address)}</p>` : ''}
          ${patient.phone ? `<p>Phone: ${escapeHtml(patient.phone)}</p>` : ''}
          ${patient.email ? `<p>Email: ${escapeHtml(patient.email)}</p>` : ''}
        </div>
        <div class="party">
          <h3>Patient ID</h3>
          <p>${escapeHtml(patient.patient_code || `#${patient.id}`)}</p>
        </div>
      </div>

      <table class="items-table">
        <thead>
          <tr>
            <th>Description</th>
            <th>Date</th>
            <th>Status</th>
            <th>Amount</th>
          </tr>
        </thead>
        <tbody>
          ${billingItems
            .map(
              (item) => `
            <tr>
              <td>${escapeHtml(item.description || 'Service')}</td>
              <td>${lineDate(item)}</td>
              <td><span class="status-badge status-${escapeHtml(item.status || 'unpaid')}">${escapeHtml(item.status || 'unpaid')}</span></td>
              <td>${money(netAmount(item))}</td>
            </tr>
          `
            )
            .join('')}
        </tbody>
      </table>

      <div class="totals">
        ${totalsRow('Charges', t.charges)}
        ${totalsRow('Discount', t.discount, { omitWhenZero: true, negative: true })}
        ${totalsRow('Insurance covers', t.insurance, { omitWhenZero: true, negative: true })}
        ${totalsRow('Your share', t.patientShare, { omitWhenZero: t.insurance === 0 && t.discount === 0 })}
        ${totalsRow('Paid', t.paidByPatient, { omitWhenZero: true, negative: true })}
        ${totalsRow('Amount Due', t.due, { className: `total ${t.due > 0 ? 'due' : ''}` })}
      </div>

      ${
        t.insurerDue > 0
          ? `<p class="claim-note">${money(t.insurerDue)} is being claimed from your insurer.
             It is not included in the amount above and is not for you to pay.</p>`
          : ''
      }

      <div class="payment-info">
        <h4>Payment Information</h4>
        <p>${
          t.due > 0
            ? 'Please make payment at your next visit or contact us for payment options.'
            : 'This invoice is settled in full. No payment is due.'
        }</p>
        <p>Thank you for choosing ${escapeHtml(clinic.name || 'us')}!</p>
      </div>

      <div class="footer">
        <p>This invoice was generated on ${today}</p>
        <p>${escapeHtml(detailsLine(clinic.name, clinic.phone, clinic.email))}</p>
      </div>
    </body>
    </html>
  `;
};

/**
 * The stored number for this exact invoice, allocating one on first issue.
 *
 * Shared by the printed and the downloaded invoice so the two carry the same
 * reference — they are the same document in two formats, and a patient holding
 * one while the clinic looks at the other has to be able to match them up.
 */
export const invoiceNumberFor = async (patient, billingItems) => {
  const issued = await issueDocumentNumberAsync({
    kind: 'invoice',
    patientId: patient?.id,
    billingIds: (billingItems || []).map((item) => item.id),
    total: invoiceTotals(billingItems).due,
  });
  return issued?.number || null;
};

export const printInvoice = async (patient, billingItems, clinicInfo = null) => {
  const number = await invoiceNumberFor(patient, billingItems);
  const html = generateInvoiceHTML(patient, billingItems, number, clinicInfo);
  return printHtml(html, { filename: documentName('Invoice', patientFullName(patient)) });
};

export default { generateInvoiceHTML, printInvoice, invoiceNumberFor };
