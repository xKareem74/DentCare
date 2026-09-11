import {
  documentName,
  documentDate,
  pdfFileName,
  safeFileName,
  patientFullName,
  imageName,
  uniqueName,
  imageExtension,
  imageFileName,
  withoutImageExtension,
} from '../documentName';

describe('safeFileName', () => {
  it('keeps ordinary names untouched', () => {
    expect(safeFileName('Sara Ahmed')).toBe('Sara Ahmed');
    expect(safeFileName("O'Brien-Smith")).toBe("O'Brien-Smith");
  });

  it('keeps Arabic names, which are half the clinic list', () => {
    expect(safeFileName('سارة أحمد')).toBe('سارة أحمد');
  });

  it('drops the characters a filesystem will not take', () => {
    expect(safeFileName('A/B\\C:D*E?F"G<H>I|J')).toBe('ABCDEFGHIJ');
  });

  it('collapses runs of whitespace rather than leaving gaps', () => {
    expect(safeFileName('Sara    Ahmed')).toBe('Sara Ahmed');
    expect(safeFileName('Sara\tAhmed')).toBe('Sara Ahmed');
  });

  it('trims the leading dots and trailing dots Windows silently eats', () => {
    expect(safeFileName('  .hidden  ')).toBe('hidden');
    expect(safeFileName('Report...')).toBe('Report');
  });

  it('caps a runaway name so the path stays openable', () => {
    expect(safeFileName('x'.repeat(400))).toHaveLength(120);
  });

  it('treats nothing as an empty string', () => {
    expect(safeFileName(null)).toBe('');
    expect(safeFileName(undefined)).toBe('');
  });
});

describe('documentDate', () => {
  it('formats as YYYY-MM-DD', () => {
    expect(documentDate(new Date(2026, 8, 10))).toBe('2026-09-10');
  });

  it('pads single-digit months and days', () => {
    expect(documentDate(new Date(2026, 0, 5))).toBe('2026-01-05');
  });

  /**
   * The old invoice name used toISOString(), which is UTC. For a clinic east
   * of Greenwich that renames anything saved in the early evening to the next
   * day - a document dated tomorrow, filed under tomorrow.
   */
  it("uses the clinic's own day, not the UTC day", () => {
    const lateEvening = new Date(2026, 8, 10, 23, 30);
    expect(documentDate(lateEvening)).toBe('2026-09-10');
  });

  it('falls back to today rather than printing "Invalid Date"', () => {
    expect(documentDate('not a date')).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe('documentName', () => {
  const day = new Date(2026, 8, 10);

  it('reads as what it is, who it is for, and when', () => {
    expect(documentName('Lab Request', 'Sara Ahmed', day)).toBe(
      'Lab Request - Sara Ahmed - 2026-09-10'
    );
  });

  it('leaves the patient out entirely when there is not one', () => {
    // Not "Lab Request - Patient - ..." and not a double separator.
    expect(documentName('Lab Request', '', day)).toBe('Lab Request - 2026-09-10');
    expect(documentName('Lab Request', null, day)).toBe('Lab Request - 2026-09-10');
  });

  it('defaults to today when no date is given', () => {
    expect(documentName('Invoice', 'Sara Ahmed')).toMatch(
      /^Invoice - Sara Ahmed - \d{4}-\d{2}-\d{2}$/
    );
  });

  it('sanitises a patient name that would break the path', () => {
    expect(documentName('Invoice', 'Sara / Ahmed', day)).toBe('Invoice - Sara Ahmed - 2026-09-10');
  });
});

describe('pdfFileName', () => {
  it('is the same name with a .pdf on it', () => {
    expect(pdfFileName('Invoice', 'Sara Ahmed', new Date(2026, 8, 10))).toBe(
      'Invoice - Sara Ahmed - 2026-09-10.pdf'
    );
  });

  it('never produces a name that is only an extension', () => {
    expect(pdfFileName('', '', new Date(2026, 8, 10))).toBe('2026-09-10.pdf');
  });
});

describe('patientFullName', () => {
  it('joins the two halves', () => {
    expect(patientFullName({ first_name: 'Sara', last_name: 'Ahmed' })).toBe('Sara Ahmed');
  });

  it('does not leave a stray space when half is missing', () => {
    expect(patientFullName({ first_name: 'Sara' })).toBe('Sara');
    expect(patientFullName({ last_name: 'Ahmed' })).toBe('Ahmed');
    expect(patientFullName({})).toBe('');
    expect(patientFullName(null)).toBe('');
  });
});

describe('imageName', () => {
  const day = new Date(2026, 8, 10);

  it('names an upload after what it is, who it belongs to and when', () => {
    // Cameras and X-ray sensors name their output after themselves - IMG_4821,
    // DSC00013 - which says nothing about the picture or the patient.
    expect(imageName('xrays', 'Sara Ahmed', day)).toBe('X-ray - Sara Ahmed - 2026-09-10');
    expect(imageName('photos', 'Sara Ahmed', day)).toBe('Photo - Sara Ahmed - 2026-09-10');
    expect(imageName('scans', 'Sara Ahmed', day)).toBe('Scan - Sara Ahmed - 2026-09-10');
  });

  it('falls back to a plain label for an unknown category', () => {
    expect(imageName('other', 'Sara Ahmed', day)).toBe('Image - Sara Ahmed - 2026-09-10');
    expect(imageName('nonsense', 'Sara Ahmed', day)).toBe('Image - Sara Ahmed - 2026-09-10');
  });

  it('leaves the patient out rather than inventing a placeholder', () => {
    expect(imageName('xrays', '', day)).toBe('X-ray - 2026-09-10');
  });
});

describe('uniqueName', () => {
  it('leaves a free name alone', () => {
    expect(uniqueName('X-ray - Sara - 2026-09-10', [])).toBe('X-ray - Sara - 2026-09-10');
  });

  it('numbers the ones that collide, so a batch does not become one name', () => {
    const taken = new Set(['X-ray - Sara']);
    expect(uniqueName('X-ray - Sara', taken)).toBe('X-ray - Sara (2)');
    taken.add('X-ray - Sara (2)');
    expect(uniqueName('X-ray - Sara', taken)).toBe('X-ray - Sara (3)');
  });

  it('steps over a number already in use rather than reusing it', () => {
    const taken = ['Scan', 'Scan (2)', 'Scan (3)'];
    expect(uniqueName('Scan', taken)).toBe('Scan (4)');
  });
});

describe('imageExtension', () => {
  it('reads the type off the image data, not off the name', () => {
    expect(imageExtension('data:image/png;base64,AAAA')).toBe('.png');
    expect(imageExtension('data:image/jpeg;base64,AAAA')).toBe('.jpg');
    expect(imageExtension('data:image/webp;base64,AAAA')).toBe('.webp');
  });

  it('falls back to .jpg for anything it does not recognise', () => {
    expect(imageExtension('data:application/octet-stream;base64,AAAA')).toBe('.jpg');
    expect(imageExtension('')).toBe('.jpg');
    expect(imageExtension(null)).toBe('.jpg');
  });
});

describe('withoutImageExtension', () => {
  it('takes the camera extension off, whatever case it is in', () => {
    expect(withoutImageExtension('IMG_4821.JPG')).toBe('IMG_4821');
    expect(withoutImageExtension('scan.jpeg')).toBe('scan');
    expect(withoutImageExtension('x.PNG')).toBe('x');
  });

  it('leaves a name that is not an image file alone', () => {
    expect(withoutImageExtension('X-ray - Sara - 2026-09-10')).toBe('X-ray - Sara - 2026-09-10');
    // A version number is not an extension.
    expect(withoutImageExtension('Scan v1.2')).toBe('Scan v1.2');
  });
});

describe('imageFileName', () => {
  it('puts the right extension on a name someone chose', () => {
    expect(imageFileName('Upper left molar', 'data:image/png;base64,AAAA')).toBe(
      'Upper left molar.png'
    );
  });

  it('does not double up when the stored name still has the camera one', () => {
    expect(imageFileName('IMG_4821.JPG', 'data:image/jpeg;base64,AAAA')).toBe('IMG_4821.jpg');
  });

  it('strips what a filesystem will not take', () => {
    expect(imageFileName('Upper left / molar?', 'data:image/png;base64,AAAA')).toBe(
      'Upper left molar.png'
    );
  });

  it('never produces a file that is only an extension', () => {
    expect(imageFileName('', 'data:image/png;base64,AAAA')).toBe('Image.png');
  });
});
