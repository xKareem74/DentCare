/**
 * Hand a finished file to the user, on whichever device they are using.
 *
 * Lives on its own rather than inside pdfUtils because saving a file has
 * nothing to do with making a PDF, and everything that wants to save something
 * would otherwise pull jsPDF and html2canvas along with it.
 */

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

const FILTER_LABELS = {
  pdf: 'PDF',
  zip: 'ZIP archive',
  csv: 'CSV',
  jpg: 'JPEG image',
  jpeg: 'JPEG image',
  png: 'PNG image',
};

/**
 * What the desktop save dialog should offer, worked out from the name.
 *
 * Without this every save offered "PDF" and appended .pdf, so an X-ray saved
 * from the gallery arrived as a JPEG called .pdf and would not open.
 */
export const saveFilters = (filename) => {
  const match = /\.([a-z0-9]{1,8})$/i.exec(String(filename ?? ''));
  if (!match) return undefined;
  const ext = match[1].toLowerCase();
  return [{ name: FILTER_LABELS[ext] || `${ext.toUpperCase()} file`, extensions: [ext] }];
};

/**
 * Save a blob under a given name.
 *
 * In the desktop app this goes through a save dialog: Electron installs no
 * download handler, so the browser's anchor-and-blob trick had nothing to catch
 * it and the file was simply dropped. Over the network, on a phone, the anchor
 * is the right answer and does work — so both paths exist and the app picks.
 */
export const saveBlob = async (blob, filename, filters) => {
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
    return window.electronAPI.saveFile({
      filename,
      data: btoa(binary),
      filters: filters || saveFilters(filename),
    });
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

export default saveBlob;
