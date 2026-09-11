/**
 * Getting pictures back out of a patient's record.
 *
 * One image comes down as itself, under the name it carries in the gallery.
 * Several come down as one archive, because downloading a dozen X-rays
 * separately means a dozen save dialogs on the desktop and a browser asking a
 * dozen times whether the site may really download another file.
 */
const mockSaved = { calls: [] };

jest.mock('../../utils/saveFile', () => ({
  saveBlob: jest.fn(async (blob, filename) => {
    mockSaved.calls.push({ blob, filename });
    return { saved: true };
  }),
}));

// The archive's own bytes are covered in utils/__tests__/zip.test.js; here it
// only matters what went into it, and under what names.
jest.mock('../../utils/zip', () => ({
  createZip: jest.fn((files) => ({ zipped: files })),
  dataUrlToBytes: jest.fn((dataUrl) => new Uint8Array([dataUrl.length])),
}));

import { downloadPatientImages } from '../fileStorage';
import { createZip } from '../../utils/zip';

const image = (id, file_name, extra = {}) => ({
  id,
  file_name,
  created_at: '2026-09-10T09:00:00.000Z',
  ...extra,
});

const bytesFor = {};
const setStored = (map) => {
  Object.assign(bytesFor, map);
};

beforeEach(() => {
  jest.clearAllMocks();
  mockSaved.calls = [];
  Object.keys(bytesFor).forEach((k) => delete bytesFor[k]);
  window.electronAPI = {
    database: {
      getPatientImageData: jest.fn(async (id) => bytesFor[id] ?? null),
    },
  };
});

describe('downloadPatientImages — one image', () => {
  it('saves the image itself, named as the gallery names it', async () => {
    setStored({ 3: 'data:image/png;base64,AAAA' });

    const result = await downloadPatientImages([image(3, 'Upper left molar')], 'Sara Ahmed');

    expect(mockSaved.calls).toHaveLength(1);
    expect(mockSaved.calls[0].filename).toBe('Upper left molar.png');
    expect(createZip).not.toHaveBeenCalled();
    expect(result).toMatchObject({ saved: true, count: 1, missing: 0 });
  });

  it('takes the extension from the image data, not from the stored name', async () => {
    // The stored name is something a person chose. It may have no extension on
    // it, or the wrong one left over from the camera.
    setStored({ 3: 'data:image/jpeg;base64,AAAA' });

    await downloadPatientImages([image(3, 'IMG_4821.PNG')], 'Sara Ahmed');

    expect(mockSaved.calls[0].filename).toBe('IMG_4821.jpg');
  });

  it('says so rather than saving an empty file when the picture is gone', async () => {
    await expect(downloadPatientImages([image(3, 'Missing')], 'Sara Ahmed')).rejects.toThrow(
      /could not be found on disk/i
    );
    expect(mockSaved.calls).toHaveLength(0);
  });

  it('does nothing at all when nothing was chosen', async () => {
    const result = await downloadPatientImages([], 'Sara Ahmed');

    expect(result).toEqual({ saved: false, count: 0, missing: 0 });
    expect(mockSaved.calls).toHaveLength(0);
  });
});

describe('downloadPatientImages — several images', () => {
  it('puts them in one archive named after the patient', async () => {
    setStored({ 1: 'data:image/png;base64,AAAA', 2: 'data:image/jpeg;base64,BBBB' });

    const result = await downloadPatientImages(
      [image(1, 'X-ray one'), image(2, 'X-ray two')],
      'Sara Ahmed'
    );

    expect(mockSaved.calls).toHaveLength(1);
    expect(mockSaved.calls[0].filename).toMatch(/^Images - Sara Ahmed - \d{4}-\d{2}-\d{2}\.zip$/);
    expect(createZip.mock.calls[0][0].map((f) => f.name)).toEqual([
      'X-ray one.png',
      'X-ray two.jpg',
    ]);
    expect(result).toMatchObject({ saved: true, count: 2, missing: 0 });
  });

  it('keeps two identically-named pictures apart inside the archive', async () => {
    // Two rows can carry the same name; two files in one folder cannot, and an
    // unzip tool would silently overwrite one with the other.
    setStored({ 1: 'data:image/png;base64,AAAA', 2: 'data:image/png;base64,BBBB' });

    await downloadPatientImages([image(1, 'X-ray'), image(2, 'X-ray')], 'Sara Ahmed');

    expect(createZip.mock.calls[0][0].map((f) => f.name)).toEqual(['X-ray.png', 'X-ray (2).png']);
  });

  it('carries on without the ones that are missing, and counts them', async () => {
    setStored({ 1: 'data:image/png;base64,AAAA', 3: 'data:image/png;base64,CCCC' });

    const result = await downloadPatientImages(
      [image(1, 'One'), image(2, 'Gone'), image(3, 'Three')],
      'Sara Ahmed'
    );

    expect(createZip.mock.calls[0][0].map((f) => f.name)).toEqual(['One.png', 'Three.png']);
    expect(result).toMatchObject({ saved: true, count: 2, missing: 1 });
  });

  it('refuses rather than saving an empty archive when none of them are there', async () => {
    await expect(
      downloadPatientImages([image(1, 'One'), image(2, 'Two')], 'Sara Ahmed')
    ).rejects.toThrow(/none of those images/i);
  });

  it('reports the save dialog being dismissed as not saved', async () => {
    setStored({ 1: 'data:image/png;base64,AAAA', 2: 'data:image/png;base64,BBBB' });
    const { saveBlob } = require('../../utils/saveFile');
    saveBlob.mockResolvedValueOnce({ saved: false, canceled: true });

    const result = await downloadPatientImages([image(1, 'One'), image(2, 'Two')], 'Sara Ahmed');

    expect(result.saved).toBe(false);
  });
});
