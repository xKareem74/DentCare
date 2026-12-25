/**
 * The made-up details that used to ship as defaults.
 *
 * They printed on real invoices, and earlier versions saved them along with
 * whatever the clinic did fill in, so they have to be removed from what is
 * loaded and not only from the code.
 */
const MADE_UP = {
  name: ['DentCare Clinic'],
  address: ['123 Main Street', '123 Dental Street'],
  phone: ['555-0100', '(555) 123-4567'],
  email: ['info@dentcare.com'],
};

/** The clinic's details with anything made up left blank. */
export function realClinicDetails(info) {
  const clean = { ...info };
  Object.entries(MADE_UP).forEach(([field, values]) => {
    if (values.includes(String(clean[field] || '').trim())) clean[field] = '';
  });
  return clean;
}

/** Details in one line for a printed page, without gaps for what is missing. */
export const detailsLine = (...parts) => parts.filter(Boolean).join(' • ');
