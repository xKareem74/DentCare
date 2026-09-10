import { generateInstructionHTML } from '../InstructionPrint';
import { INSTRUCTION_TEMPLATES } from '../../../data/instructionTemplates';

const patient = { first_name: 'Sara', last_name: 'Ahmed', patient_code: 'P-0042' };
const clinic = { clinicName: 'DentCare', phone: '+20 100 000 0000', email: 'c@d.eg' };
const LANGUAGES = ['en', 'ar', 'both'];

// The Arabic block, used to find which bits of markup carry Arabic.
const ARABIC = /[\u0600-\u06FF]/;

/** Every inline style="..." on an element whose text contains Arabic. */
const arabicStyledSpans = (html) => {
  const found = [];
  const re = /<(\w+)([^>]*style="([^"]*)"[^>]*)>([^<]*)</g;
  let m;
  while ((m = re.exec(html)) !== null) {
    if (ARABIC.test(m[4])) found.push({ style: m[3], text: m[4].trim() });
  }
  return found;
};

describe('instruction sheets - Arabic', () => {
  /**
   * Letter-spacing is what shattered the headings. The fallback PDF renderer
   * redraws letter-spaced text one character at a time, and Arabic letters
   * join, so "تجنب" came out as loose letters piled on each other. Nothing
   * holding Arabic may ask for tracking.
   */
  it.each(LANGUAGES)('never letter-spaces Arabic text (%s)', (language) => {
    for (const template of INSTRUCTION_TEMPLATES) {
      const html = generateInstructionHTML(patient, template, language, clinic);
      for (const el of arabicStyledSpans(html)) {
        expect({
          template: template.id,
          text: el.text,
          style: el.style,
        }).toMatchObject({ style: expect.not.stringMatching(/letter-spacing:\s*(?!normal)/) });
      }
    }
  });

  it('drops the tracking on an Arabic clinic name', () => {
    const html = generateInstructionHTML(patient, INSTRUCTION_TEMPLATES[0], 'en', {
      clinicName: 'عيادة الأسنان',
    });
    expect(html).toContain('letter-spacing:normal;');
    expect(html).not.toMatch(/letter-spacing:-0\.02em;">عيادة/);
  });

  it('keeps the tracking on a Latin clinic name', () => {
    const html = generateInstructionHTML(patient, INSTRUCTION_TEMPLATES[0], 'en', clinic);
    expect(html).toContain('letter-spacing:-0.02em;');
  });
});

describe('instruction sheets - pagination', () => {
  it.each(LANGUAGES)('asks that a section is never split across pages (%s)', (language) => {
    const html = generateInstructionHTML(patient, INSTRUCTION_TEMPLATES[0], language, clinic);
    expect(html).toContain('break-inside: avoid');
    // Every section carries the class the rule targets.
    const sections = html.match(/class="instr-section"/g) || [];
    expect(sections.length).toBe(INSTRUCTION_TEMPLATES[0].sections.length);
  });

  it('sets an A4 page box so the PDF paginates against real paper', () => {
    const html = generateInstructionHTML(patient, INSTRUCTION_TEMPLATES[0], 'en', clinic);
    expect(html).toMatch(/@page\s*\{[^}]*size:\s*A4/);
  });
});

describe('instruction sheets - every template renders', () => {
  it.each(LANGUAGES)('produces a complete document for each template (%s)', (language) => {
    for (const template of INSTRUCTION_TEMPLATES) {
      const html = generateInstructionHTML(patient, template, language, clinic);
      expect(html.startsWith('<!DOCTYPE html>')).toBe(true);
      expect(html.trimEnd().endsWith('</html>')).toBe(true);
      expect(html).toContain('Sara Ahmed');
    }
  });
});

describe('instruction sheets - Latin values inside an Arabic page', () => {
  /**
   * A date, phone number or address is Latin text in an Arabic paragraph. Left
   * alone the bidi algorithm reorders it against the surrounding run, and the
   * sheet printed "September 2026 10" and a backwards phone number.
   */
  const html = () =>
    generateInstructionHTML(
      patient,
      INSTRUCTION_TEMPLATES[0],
      'ar',
      {
        clinicName: 'DentCare',
        phone: '+20 100 000 0000',
        email: 'c@d.eg',
        address: '12 Nile St, Cairo',
      },
      { siteNote: 'Tooth 16' }
    );

  it.each([
    ['the phone number', '+20 100 000 0000'],
    ['the address', '12 Nile St, Cairo'],
    ['the treatment site', 'Tooth 16'],
    ['the patient name', 'Sara Ahmed'],
    ['the patient code', '#P-0042'],
  ])('isolates %s', (_label, value) => {
    expect(html()).toContain(`<bdi>${value}</bdi>`);
  });

  it('isolates the date wherever it appears', () => {
    const dates = html().match(/<bdi>\d{2} \w+ \d{4}<\/bdi>/g) || [];
    // Once in the header, once on the patient row.
    expect(dates.length).toBe(2);
  });

  it('leaves nothing wrapped when a field is empty', () => {
    const bare = generateInstructionHTML({}, INSTRUCTION_TEMPLATES[0], 'ar', {});
    expect(bare).not.toContain('<bdi></bdi>');
  });
});
