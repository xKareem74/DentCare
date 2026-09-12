/**
 * The three surfaces that price a bill must agree.
 *
 * They did not. Each invoice renderer carried its own arithmetic: the printed
 * HTML summed the raw `amount` column and treated a charge as paid only when
 * its status string was exactly 'paid'; the PDF read `paid_amount`, which is
 * the patient's money alone. Neither subtracted the discount or the insurer's
 * share.
 *
 * The charge below is the one that exposed it — an ordinary crown, discounted,
 * insured, part paid at the desk. The screen said 62, the printed invoice said
 * 320, and the PDF said 270: three answers to one question, two of them handed
 * to the patient.
 *
 * This test exists so that a fourth implementation of the same arithmetic
 * cannot quietly appear again.
 */

import { generateInvoiceHTML } from '../InvoiceTemplate';
import { generateInvoicePDF } from '../../../utils/pdfUtils';
import { invoiceTotals, outstanding } from '../../../../public/billing-math';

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

const patient = {
  id: 7,
  first_name: 'Sara',
  last_name: 'Ahmed',
  patient_code: 'PT-0007',
};

// £320 crown, £40 goodwill discount, insurer covers 60% of the £280 net,
// £50 taken in cash at the desk.
//   net           = 320 - 40 = 280
//   insurer share = 168
//   patient share = 280 - 168 = 112
//   paid          = 50
//   still owed    = 62
const CHARGE = {
  id: 91,
  description: 'Crown — upper left 6',
  amount: 320,
  discount: 40,
  insurance_portion: 168,
  patient_portion: 112,
  paid_amount: 50,
  claim_paid_amount: 0,
  status: 'partial',
  service_date: '2026-09-04',
  created_at: '2026-09-04T09:30:00Z',
};

const clinicInfo = { name: 'Test Dental', clinicName: 'Test Dental' };

/** Every string the PDF put on the page, in order. */
const pdfText = () =>
  mockDoc.text.mock.calls.flatMap(([value]) => (Array.isArray(value) ? value : [value]));

/**
 * The figure on the Amount Due row of a printed invoice.
 *
 * Asserted on specifically rather than by searching the whole document: the
 * charge before discount and insurance also appears, correctly, further up.
 */
const amountDue = (html) => {
  const match = /Amount Due<\/span>\s*<span>([^<]+)<\/span>/.exec(html);
  return match ? match[1].trim() : null;
};

/** The figure on the PDF's Balance Due row. */
const pdfBalanceDue = () => {
  const text = pdfText();
  const at = text.indexOf('Balance Due');
  return at === -1 ? null : text[at + 1];
};

beforeEach(() => {
  jest.clearAllMocks();
});

describe('the worked example', () => {
  it('the shared rules put the patient 62 short', () => {
    expect(outstanding(CHARGE)).toBe(62);
  });

  it('breaks the charge down so the subtraction adds up', () => {
    const t = invoiceTotals([CHARGE]);
    expect(t).toMatchObject({
      charges: 320,
      discount: 40,
      net: 280,
      insurance: 168,
      patientShare: 112,
      paidByPatient: 50,
      due: 62,
      insurerDue: 168,
    });
    // The whole point of showing the breakdown: it has to reconcile.
    expect(t.charges - t.discount - t.insurance - t.paidByPatient).toBe(t.due);
  });
});

describe('the printed invoice', () => {
  it('states the amount the screen states', () => {
    const html = generateInvoiceHTML(patient, [CHARGE], 'INV-2026-0001', clinicInfo);
    // The figure in the Amount Due row specifically — £320 still appears above
    // it as the charge before the discount and the insurer came off, which is
    // the whole point of showing the subtraction. The old renderer printed
    // £320 *here*, as the amount owed.
    expect(amountDue(html)).toBe('£62.00');
  });

  it('shows where the rest of the money went', () => {
    const html = generateInvoiceHTML(patient, [CHARGE], 'INV-2026-0001', clinicInfo);
    expect(html).toContain('Discount');
    expect(html).toContain('£40.00');
    expect(html).toContain('Insurance covers');
    expect(html).toContain('£168.00');
    expect(html).toContain('Paid');
    expect(html).toContain('£50.00');
  });

  it('does not bill the patient for the insurer’s share', () => {
    const html = generateInvoiceHTML(patient, [CHARGE], 'INV-2026-0001', clinicInfo);
    expect(html).toContain('claimed from your insurer');
  });

  it('carries the number it was given, and invents none when given none', () => {
    expect(generateInvoiceHTML(patient, [CHARGE], 'INV-2026-0001', clinicInfo)).toContain(
      'INV-2026-0001'
    );
    // A made-up number looked like a reference that could be looked up.
    expect(generateInvoiceHTML(patient, [CHARGE], null, clinicInfo)).not.toMatch(/INV-\d/);
  });

  it('escapes free text typed by staff', () => {
    const nasty = { ...CHARGE, description: 'Crown <script>alert(1)</script>' };
    const html = generateInvoiceHTML(patient, [nasty], null, clinicInfo);
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });
});

describe('the downloaded invoice', () => {
  it('states the same amount as the printed one', () => {
    generateInvoicePDF(patient, [CHARGE], clinicInfo, 'INV-2026-0001');
    // The old renderer printed £270 here.
    expect(pdfBalanceDue()).toBe('£62.00');
    expect(pdfBalanceDue()).toBe(
      amountDue(generateInvoiceHTML(patient, [CHARGE], null, clinicInfo))
    );
  });

  it('shows the same breakdown', () => {
    generateInvoicePDF(patient, [CHARGE], clinicInfo, 'INV-2026-0001');
    const text = pdfText();
    expect(text).toContain('Discount');
    expect(text).toContain('Insurance covers');
    expect(text).toContain('Your share');
    expect(text).toContain('- £168.00');
    expect(text).toContain('- £50.00');
  });

  it('prints the invoice number it was given', () => {
    generateInvoicePDF(patient, [CHARGE], clinicInfo, 'INV-2026-0001');
    expect(pdfText()).toContain('INV-2026-0001');
  });

  it('dates the line by the day the work was done, not the day it was typed', () => {
    generateInvoicePDF(patient, [CHARGE], clinicInfo);
    expect(pdfText()).toContain('2026-09-04');
  });
});

describe('a plain charge with no discount and no insurer', () => {
  const SIMPLE = {
    id: 92,
    description: 'Examination',
    amount: 60,
    discount: 0,
    insurance_portion: 0,
    paid_amount: 0,
    status: 'unpaid',
    service_date: '2026-09-10',
  };

  it('is not shown rows that do not apply to it', () => {
    const html = generateInvoiceHTML(patient, [SIMPLE], null, clinicInfo);
    expect(html).toContain('£60.00');
    expect(html).not.toContain('Discount');
    expect(html).not.toContain('Insurance covers');
    expect(html).not.toContain('claimed from your insurer');
  });

  it('reads the same in both formats', () => {
    const html = generateInvoiceHTML(patient, [SIMPLE], null, clinicInfo);
    generateInvoicePDF(patient, [SIMPLE], clinicInfo);
    expect(html).toContain('£60.00');
    expect(pdfText()).toContain('£60.00');
    expect(invoiceTotals([SIMPLE]).due).toBe(60);
  });
});

describe('a settled charge', () => {
  const SETTLED = {
    id: 93,
    description: 'Cleaning',
    amount: 100,
    discount: 0,
    insurance_portion: 0,
    paid_amount: 100,
    status: 'paid',
    service_date: '2026-09-01',
  };

  it('asks for nothing further', () => {
    const html = generateInvoiceHTML(patient, [SETTLED], null, clinicInfo);
    expect(invoiceTotals([SETTLED]).due).toBe(0);
    expect(html).toContain('£0.00');
    expect(html).toContain('settled in full');
  });
});
