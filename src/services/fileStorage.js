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

import { createZip, dataUrlToBytes } from '../utils/zip';
import { saveBlob } from '../utils/saveFile';
import {
  documentName,
  imageFileName,
  uniqueName,
  withoutImageExtension,
} from '../utils/documentName';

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

/** A picked image as a data URL, or an error that says why it will not do. */
export const readImageFile = async (file) => {
  if (!file) throw new Error('No file chosen');
  if (!/^image\//.test(file.type || '')) {
    throw new Error('That file is not an image');
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error('That image is too large. Please use one under 12MB.');
  }
  return readAsDataUrl(file);
};

/**
 * Store a picked image against a patient, returning the row to record for it.
 *
 * Throws rather than returning null: a failed upload used to look like a
 * successful one right up until the next line crashed.
 */
export const savePatientImage = async (patientId, file, category) => {
  const dataUrl = await readImageFile(file);

  const api = databaseApi();
  if (!api?.savePatientImageFile) {
    throw new Error('Image storage is unavailable. Please try again.');
  }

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

/**
 * Save a set of images to wherever the user keeps their files.
 *
 * One image is handed over as itself. Several go into a single archive, named
 * after the patient - because downloading a dozen X-rays one at a time means a
 * dozen save dialogs on the desktop, and a browser asking a dozen times
 * whether the site may really download another file.
 *
 * Each picture is named by the name it carries in the gallery, with the
 * extension its actual content type calls for: the stored name is something a
 * person chose and may have no extension on it, or the wrong one.
 *
 * @returns {Promise<{saved: boolean, count: number, missing: number, name?: string}>}
 */
export const downloadPatientImages = async (images, patientName) => {
  const wanted = (images || []).filter(Boolean);
  if (wanted.length === 0) return { saved: false, count: 0, missing: 0 };

  const used = new Set();
  const files = [];
  let missing = 0;

  for (const image of wanted) {
    // Sequentially, not Promise.all: each of these is a whole image coming
    // back as base64, and a dozen at once is how a tablet runs out of memory.
    // eslint-disable-next-line no-await-in-loop
    const dataUrl = await loadPatientImageData(image.id);
    if (!dataUrl) {
      missing += 1;
      continue;
    }
    const base = imageFileName(image.file_name || 'Image', dataUrl);
    // Two pictures can carry the same name; two files in one folder cannot.
    const extension = base.slice(base.lastIndexOf('.'));
    const name = `${uniqueName(withoutImageExtension(base), used)}${extension}`;
    used.add(withoutImageExtension(name));
    files.push({
      name,
      data: dataUrlToBytes(dataUrl),
      date: image.created_at ? new Date(image.created_at) : undefined,
      type: /^data:([^;,]+)/.exec(dataUrl)?.[1],
    });
  }

  if (files.length === 0) {
    throw new Error(
      wanted.length === 1
        ? 'That image could not be found on disk.'
        : 'None of those images could be found on disk.'
    );
  }

  if (files.length === 1) {
    const [only] = files;
    const result = await saveBlob(new Blob([only.data], { type: only.type }), only.name);
    return { saved: result?.saved !== false, count: 1, missing, name: only.name };
  }

  const archive = `${documentName('Images', patientName)}.zip`;
  const result = await saveBlob(createZip(files), archive);
  return { saved: result?.saved !== false, count: files.length, missing, name: archive };
};
