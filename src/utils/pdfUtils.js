import { openExternal } from './printHtml';
import { pdfFileName, patientFullName } from './documentName';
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

// Blob.arrayBuffer() is the modern way and is missing on older mobile browsers,
// which is exactly the audience reaching this app over the clinic wifi.
const blobToArrayBuffer = (blob) => {
  if (typeof blob.arrayBuffer === 'function') return blob.arrayBuffer();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
};

/**
 * Hand a finished file to the user.
 *
 * In the desktop app this goes through a save dialog: Electron installs no
 * download handler, so the browser's anchor-and-blob trick had nothing to catch
 * it and the file was simply dropped. Over the network, on a phone, the anchor
 * is the right answer and does work — so both paths exist and the app picks.
 */
export const saveBlob = async (blob, filename) => {
  const ipc = typeof window !== 'undefined' && window.electronAPI?.saveFile;
  if (ipc) {
    const buffer = await blobToArrayBuffer(blob);
    // btoa in chunks: spreading a large array into String.fromCharCode blows
    // the call stack on anything the size of a real document.
    const bytes = new Uint8Array(buffer);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 8192) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
    }
    return window.electronAPI.saveFile({ filename, data: btoa(binary) });
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  // Revoking on the next line cancelled the download before it began: the click
  // starts the save asynchronously and the URL has to outlive it.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return { saved: true };
};

/**
 * Download an invoice PDF for a patient.
 */
export const downloadInvoicePDF = async (patient, billingItems, clinicInfo) => {
  const doc = generateInvoicePDF(patient, billingItems, clinicInfo);
  // Was named after the patient's database row and a UTC date, which is how
  // invoices ended up as a word and two numbers nobody could match to anyone.
  const filename = pdfFileName('Invoice', patientFullName(patient));
  // doc.save() is jsPDF's own version of the anchor trick, with the same hole
  // in the desktop app. Hand the bytes to the shared saver instead.
  return saveBlob(doc.output('blob'), filename);
};

/**
 * The direction a document declares on its <html> tag, or null.
 *
 * Assigning a whole document to innerHTML throws the <html> tag away - the
 * parser keeps only what belongs inside a body - and dir="rtl" goes with it.
 * An Arabic sheet then laid out as a left-to-right paragraph: the tick marks
 * moved to the wrong end of every line, the brackets came out mirrored, and
 * the date read "September 2026 10". Nothing was wrong with the sheet; it
 * just never got told which way to run.
 */
export const declaredDirection = (html) => {
  const match = String(html ?? '').match(/<html[^>]*\sdir\s*=\s*["']?(rtl|ltr)/i);
  return match ? match[1].toLowerCase() : null;
};

/**
 * A hair over a full page of content is rounding, not another page's worth.
 */
export const REMAINDER_TOLERANCE_MM = 2;

/**
 * How much to shrink a rendered sheet so it does not spill onto a near-empty
 * page. Returns 1 when it already fits, or when shrinking would go too far.
 *
 * Slicing a tall image at fixed page intervals meant a sheet running a
 * millimetre past A4 gained a whole second page holding that millimetre -
 * which reads as a blank page, and seven of the instruction sheets did exactly
 * that. Losing a few percent of size is a far better trade than gaining a
 * page. MIN_SCALE is where that stops being true: a sheet needing more than a
 * tenth shaved off is genuinely a two-page document, and squeezing it would
 * only leave an instruction the patient cannot read.
 *
 * @param {number} contentHeightMm  the rendered sheet's height
 * @param {number} pageHeightMm     the paper's height
 * @returns {number} a scale factor in (0, 1]
 */
export const fitToPages = (contentHeightMm, pageHeightMm) => {
  const MIN_SCALE = 0.9;
  if (!(contentHeightMm > 0) || !(pageHeightMm > 0)) return 1;

  const spill = contentHeightMm % pageHeightMm;
  // Already landing on a page boundary, give or take rounding.
  if (spill === 0 || pageHeightMm - spill < REMAINDER_TOLERANCE_MM) return 1;

  const fewerPages = Math.max(1, Math.ceil(contentHeightMm / pageHeightMm) - 1);
  const scale = (fewerPages * pageHeightMm) / contentHeightMm;
  if (scale >= 1) return 1;
  return scale >= MIN_SCALE ? scale : 1;
};

/**
 * Generate a PDF from HTML.
 *
 * In the desktop app this is Chromium's own PDF writer, which gives real text
 * and real pagination. Everything below it is the fallback for the LAN browser
 * build, where there is no main process to ask.
 *
 * @param {string} htmlContent - HTML string to convert
 * @param {string} filename - Filename for the PDF
 * @returns {Promise<Blob>} PDF blob
 */
export const generatePDF = async (htmlContent, filename = 'document.pdf') => {
  const rendered = await renderPDFInMain(htmlContent, { filename });
  if (rendered) return rendered;
  return generatePDFFromCanvas(htmlContent, filename);
};

/**
 * Ask main to render the PDF. Returns null when that is not available or it
 * failed, so the caller falls back rather than handing the user nothing.
 */
const renderPDFInMain = async (htmlContent, options = {}) => {
  if (!(typeof window !== 'undefined' && window.electronAPI?.pdf?.html)) return null;
  try {
    const result = await window.electronAPI.pdf.html(htmlContent, options);
    if (!result?.success || !result.data) return null;
    const binary = atob(result.data);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type: 'application/pdf' });
  } catch {
    // A failure here is not worth losing the document over - the canvas path
    // below still produces something the user can save.
    return null;
  }
};

/**
 * The fallback: photograph the page and slice it into A4 pieces.
 *
 * Kept for the browser build, where main is not there to do it properly. It is
 * the weaker of the two - the text becomes an image - so it is not the first
 * choice anywhere main is available.
 */
const generatePDFFromCanvas = async (htmlContent, _filename = 'document.pdf') => {
  // Create a temporary container
  const container = document.createElement('div');
  container.innerHTML = htmlContent;

  const declaredDir = declaredDirection(htmlContent);
  if (declaredDir) container.setAttribute('dir', declaredDir);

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
      // A real colour, not a theme token. 'background.paper' is a path MUI
      // understands inside an `sx` prop and nothing else does: html2canvas
      // parses this string as CSS, found two values where it wanted one, and
      // threw — so every Save as PDF in the app failed before drawing anything.
      // White is right regardless of theme: this is a document for paper, and
      // a clinic running the app in dark mode still wants a white page.
      backgroundColor: '#ffffff',
    });

    // Create PDF
    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
    });

    // JPEG, not PNG. These pages are a photograph of rendered HTML, and PNG
    // stores every pixel of a mostly-white A4 sheet losslessly — a one-page lab
    // request came out at 8MB, too big to email and slow to write. At this
    // quality the text is indistinguishable and the file is a fraction of the
    // size.
    const imgData = canvas.toDataURL('image/jpeg', 0.92);
    const pageWidth = 210; // A4 width in mm
    const pageHeight = 297; // A4 height in mm

    let imgWidth = pageWidth;
    let imgHeight = (canvas.height * pageWidth) / canvas.width;

    const fitScale = fitToPages(imgHeight, pageHeight);
    imgWidth *= fitScale;
    imgHeight *= fitScale;

    // Centred, since shrinking leaves a margin either side.
    const offsetX = (pageWidth - imgWidth) / 2;

    let heightLeft = imgHeight;
    let position = 0;

    pdf.addImage(imgData, 'JPEG', offsetX, position, imgWidth, imgHeight);
    heightLeft -= pageHeight;

    while (heightLeft > REMAINDER_TOLERANCE_MM) {
      position = heightLeft - imgHeight;
      pdf.addPage();
      pdf.addImage(imgData, 'JPEG', offsetX, position, imgWidth, imgHeight);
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
  return saveBlob(blob, filename);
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
