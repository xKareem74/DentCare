/**
 * A receipt for money actually received.
 *
 * The app could print an invoice — a statement of what is owed — and nothing
 * else. When a patient handed over cash at the desk there was no document to
 * give them: no proof for them, and no counter-proof for the clinic. It is the
 * most common thing anyone asks for after paying.
 *
 * A receipt is not an invoice with different words on it. An invoice looks
 * forward at a debt and can be reissued as that debt changes; a receipt records
 * one event that already happened — this much money, on this day, by this
 * method, taken by this person — and must never change afterwards. So it is
 * built from the payment row rather than from the charge, carries its own
 * number sequence, and reprints identically forever.
 */

import { printHtml, escapeHtml } from '../../utils/printHtml';
import { documentName, patientFullName } from '../../utils/documentName';
import { currencySymbol } from '../../utils/currency';
import { detailsLine, realClinicDetails } from '../../utils/clinicDetails';
import { issueDocumentNumberAsync } from '../../services/database';
import { outstanding, netAmount } from '../../../public/billing-math';
import { format, parseISO, isValid } from 'date-fns';

const money = (value) => `${currencySymbol()}${parseFloat(value || 0).toFixed(2)}`;

const prettyDate = (raw) => {
  if (!raw) return '—';
  const parsed = parseISO(String(raw).split('T')[0]);
  return isValid(parsed) ? format(parsed, 'd MMMM yyyy') : String(raw);
};

/** How the money moved, in the words a patient would use. */
const METHOD_LABELS = {
  cash: 'Cash',
  card: 'Card',
  transfer: 'Bank transfer',
  cheque: 'Cheque',
  insurance: 'Insurance',
  other: 'Other',
};

const methodLabel = (method) => {
  if (!method) return null;
  const key = String(method).toLowerCase();
  return METHOD_LABELS[key] || String(method);
};

/** One label/value line, dropped entirely when there is nothing to say. */
const detailRow = (label, value) =>
  value
    ? `
        <div class="detail-row">
          <span class="detail-label">${escapeHtml(label)}</span>
          <span class="detail-value">${escapeHtml(value)}</span>
        </div>`
    : '';

/**
 * @param {object} patient
 * @param {object} payment      a row from the payments table
 * @param {object} [billingItem] the charge it was taken against, for context
 * @param {string} [receiptNumber]
 * @param {object} [clinicInfo]
 */
export const generateReceiptHTML = (
  patient,
  payment,
  billingItem = null,
  receiptNumber = null,
  clinicInfo = null
) => {
  const clinic = realClinicDetails(clinicInfo);
  const isRefund = payment?.kind === 'refund';
  const amount = parseFloat(payment?.amount || 0);

  // What is left on the charge after this payment. Shown because the question
  // a patient asks while the receipt is still in their hand is "so am I clear
  // now?", and sending them back to the desk to find out is a wasted trip.
  const remaining = billingItem ? outstanding(billingItem) : null;

  const title = isRefund ? 'REFUND RECEIPT' : 'RECEIPT';
  const amountLabel = isRefund ? 'Amount refunded' : 'Amount received';

  return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <title>${escapeHtml(documentName(isRefund ? 'Refund Receipt' : 'Receipt', patientFullName(patient), payment?.paid_at))}</title>
      <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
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
          margin-bottom: 36px;
          padding-bottom: 20px;
          border-bottom: 3px solid #059669;
        }
        .clinic-info h1 { color: #059669; font-size: 26px; margin-bottom: 5px; }
        .clinic-info p { color: #666; font-size: 14px; }
        .receipt-info { text-align: right; }
        .receipt-info h2 {
          color: #059669;
          font-size: 20px;
          letter-spacing: 1px;
          margin-bottom: 8px;
        }
        .receipt-info p { font-size: 14px; color: #666; }
        .receipt-number { font-weight: bold; color: #333; }

        .amount-block {
          background: #ECFDF5;
          border: 1px solid #A7F3D0;
          border-radius: 8px;
          padding: 24px 28px;
          margin-bottom: 32px;
          text-align: center;
        }
        .amount-block .label {
          font-size: 12px;
          text-transform: uppercase;
          letter-spacing: 1px;
          color: #047857;
          font-weight: 600;
        }
        .amount-block .amount {
          font-size: 40px;
          font-weight: bold;
          color: #047857;
          line-height: 1.2;
          margin-top: 6px;
        }
        .amount-block.refund {
          background: #FEF2F2;
          border-color: #FECACA;
        }
        .amount-block.refund .label,
        .amount-block.refund .amount { color: #B91C1C; }

        .details { margin-bottom: 28px; }
        .detail-row {
          display: flex;
          justify-content: space-between;
          padding: 10px 0;
          border-bottom: 1px solid #eee;
          font-size: 14px;
        }
        .detail-label { color: #666; }
        .detail-value { font-weight: 500; color: #333; text-align: right; }

        .balance {
          padding: 14px 18px;
          border-radius: 6px;
          font-size: 14px;
          margin-bottom: 28px;
        }
        .balance.clear { background: #ECFDF5; color: #047857; }
        .balance.owing { background: #FFFBEB; color: #B45309; }

        .footer {
          margin-top: 48px;
          padding-top: 20px;
          border-top: 1px solid #eee;
          text-align: center;
          color: #999;
          font-size: 12px;
        }
        @media print {
          body { padding: 20px; }
          .no-print { display: none; }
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
        <div class="receipt-info">
          <h2>${title}</h2>
          ${receiptNumber ? `<p class="receipt-number">${escapeHtml(receiptNumber)}</p>` : ''}
          <p>${prettyDate(payment?.paid_at)}</p>
        </div>
      </div>

      <div class="amount-block ${isRefund ? 'refund' : ''}">
        <div class="label">${amountLabel}</div>
        <div class="amount">${money(amount)}</div>
      </div>

      <div class="details">
        ${detailRow('Received from', patientFullName(patient))}
        ${detailRow('Patient ID', patient?.patient_code || (patient?.id ? `#${patient.id}` : null))}
        ${detailRow('For', billingItem?.description || null)}
        ${billingItem ? detailRow('Charge total', money(netAmount(billingItem))) : ''}
        ${detailRow('Method', methodLabel(payment?.method))}
        ${detailRow('Reference', payment?.reference)}
        ${detailRow('Paid by', payment?.payer === 'insurer' ? 'Insurer' : 'Patient')}
        ${detailRow('Received by', payment?.taken_by)}
        ${detailRow('Note', payment?.notes)}
      </div>

      ${
        remaining === null
          ? ''
          : remaining > 0
            ? `<div class="balance owing">${money(remaining)} remains outstanding on this charge.</div>`
            : `<div class="balance clear">This charge is now settled in full. Nothing further is due.</div>`
      }

      <div class="footer">
        <p>Thank you.</p>
        <p>${escapeHtml(detailsLine(clinic.name, clinic.phone, clinic.email))}</p>
      </div>
    </body>
    </html>
  `;
};

/**
 * The stored number for this receipt, allocating one on first issue.
 *
 * Keyed on the payment, so a patient who asks for another copy gets the same
 * receipt rather than a second one for money that was only handed over once.
 */
export const receiptNumberFor = async (patient, payment) => {
  const issued = await issueDocumentNumberAsync({
    kind: 'receipt',
    patientId: patient?.id,
    paymentId: payment?.id,
    total: payment?.amount,
  });
  return issued?.number || null;
};

export const printReceipt = async (patient, payment, billingItem = null, clinicInfo = null) => {
  const number = await receiptNumberFor(patient, payment);
  const html = generateReceiptHTML(patient, payment, billingItem, number, clinicInfo);
  return printHtml(html, {
    filename: documentName(
      payment?.kind === 'refund' ? 'Refund Receipt' : 'Receipt',
      patientFullName(patient),
      payment?.paid_at
    ),
  });
};

export default { generateReceiptHTML, printReceipt, receiptNumberFor };
