import { realClinicDetails } from '../clinicDetails';
import { generateInvoiceHTML } from '../../components/Invoice/InvoiceTemplate';

const MADE_UP = {
  name: 'DentCare Clinic',
  address: '123 Main Street',
  phone: '555-0100',
  email: 'info@dentcare.com',
};

test('details saved by an earlier version are blanked, real ones are kept', () => {
  expect(realClinicDetails({ ...MADE_UP, name: 'Nile Dental', currency: 'EGP' })).toEqual({
    name: 'Nile Dental',
    address: '',
    phone: '',
    email: '',
    currency: 'EGP',
  });
});

test.each([[MADE_UP], [null], [{}]])('an invoice never prints made-up details: %p', (clinic) => {
  const html = generateInvoiceHTML({ id: 1, first_name: 'Mona', last_name: 'A' }, [], null, clinic);
  expect(html).not.toMatch(/DentCare Clinic|123 Main|555-0100|info@dentcare/);
  expect(html).not.toMatch(/Phone:|Email:|undefined|null/);
});
