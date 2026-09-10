import { printHtml } from '../../utils/printHtml';
import { documentName, patientFullName } from '../../utils/documentName';
import { currencySymbol } from '../../utils/currency';
import { format } from 'date-fns';

const defaultClinicInfo = {
  name: 'DentCare Clinic',
  address: '123 Main Street',
  phone: '555-0100',
  email: 'info@dentcare.com',
};

export const generateInvoiceHTML = (
  patient,
  billingItems,
  invoiceNumber = null,
  clinicInfo = null
) => {
  const clinic = { ...defaultClinicInfo, ...clinicInfo };
  const today = format(new Date(), 'd MMMM yyyy');
  const invNumber = invoiceNumber || `INV-${Date.now().toString().slice(-8)}`;

  const total = billingItems.reduce((sum, item) => sum + (parseFloat(item.amount) || 0), 0);
  const paid = billingItems
    .filter((item) => item.status === 'paid')
    .reduce((sum, item) => sum + (parseFloat(item.amount) || 0), 0);
  const due = total - paid;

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
        .status-pending {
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
          <h1>${clinic.name}</h1>
          <p>${clinic.address}</p>
          <p>Phone: ${clinic.phone}</p>
          <p>Email: ${clinic.email}</p>
        </div>
        <div class="invoice-info">
          <h2>INVOICE</h2>
          <p class="invoice-number">${invNumber}</p>
          <p>Date: ${today}</p>
        </div>
      </div>

      <div class="parties">
        <div class="party">
          <h3>Bill To</h3>
          <p><strong>${patient.first_name} ${patient.last_name}</strong></p>
          ${patient.address ? `<p>${patient.address}</p>` : ''}
          ${patient.phone ? `<p>Phone: ${patient.phone}</p>` : ''}
          ${patient.email ? `<p>Email: ${patient.email}</p>` : ''}
        </div>
        <div class="party">
          <h3>Patient ID</h3>
          <p>#${patient.id}</p>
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
              <td>${item.description || 'Service'}</td>
              <td>${item.created_at ? format(new Date(item.created_at), 'd MMM yyyy') : '-'}</td>
              <td><span class="status-badge status-${item.status}">${item.status}</span></td>
              <td>${currencySymbol()}${parseFloat(item.amount).toFixed(2)}</td>
            </tr>
          `
            )
            .join('')}
        </tbody>
      </table>

      <div class="totals">
        <div class="totals-row">
          <span>Subtotal</span>
          <span>${currencySymbol()}${total.toFixed(2)}</span>
        </div>
        <div class="totals-row">
          <span>Paid</span>
          <span>${currencySymbol()}${paid.toFixed(2)}</span>
        </div>
        <div class="totals-row total ${due > 0 ? 'due' : ''}">
          <span>Amount Due</span>
          <span>${currencySymbol()}${due.toFixed(2)}</span>
        </div>
      </div>

      <div class="payment-info">
        <h4>Payment Information</h4>
        <p>Please make payment at your next visit or contact us for payment options.</p>
        <p>Thank you for choosing ${clinic.name}!</p>
      </div>

      <div class="footer">
        <p>This invoice was generated on ${today}</p>
        <p>${clinic.name} • ${clinic.phone} • ${clinic.email}</p>
      </div>
    </body>
    </html>
  `;
};

export const printInvoice = (patient, billingItems, clinicInfo = null) => {
  const html = generateInvoiceHTML(patient, billingItems, null, clinicInfo);
  return printHtml(html, { filename: documentName('Invoice', patientFullName(patient)) });
};

export default { generateInvoiceHTML, printInvoice };
