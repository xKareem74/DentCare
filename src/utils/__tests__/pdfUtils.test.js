import { generateInvoicePDF, downloadInvoicePDF } from '../pdfUtils';

// Mock jsPDF
const mockDoc = {
  setFillColor: jest.fn().mockReturnThis(),
  setTextColor: jest.fn().mockReturnThis(),
  setFontSize: jest.fn().mockReturnThis(),
  setFont: jest.fn().mockReturnThis(),
  setDrawColor: jest.fn().mockReturnThis(),
  setLineWidth: jest.fn().mockReturnThis(),
  rect: jest.fn().mockReturnThis(),
  roundedRect: jest.fn().mockReturnThis(),
  line: jest.fn().mockReturnThis(),
  text: jest.fn().mockReturnThis(),
  addPage: jest.fn().mockReturnThis(),
  splitTextToSize: jest.fn((text) => [text]),
  save: jest.fn(),
  output: jest.fn(() => new Blob([], { type: 'application/pdf' })),
};

jest.mock('jspdf', () => jest.fn().mockImplementation(() => mockDoc));

beforeEach(() => {
  // The desktop bridge, as the renderer sees it.
  window.electronAPI = {
    saveFile: jest.fn().mockResolvedValue({ saved: true, path: 'C:/x.pdf' }),
  };
});

const mockPatient = {
  id: 1,
  first_name: 'Alice',
  last_name: 'Smith',
  patient_code: 'PT-001',
  phone: '555-0001',
  email: 'alice@test.com',
};

const mockItems = [
  {
    id: 1,
    description: 'Cleaning',
    amount: '150.00',
    paid_amount: '150.00',
    status: 'paid',
    created_at: '2024-01-15T10:00:00Z',
  },
  {
    id: 2,
    description: 'X-Ray',
    amount: '75.00',
    paid_amount: '0',
    status: 'unpaid',
    created_at: '2024-01-15T10:00:00Z',
  },
  {
    id: 3,
    description: 'Filling',
    amount: '200.00',
    paid_amount: '100.00',
    status: 'partial',
    created_at: '2024-01-16T10:00:00Z',
  },
];

const mockClinicInfo = {
  clinicName: 'Test Dental',
  address: '123 Main St',
  phone: '555-1234',
  email: 'info@testdental.com',
};

beforeEach(() => {
  jest.clearAllMocks();
});

describe('generateInvoicePDF', () => {
  it('returns a jsPDF document instance', () => {
    const doc = generateInvoicePDF(mockPatient, mockItems, mockClinicInfo);
    expect(doc).toBeDefined();
    expect(doc).toBe(mockDoc);
  });

  it('writes clinic name to the document', () => {
    generateInvoicePDF(mockPatient, mockItems, mockClinicInfo);
    const textCalls = mockDoc.text.mock.calls.map((args) => args[0]);
    expect(textCalls).toContain('Test Dental');
  });

  it('writes patient name to the document', () => {
    generateInvoicePDF(mockPatient, mockItems, mockClinicInfo);
    const textCalls = mockDoc.text.mock.calls.map((args) => args[0]);
    expect(textCalls).toContain('Alice Smith');
  });

  it('writes INVOICE header', () => {
    generateInvoicePDF(mockPatient, mockItems, mockClinicInfo);
    const textCalls = mockDoc.text.mock.calls.map((args) => args[0]);
    expect(textCalls).toContain('INVOICE');
  });

  it('renders all billing items', () => {
    generateInvoicePDF(mockPatient, mockItems, mockClinicInfo);
    // splitTextToSize is called once per item description
    expect(mockDoc.splitTextToSize).toHaveBeenCalledTimes(mockItems.length);
  });

  it('uses clinic name fallback when clinicInfo is empty', () => {
    generateInvoicePDF(mockPatient, mockItems, {});
    const textCalls = mockDoc.text.mock.calls.map((args) => args[0]);
    expect(textCalls).toContain('DentCare');
  });

  it('handles empty billing items array', () => {
    expect(() => generateInvoicePDF(mockPatient, [], mockClinicInfo)).not.toThrow();
  });
});

describe('downloadInvoicePDF', () => {
  // doc.save() is jsPDF's own anchor-and-blob download, and the desktop app
  // installs no download handler, so the file was built and then dropped. The
  // bytes go to the shared saver instead, which uses a save dialog in the app
  // and the anchor only in a real browser.
  beforeEach(() => {
    mockDoc.output.mockClear();
    mockDoc.save.mockClear();
  });

  it('produces the file as bytes rather than asking jsPDF to download it', async () => {
    await downloadInvoicePDF(mockPatient, mockItems, mockClinicInfo);
    expect(mockDoc.output).toHaveBeenCalledWith('blob');
    expect(mockDoc.save).not.toHaveBeenCalled();
  });

  /**
   * The name, not the patient code. This used to be `invoice_PT-001_...`, and
   * where a patient had no code it fell back to the database row number - so
   * invoices arrived as a word and two numbers that nobody could match to a
   * person without opening them.
   */
  it('names the file after the patient, by name', async () => {
    await downloadInvoicePDF(mockPatient, mockItems, mockClinicInfo);
    const filename = window.electronAPI.saveFile.mock.calls[0][0].filename;
    expect(filename).toContain('Alice Smith');
    expect(filename).toMatch(/\.pdf$/);
  });

  it('says what the document is, so a folder of them sorts by kind', async () => {
    await downloadInvoicePDF(mockPatient, mockItems, mockClinicInfo);
    expect(window.electronAPI.saveFile.mock.calls[0][0].filename).toMatch(/^Invoice - /);
  });

  it('does not fall back to the database row number', async () => {
    await downloadInvoicePDF({ id: 4712, first_name: 'Alice' }, mockItems, mockClinicInfo);
    expect(window.electronAPI.saveFile.mock.calls[0][0].filename).not.toContain('4712');
  });

  it("names it with today's date", async () => {
    await downloadInvoicePDF(mockPatient, mockItems, mockClinicInfo);
    const filename = window.electronAPI.saveFile.mock.calls[0][0].filename;
    expect(filename).toMatch(/\d{4}-\d{2}-\d{2}\.pdf$/);
  });

  it('sends the bytes to the desktop save dialog when there is one', async () => {
    await downloadInvoicePDF(mockPatient, mockItems, mockClinicInfo);
    expect(window.electronAPI.saveFile).toHaveBeenCalledTimes(1);
    expect(typeof window.electronAPI.saveFile.mock.calls[0][0].data).toBe('string');
  });
});
