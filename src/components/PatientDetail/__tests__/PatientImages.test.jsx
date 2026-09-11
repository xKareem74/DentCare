import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import PatientImages from '../PatientImages';
import { imageName } from '../../../utils/documentName';

/**
 * The gallery is where a patient's X-rays and photographs live, and until now
 * it took one file at a time, named each one whatever the camera called it,
 * and offered no way to get a picture back out again.
 */

jest.mock('../../../services/database', () => ({
  getPatientImagesAsync: jest.fn(),
  addPatientImage: jest.fn().mockResolvedValue(undefined),
  updatePatientImage: jest.fn().mockResolvedValue(undefined),
  deletePatientImage: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('../../../services/fileStorage', () => ({
  savePatientImage: jest.fn(),
  loadPatientImageData: jest.fn().mockResolvedValue('data:image/png;base64,AAAA'),
  downloadPatientImages: jest.fn(),
}));

const db = require('../../../services/database');
const storage = require('../../../services/fileStorage');

const image = (id, overrides = {}) => ({
  id,
  file_name: `Image ${id}`,
  category: 'xrays',
  created_at: '2026-09-10T09:00:00.000Z',
  ...overrides,
});

const pngFile = (name) => new File([new Uint8Array([1, 2, 3])], name, { type: 'image/png' });

const renderGallery = async (images = []) => {
  db.getPatientImagesAsync.mockResolvedValue(images);
  const view = render(<PatientImages patientId={7} patientName="Sara Ahmed" />);
  await waitFor(() => expect(db.getPatientImagesAsync).toHaveBeenCalled());
  return view;
};

const fileInput = () => document.querySelector('input[type="file"]');

beforeEach(() => {
  jest.clearAllMocks();
  storage.savePatientImage.mockImplementation(async (patientId, file, category) => ({
    file_name: file.name,
    file_path: `/data/${file.name}`,
    category,
  }));
  storage.loadPatientImageData.mockResolvedValue('data:image/png;base64,AAAA');
  storage.downloadPatientImages.mockResolvedValue({ saved: true, count: 1, missing: 0, name: 'x' });
});

describe('PatientImages — uploading several at once', () => {
  it('accepts more than one file', async () => {
    await renderGallery();
    expect(fileInput()).toHaveAttribute('multiple');
  });

  it('stores every file that was picked, not just the first', async () => {
    await renderGallery();

    await userEvent.upload(fileInput(), [
      pngFile('IMG_4821.png'),
      pngFile('IMG_4822.png'),
      pngFile('IMG_4823.png'),
    ]);

    await waitFor(() => expect(db.addPatientImage).toHaveBeenCalledTimes(3));
    expect(storage.savePatientImage).toHaveBeenCalledTimes(3);
  });

  it('names them by category, patient and date instead of by the camera', async () => {
    await renderGallery();

    await userEvent.upload(fileInput(), [pngFile('IMG_4821.png'), pngFile('IMG_4822.png')]);

    await waitFor(() => expect(db.addPatientImage).toHaveBeenCalledTimes(2));
    const names = db.addPatientImage.mock.calls.map(([, img]) => img.file_name);

    expect(names[0]).toMatch(/^X-ray - Sara Ahmed - \d{4}-\d{2}-\d{2}$/);
    // Two uploaded the same second would otherwise be given the same name,
    // which is worse than the camera's: at least those were distinct.
    expect(names[1]).toMatch(/^X-ray - Sara Ahmed - \d{4}-\d{2}-\d{2} \(2\)$/);
  });

  it('numbers around the names already in the gallery', async () => {
    // The app's own name, not a hand-rolled one. toISOString() gives the
    // UTC date, which stops matching the clinic's local date every night
    // between midnight here and midnight in London — so this test passed
    // by day and failed in the small hours.
    const existing = imageName('xrays', 'Sara Ahmed');
    await renderGallery([image(1, { file_name: existing })]);

    await userEvent.upload(fileInput(), [pngFile('IMG_4821.png')]);

    await waitFor(() => expect(db.addPatientImage).toHaveBeenCalledTimes(1));
    expect(db.addPatientImage.mock.calls[0][1].file_name).toBe(`${existing} (2)`);
  });

  it('keeps the file itself on disk under its own name, extension and all', async () => {
    // The name on the row is a label; the path has to keep pointing at a real
    // file, and the extension is how its type is worked out when it is read.
    await renderGallery();

    await userEvent.upload(fileInput(), [pngFile('IMG_4821.png')]);

    await waitFor(() => expect(db.addPatientImage).toHaveBeenCalled());
    expect(db.addPatientImage.mock.calls[0][1].file_path).toBe('/data/IMG_4821.png');
  });

  it('lets the good files through when one of them fails', async () => {
    storage.savePatientImage.mockImplementation(async (patientId, file, category) => {
      if (file.name === 'broken.png')
        throw new Error('That image is too large. Use one under 12MB.');
      return { file_name: file.name, file_path: `/data/${file.name}`, category };
    });
    await renderGallery();

    await userEvent.upload(fileInput(), [
      pngFile('good1.png'),
      pngFile('broken.png'),
      pngFile('good2.png'),
    ]);

    await waitFor(() => expect(db.addPatientImage).toHaveBeenCalledTimes(2));
    expect(await screen.findByText(/Added 2 of 3/)).toBeInTheDocument();
    expect(screen.getByText(/broken\.png/)).toBeInTheDocument();
  });
});

describe('PatientImages — picking without opening', () => {
  it('does not blow the image up to full screen when it is ticked', async () => {
    await renderGallery([image(1)]);

    await userEvent.click(await screen.findByLabelText('Select Image 1'));

    expect(screen.getByLabelText('Select Image 1')).toBeChecked();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('does not open it for a keyboard user either', async () => {
    // The picture is activatable in its own right, so a Space press on a tick
    // nested inside it would both select the image and open the lightbox on
    // top of it.
    await renderGallery([image(1)]);

    const tick = await screen.findByLabelText('Select Image 1');
    tick.focus();
    await userEvent.keyboard(' ');

    expect(tick).toBeChecked();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('still opens full size when the picture itself is clicked', async () => {
    await renderGallery([image(1)]);

    await userEvent.click(await screen.findByRole('button', { name: /view image 1 full size/i }));

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });
});

describe('PatientImages — renaming', () => {
  it('saves a new name for the image', async () => {
    await renderGallery([image(3, { file_name: 'IMG_4821.JPG' })]);

    await userEvent.click(await screen.findByRole('button', { name: /rename image/i }));
    const field = await screen.findByLabelText(/^name$/i);
    // Opened without the camera's extension: that is not part of a name
    // anyone chose, and the right one is added back on download.
    expect(field).toHaveValue('IMG_4821');

    await userEvent.clear(field);
    await userEvent.type(field, 'Upper left molar');
    await userEvent.click(screen.getByRole('button', { name: /^save$/i }));

    await waitFor(() =>
      expect(db.updatePatientImage).toHaveBeenCalledWith(3, { file_name: 'Upper left molar' })
    );
  });

  it('will not save an empty name', async () => {
    await renderGallery([image(3, { file_name: 'IMG_4821.JPG' })]);

    await userEvent.click(await screen.findByRole('button', { name: /rename image/i }));
    await userEvent.clear(await screen.findByLabelText(/^name$/i));

    expect(screen.getByRole('button', { name: /^save$/i })).toBeDisabled();
    expect(db.updatePatientImage).not.toHaveBeenCalled();
  });
});

describe('PatientImages — downloading', () => {
  it('saves just the one image from its own button', async () => {
    await renderGallery([image(3, { file_name: 'Upper left molar' })]);

    await userEvent.click(await screen.findByRole('button', { name: /download image/i }));

    await waitFor(() => expect(storage.downloadPatientImages).toHaveBeenCalled());
    const [chosen, patient] = storage.downloadPatientImages.mock.calls[0];
    expect(chosen.map((img) => img.id)).toEqual([3]);
    expect(patient).toBe('Sara Ahmed');
  });

  it('saves everything that is ticked, in one go', async () => {
    storage.downloadPatientImages.mockResolvedValue({ saved: true, count: 2, missing: 0 });
    await renderGallery([image(1), image(2), image(3)]);

    await userEvent.click(await screen.findByLabelText('Select Image 1'));
    await userEvent.click(screen.getByLabelText('Select Image 3'));

    const bar = screen.getByText('2 images selected').closest('div');
    await userEvent.click(within(bar).getByRole('button', { name: /download/i }));

    await waitFor(() => expect(storage.downloadPatientImages).toHaveBeenCalled());
    expect(storage.downloadPatientImages.mock.calls[0][0].map((img) => img.id)).toEqual([1, 3]);
    expect(await screen.findByText(/Saved 2 images/)).toBeInTheDocument();
  });

  it('ticks everything on screen at once, and lets go again', async () => {
    await renderGallery([image(1), image(2)]);

    const selectAll = await screen.findByRole('button', { name: /select all shown/i });
    await userEvent.click(selectAll);
    expect(await screen.findByText('2 images selected')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /clear selection/i }));
    await waitFor(() => expect(screen.queryByText(/images selected/)).not.toBeInTheDocument());
  });

  it('says nothing happened when the save dialog is dismissed', async () => {
    storage.downloadPatientImages.mockResolvedValue({ saved: false, count: 0, missing: 0 });
    await renderGallery([image(3)]);

    await userEvent.click(await screen.findByRole('button', { name: /download image/i }));

    await waitFor(() => expect(storage.downloadPatientImages).toHaveBeenCalled());
    expect(screen.queryByText(/^Saved/)).not.toBeInTheDocument();
  });

  it('reports a failure rather than looking like it worked', async () => {
    storage.downloadPatientImages.mockRejectedValue(
      new Error('That image could not be found on disk.')
    );
    await renderGallery([image(3)]);

    await userEvent.click(await screen.findByRole('button', { name: /download image/i }));

    expect(await screen.findByText(/could not be found on disk/)).toBeInTheDocument();
  });
});
