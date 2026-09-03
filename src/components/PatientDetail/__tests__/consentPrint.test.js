import { buildConsentHtml, escapeHtml, isArabicBody } from '../consentPrint';

const record = {
  title: 'Consent to Tooth Extraction',
  body: 'I consent to the extraction of the tooth identified below.',
  procedure_name: 'Extraction of 26',
  tooth_numbers: '26',
  signed_name: 'Amira Hassan',
  signed_at: '2026-09-04T09:15:00.000Z',
  signature: 'data:image/png;base64,iVBORw0KGgo=',
};
const patient = { first_name: 'Amira', last_name: 'Hassan', patient_code: 'PT-0001' };
const clinic = { name: 'DentCare Clinic', phone: '555-0100' };

describe('escapeHtml', () => {
  it('neutralises markup', () => {
    expect(escapeHtml('<script>alert(1)</script>')).toBe('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('escapes quotes and ampersands', () => {
    expect(escapeHtml('Tom & "Jerry"')).toBe('Tom &amp; &quot;Jerry&quot;');
  });

  it('renders null and undefined as empty', () => {
    expect(escapeHtml(null)).toBe('');
    expect(escapeHtml(undefined)).toBe('');
  });
});

describe('isArabicBody', () => {
  it('detects Arabic text', () => {
    expect(isArabicBody('أوافق على خلع السن')).toBe(true);
  });

  it('does not fire on Latin text', () => {
    expect(isArabicBody('I consent to the extraction')).toBe(false);
    expect(isArabicBody('')).toBe(false);
  });
});

describe('buildConsentHtml', () => {
  it('carries the identifying details', () => {
    const html = buildConsentHtml(record, patient, clinic);
    expect(html).toContain('Consent to Tooth Extraction');
    expect(html).toContain('Amira Hassan');
    expect(html).toContain('PT-0001');
    expect(html).toContain('Extraction of 26');
    expect(html).toContain('DentCare Clinic');
  });

  it('embeds the signature image', () => {
    const html = buildConsentHtml(record, patient, clinic);
    expect(html).toContain('<img src="data:image/png;base64,iVBORw0KGgo="');
    expect(html).toContain('Signed by Amira Hassan');
  });

  it('leaves the signature line blank when nothing was signed', () => {
    const html = buildConsentHtml({ ...record, signature: null }, patient, clinic);
    expect(html).not.toContain('<img src=');
    expect(html).toContain('class="line"');
  });

  it('adds a witness block only when there is a witness', () => {
    expect(buildConsentHtml(record, patient, clinic)).not.toContain('Witness:');
    expect(buildConsentHtml({ ...record, witness_name: 'R. Said' }, patient, clinic)).toContain(
      'Witness: R. Said'
    );
  });

  it('prints right-to-left for an Arabic form', () => {
    const ar = buildConsentHtml(
      { ...record, body: 'أوافق على خلع السن المحدد أدناه.' },
      patient,
      clinic
    );
    expect(ar).toContain('dir="rtl"');
    expect(ar).toContain('Tahoma');
    expect(buildConsentHtml(record, patient, clinic)).toContain('dir="ltr"');
  });

  // The wording is operator-editable, so it reaches this template as untrusted
  // text and must never be able to inject markup into the printed page.
  it('escapes the body rather than interpolating it raw', () => {
    const html = buildConsentHtml(
      { ...record, body: '<script>alert("x")</script>' },
      patient,
      clinic
    );
    expect(html).not.toContain('<script>alert');
    expect(html).toContain('&lt;script&gt;');
  });

  it('escapes a malicious title too', () => {
    const html = buildConsentHtml({ ...record, title: '<img onerror=x>' }, patient, clinic);
    expect(html).not.toContain('<img onerror');
  });

  it('formats the signing date through the supplied formatter', () => {
    const html = buildConsentHtml(record, patient, clinic, () => '4 Sep 2026, 09:15');
    expect(html).toContain('4 Sep 2026, 09:15');
  });

  it('does not throw on an empty call', () => {
    expect(() => buildConsentHtml()).not.toThrow();
    expect(buildConsentHtml()).toContain('DentCare');
  });
});
