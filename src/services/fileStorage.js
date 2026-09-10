/**
 * Patient image storage.
 *
 * This used to do the work itself, in the renderer, through the Node
 * filesystem the preload exposes. That exists only in the desktop app, so on a
 * network device `savePatientImage` quietly returned null and the caller -
 * which expects a stored file back - fell over with an error. Viewing was
 * broken the same way: images were addressed as `file:///C:/...`, a path on the
 * front desk's own disk, which means nothing to a browser on another machine.
 *
 * Both jobs belong to the database layer, which the desktop reaches over IPC
 * and a network device over /api/db. One implementation, one set of
 * permissions, and no filesystem in the renderer at all.
 */

const databaseApi = () => (typeof window !== 'undefined' ? window.electronAPI?.database : null);

/** Read a picked file as the data URL the database layer expects. */
const readAsDataUrl = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Could not read that file'));
    reader.readAsDataURL(file);
  });

// Roughly what fits through the JSON body the network transport uses, with
// room for base64's overhead. Refused here with a sentence someone can act on,
// rather than at the far end with a 413.
const MAX_IMAGE_BYTES = 12 * 1024 * 1024;

/**
 * Store a picked image against a patient, returning the row to record for it.
 *
 * Throws rather than returning null: a failed upload used to look like a
 * successful one right up until the next line crashed.
 */
export const savePatientImage = async (patientId, file, category) => {
  if (!file) throw new Error('No file chosen');
  if (!/^image\//.test(file.type || '')) {
    throw new Error('That file is not an image');
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error('That image is too large. Please use one under 12MB.');
  }

  const api = databaseApi();
  if (!api?.savePatientImageFile) {
    throw new Error('Image storage is unavailable. Please try again.');
  }

  const dataUrl = await readAsDataUrl(file);
  const stored = await api.savePatientImageFile(patientId, {
    name: file.name,
    category,
    dataUrl,
  });
  if (!stored) throw new Error('The image could not be saved');
  return stored;
};

/** The image itself, as a data URL that works on any device. */
export const loadPatientImageData = async (imageId) => {
  const api = databaseApi();
  if (!api?.getPatientImageData || !imageId) return null;
  try {
    return await api.getPatientImageData(imageId);
  } catch {
    return null;
  }
};
