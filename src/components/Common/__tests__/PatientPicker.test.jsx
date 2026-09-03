import React from 'react';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import PatientPicker, { matchesQuery, patientLabel } from '../PatientPicker';

const patients = [
  {
    id: 1,
    first_name: 'Amira',
    last_name: 'Hassan',
    patient_code: 'PT-0001',
    phone: '0100 123 4567',
  },
  {
    id: 2,
    first_name: 'David',
    last_name: 'Nguyen',
    patient_code: 'PT-0002',
    phone: '0111 222 3333',
  },
  { id: 3, first_name: 'Leila', last_name: 'Omar', patient_code: 'PT-0014', phone: null },
];

describe('matchesQuery', () => {
  it('matches part of a first or last name', () => {
    expect(matchesQuery(patients[0], 'ami')).toBe(true);
    expect(matchesQuery(patients[0], 'hass')).toBe(true);
  });

  it('matches the two names in either order', () => {
    expect(matchesQuery(patients[0], 'amirahassan')).toBe(true);
    expect(matchesQuery(patients[0], 'hassanamira')).toBe(true);
  });

  // The point of the change: a dropdown you had to scroll, and Autocompletes
  // that only searched the name they happened to display.
  it('matches the patient code', () => {
    expect(matchesQuery(patients[2], 'PT-0014')).toBe(true);
    expect(matchesQuery(patients[2], '0014')).toBe(true);
  });

  it('matches a phone number however it is punctuated', () => {
    expect(matchesQuery(patients[1], '01112223333')).toBe(true);
    expect(matchesQuery(patients[1], '0111 222')).toBe(true);
    expect(matchesQuery(patients[1], '222-3333')).toBe(true);
  });

  it('ignores case', () => {
    expect(matchesQuery(patients[0], 'AMIRA')).toBe(true);
    expect(matchesQuery(patients[0], 'pt-0001')).toBe(true);
  });

  it('does not match something absent', () => {
    expect(matchesQuery(patients[0], 'zzz')).toBe(false);
  });

  it('treats an empty query as matching everything', () => {
    expect(matchesQuery(patients[0], '')).toBe(true);
  });

  it('copes with missing fields', () => {
    expect(() => matchesQuery({ id: 9 }, 'abc')).not.toThrow();
    expect(matchesQuery(patients[2], '0100')).toBe(false); // no phone on file
  });
});

describe('patientLabel', () => {
  it('shows the name with the code', () => {
    expect(patientLabel(patients[0])).toBe('Amira Hassan (PT-0001)');
  });

  it('omits the brackets when there is no code', () => {
    expect(patientLabel({ first_name: 'A', last_name: 'B' })).toBe('A B');
  });

  it('handles nothing', () => {
    expect(patientLabel(null)).toBe('');
  });
});

describe('<PatientPicker />', () => {
  it('shows the selected patient', () => {
    render(<PatientPicker patients={patients} value={2} onChange={() => {}} />);
    expect(screen.getByDisplayValue('David Nguyen (PT-0002)')).toBeInTheDocument();
  });

  it('narrows the list as you type a name', async () => {
    render(<PatientPicker patients={patients} value={null} onChange={() => {}} />);
    const input = screen.getByRole('combobox');
    await userEvent.type(input, 'leil');
    await waitFor(() => expect(screen.getByText('Leila Omar')).toBeInTheDocument());
    expect(screen.queryByText('David Nguyen')).not.toBeInTheDocument();
  });

  it('finds a patient by code', async () => {
    render(<PatientPicker patients={patients} value={null} onChange={() => {}} />);
    await userEvent.type(screen.getByRole('combobox'), '0014');
    await waitFor(() => expect(screen.getByText('Leila Omar')).toBeInTheDocument());
    expect(screen.queryByText('Amira Hassan')).not.toBeInTheDocument();
  });

  it('reports the chosen id', async () => {
    const onChange = jest.fn();
    render(<PatientPicker patients={patients} value={null} onChange={onChange} />);
    await userEvent.type(screen.getByRole('combobox'), 'amira');
    await waitFor(() => expect(screen.getByText('Amira Hassan')).toBeInTheDocument());
    fireEvent.click(screen.getByText('Amira Hassan'));
    expect(onChange).toHaveBeenCalledWith(1, expect.objectContaining({ id: 1 }));
  });
});
