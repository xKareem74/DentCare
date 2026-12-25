import { matchesSearch } from '../../public/search-text';

/** Does this patient match what someone typed? Name in either order, code, phone or email. */
export const matchesPatient = (p, query) =>
  matchesSearch(query, [
    p.first_name,
    p.last_name,
    `${p.first_name || ''}${p.last_name || ''}`,
    `${p.last_name || ''}${p.first_name || ''}`,
    p.patient_code,
    p.phone,
    p.email,
  ]);
