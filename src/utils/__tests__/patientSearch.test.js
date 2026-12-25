import { matchesPatient } from '../patientSearch';
import { matchesSearch } from '../../../public/search-text';

const ahmed = {
  first_name: 'أحمد',
  last_name: 'فاطمة',
  phone: '0100 123-4567',
  patient_code: 'PT-0001',
};

describe('patient search', () => {
  it.each([
    ['without the hamza', 'احمد'],
    ['with ه for ة', 'فاطمه'],
    ['the full name', 'احمد فاطمه'],
    ['the names reversed', 'فاطمة أحمد'],
    ['part of a name', 'حمد'],
    ['a phone number without punctuation', '01001234567'],
    ['a phone number in Arabic digits', '٠١٠٠'],
    ['a code without the dash', 'pt0001'],
  ])('finds someone by %s', (_, query) => {
    expect(matchesPatient(ahmed, query)).toBe(true);
  });

  it('needs every word to match', () => {
    expect(matchesPatient(ahmed, 'احمد سامي')).toBe(false);
  });

  it('ignores accents and case', () => {
    expect(matchesSearch('jose', ['José'])).toBe(true);
  });

  it('matches everything when nothing useful is typed, and copes with blanks', () => {
    expect(matchesPatient(ahmed, '   ')).toBe(true);
    expect(matchesPatient({}, 'a')).toBe(false);
    expect(matchesSearch('-', ['abc'])).toBe(false);
  });
});
