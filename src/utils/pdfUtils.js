import { openExternal } from './printHtml';
import { currencySymbol } from './currency';
import html2canvas from 'html2canvas';
import jsPDF from 'jspdf';

/**
 * Generate a professional invoice PDF using jsPDF's text API.
 * @param {object} patient
 * @param {Array}  billingItems
 * @param {object} clinicInfo
 */
export const generateInvoicePDF = (patient, billingItems, clinicInfo) => {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = 210;
  const margin = 20;
  const contentW = pageW - margin * 2;

  // ── Header band ──────────────────────────────────────────
  doc.setFillColor(99, 102, 241); // indigo-500
  doc.rect(0, 0, pageW, 38, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(20);
  doc.setFont('helvetica', 'bold');
  doc.text(clinicInfo?.clinicName || 'DentCare', margin, 16);

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  const headerRight = [];
  if (clinicInfo?.address) headerRight.push(clinicInfo.address);
  if (clinicInfo?.phone) headerRight.push(`Phone: ${clinicInfo.phone}`);
  if (clinicInfo?.email) headerRight.push(clinicInfo.email);
  doc.text(headerRight, pageW - margin, 10, { align: 'right' });

  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text('INVOICE', pageW - margin, 28, { align: 'right' });

  // ── Invoice meta & Patient info ──────────────────────────
  doc.setTextColor(50, 50, 50);
  let y = 50;

  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.text('BILLED TO', margin, y);
  doc.text('INVOICE DATE', pageW / 2 + 10, y);

  y += 5;
  doc.setFont('helvetica', 'normal');
  const patientName = `${patient.first_name || ''} ${patient.last_name || ''}`.trim();
  doc.text(patientName, margin, y);
  doc.text(
    new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }),
    pageW / 2 + 10,
    y
  );

  if (patient.phone) {
    y += 5;
    doc.text(`Phone: ${patient.phone}`, margin, y);
  }
  if (patient.email) {
    y += 5;
    doc.text(`Email: ${patient.email}`, margin, y);
  }
  if (patient.patient_code) {
    y += 5;
    doc.text(`Patient ID: ${patient.patient_code}`, margin, y);
  }

  // ── Divider ────────────────────────────────────────────────
  y += 10;
  doc.setDrawColor(200, 200, 210);
  doc.setLineWidth(0.3);
  doc.line(margin, y, pageW - margin, y);
  y += 6;

  // ── Table header ────────────────────────────────────────────
  doc.setFillColor(243, 244, 246);
  doc.roundedRect(margin, y, contentW, 8, 1, 1, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(80, 80, 100);
  const col = {
    desc: margin + 2,
    date: margin + 90,
    status: margin + 125,
    amount: pageW - margin - 2,
  };
  doc.text('Description', col.desc, y + 5.5);
  doc.text('Date', col.date, y + 5.5);
  doc.text('Status', col.status, y + 5.5);
  doc.text('Amount', col.amount, y + 5.5, { align: 'right' });
  y += 12;

  // ── Table rows ───────────────────────────────────────────────
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(50, 50, 50);
  let subtotal = 0;
  let totalPaid = 0;

  billingItems.forEach((item, i) => {
    if (i % 2 === 0) {
      doc.setFillColor(250, 250, 255);
      doc.rect(margin, y - 3, contentW, 7, 'F');
    }
    const amount = parseFloat(item.amount) || 0;
    const paid = parseFloat(item.paid_amount) || (item.status === 'paid' ? amount : 0);
    subtotal += amount;
    totalPaid += paid;

    const dateStr = item.created_at ? item.created_at.split('T')[0] : '-';
    const statusLabel =
      item.status === 'paid' ? 'Paid' : item.status === 'partial' ? 'Partial' : 'Unpaid';

    // Status color
    if (item.status === 'paid') doc.setTextColor(16, 185, 129);
    else if (item.status === 'partial') doc.setTextColor(245, 158, 11);
    else doc.setTextColor(239, 68, 68);
    doc.text(statusLabel, col.status, y + 1);
    doc.setTextColor(50, 50, 50);

    doc.text(doc.splitTextToSize(item.description || '-', 85)[0], col.desc, y + 1);
    doc.text(dateStr, col.date, y + 1);
    doc.text(`${currencySymbol()}${amount.toFixed(2)}`, col.amount, y + 1, { align: 'right' });

    y += 7;

    // Page break if needed
    if (y > 260) {
      doc.addPage();
      y = 20;
    }
  });

  // ── Totals ────────────────────────────────────────────────────
  y += 4;
  doc.setLineWidth(0.3);
  doc.setDrawColor(200, 200, 210);
  doc.line(pageW / 2, y, pageW - margin, y);
  y += 6;

  const outstanding = subtotal - totalPaid;
  const totals = [
    { label: 'Subtotal', value: subtotal },
    { label: 'Paid', value: totalPaid },
    { label: 'Balance Due', value: outstanding, bold: true },
  ];

  totals.forEach(({ label, value, bold }) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(bold ? 10 : 9);
    if (bold) doc.setTextColor(99, 102, 241);
    else doc.setTextColor(80, 80, 100);
    doc.text(label, pageW / 2 + 10, y);
    doc.text(`${currencySymbol()}${value.toFixed(2)}`, pageW - margin, y, { align: 'right' });
    y += 7;
  });

  // ── Footer ─────────────────────────────────────────────────
  doc.setFillColor(243, 244, 246);
  doc.rect(0, 282, pageW, 15, 'F');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(120, 120, 140);
  doc.text('Thank you for choosing us for your dental care.', pageW / 2, 289, { align: 'center' });
  doc.text(`Generated by DentCare • ${new Date().toLocaleDateString()}`, pageW / 2, 294, {
    align: 'center',
  });

  return doc;
};

/**
 * Download an invoice PDF for a patient.
 */
export const downloadInvoicePDF = (patient, billingItems, clinicInfo) => {
  const doc = generateInvoicePDF(patient, billingItems, clinicInfo);
  const filename = `invoice_${patient.patient_code || patient.id}_${new Date().toISOString().split('T')[0]}.pdf`;
  doc.save(filename);
};

/**
 * Generate PDF from HTML content
 * @param {string} htmlContent - HTML string to convert
 * @param {string} filename - Filename for the PDF
 * @returns {Promise<Blob>} PDF blob
 */
export const generatePDF = async (htmlContent, _filename = 'document.pdf') => {
  // Create a temporary container
  const container = document.createElement('div');
  container.innerHTML = htmlContent;
  container.style.cssText = `
    position: absolute;
    left: -9999px;
    width: 794px;
    padding: 40px;
    background: white;
    font-family: 'Segoe UI', Arial, sans-serif;
  `;
  document.body.appendChild(container);

  try {
    // Convert to canvas
    const canvas = await html2canvas(container, {
      scale: 2,
      useCORS: true,
      logging: false,
      backgroundColor: 'background.paper',
    });

    // Create PDF
    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
    });

    const imgData = canvas.toDataURL('image/png');
    const imgWidth = 210; // A4 width in mm
    const pageHeight = 297; // A4 height in mm
    const imgHeight = (canvas.height * imgWidth) / canvas.width;
    let heightLeft = imgHeight;
    let position = 0;

    // Add first page
    pdf.addImage(imgData, 'PNG', 0, position, imgWidth, imgHeight);
    heightLeft -= pageHeight;

    // Add additional pages if needed
    while (heightLeft > 0) {
      position = heightLeft - imgHeight;
      pdf.addPage();
      pdf.addImage(imgData, 'PNG', 0, position, imgWidth, imgHeight);
      heightLeft -= pageHeight;
    }

    document.body.removeChild(container);
    return pdf.output('blob');
  } catch (error) {
    document.body.removeChild(container);
    throw error;
  }
};

/**
 * Download PDF from HTML content
 * @param {string} htmlContent - HTML string to convert
 * @param {string} filename - Filename for the PDF
 */
export const downloadPDF = async (htmlContent, filename = 'document.pdf') => {
  const blob = await generatePDF(htmlContent, filename);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return true;
};

/**
 * Share via WhatsApp with a message
 * For desktop apps, this opens WhatsApp Web with the message
 * @param {string} message - Message to share
 * @param {string} phoneNumber - Optional phone number (with country code, no +)
 */
export const shareToWhatsApp = (message, phoneNumber = '') => {
  const encodedMessage = encodeURIComponent(message);
  const baseUrl = phoneNumber
    ? `https://wa.me/${phoneNumber}?text=${encodedMessage}`
    : `https://wa.me/?text=${encodedMessage}`;

  // window.open is denied in the desktop app, so this silently did nothing.
  // openExternal hands the link to the OS browser instead.
  openExternal(baseUrl).catch(() => {
    // nothing more we can do; the caller already has the message text
  });
};

/**
 * Save PDF to file and provide WhatsApp sharing option
 * @param {string} htmlContent - HTML content to convert
 * @param {string} filename - Filename for the PDF
 * @param {string} shareMessage - Message to accompany the file
 */
export const savePDFAndShare = async (htmlContent, filename, shareMessage) => {
  await downloadPDF(htmlContent, filename);

  const fullMessage = `${shareMessage}\n\n(PDF saved as: ${filename})`;
  shareToWhatsApp(fullMessage);

  return true;
};
