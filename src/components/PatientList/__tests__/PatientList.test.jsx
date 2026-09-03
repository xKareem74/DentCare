import React from 'react';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import PatientList from '../PatientList';

// Mock database service
jest.mock('../../../services/database', () => ({
  getPatientsAsync: jest.fn().mockResolvedValue([]),
  getProcedureTemplatesAsync: jest.fn().mockResolvedValue([]),
  addPatientAsync: jest.fn().mockResolvedValue(1),
  deletePatient: jest.fn(),
  addTreatmentPlan: jest.fn(),
  addPrescription: jest.fn(),
  addAppointment: jest.fn(),
}));

// Mock hooks / contexts
jest.mock('../../../hooks/useDataSync', () => ({ useDataSync: jest.fn() }));

jest.mock('../../../contexts/ClinicInfoContext', () => ({
  useClinicInfoContext: () => ({ clinicInfo: { name: 'Test Clinic' } }),
}));

jest.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ hasPermission: () => true }),
}));

// Mock navigate
const mockNavigate = jest.fn();
jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useNavigate: () => mockNavigate,
}));

// Mock motion to avoid animation issues
jest.mock('framer-motion', () => ({
  motion: {
    div: ({ children, ...props }) => <div {...props}>{children}</div>,
    button: ({ children, ...props }) => <button {...props}>{children}</button>,
  },
  AnimatePresence: ({ children }) => <>{children}</>,
}));

const { getPatientsAsync } = require('../../../services/database');

const mockPatients = [
  {
    id: 1,
    first_name: 'Alice',
    last_name: 'Smith',
    patient_code: 'PT-001',
    phone: '555-0001',
    email: 'alice@test.com',
    dob: '1990-01-01',
    last_visit: '2024-01-15',
    balance: 0,
    tags: [],
  },
  {
    id: 2,
    first_name: 'Bob',
    last_name: 'Jones',
    patient_code: 'PT-002',
    phone: '555-0002',
    email: 'bob@test.com',
    dob: '1985-06-20',
    last_visit: '2024-02-10',
    balance: 150,
    tags: [],
  },
  {
    id: 3,
    first_name: 'Carol',
    last_name: 'White',
    patient_code: 'PT-003',
    phone: '555-0003',
    email: 'carol@test.com',
    dob: '1975-11-30',
    last_visit: null,
    balance: 0,
    tags: [],
  },
];

function renderPatientList() {
  return render(
    <MemoryRouter>
      <PatientList />
    </MemoryRouter>
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  mockNavigate.mockClear();
  getPatientsAsync.mockResolvedValue([]);
});

describe('PatientList — loading state', () => {
  it('renders skeleton placeholder while loading', () => {
    getPatientsAsync.mockReturnValue(new Promise(() => {}));
    renderPatientList();
    // While loading, patient cards are not rendered yet
    expect(screen.queryByText('Alice Smith')).not.toBeInTheDocument();
  });
});

describe('PatientList — after load', () => {
  beforeEach(() => {
    getPatientsAsync.mockResolvedValue(mockPatients);
  });

  it('renders patient cards after data loads', async () => {
    renderPatientList();
    // Use getAllByText since "Alice Smith" may appear in Recent Patients + main list
    await waitFor(() => {
      expect(screen.getAllByText('Alice Smith').length).toBeGreaterThan(0);
      expect(screen.getAllByText('Bob Jones').length).toBeGreaterThan(0);
      expect(screen.getAllByText('Carol White').length).toBeGreaterThan(0);
    });
  });

  it('shows patient count chip', async () => {
    renderPatientList();
    await waitFor(() => {
      // The filter bar chip shows "N of N patients"
      expect(screen.getByText(/3 of 3 patients/i)).toBeInTheDocument();
    });
  });

  it('shows Add Patient button', async () => {
    renderPatientList();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /add patient/i })).toBeInTheDocument();
    });
  });
});

describe('PatientList — search filter', () => {
  beforeEach(() => {
    getPatientsAsync.mockResolvedValue(mockPatients);
  });

  it('filters patients by name search', async () => {
    renderPatientList();
    // Wait for load
    await waitFor(() => screen.getAllByText('Alice Smith'));

    const searchInput = screen.getByPlaceholderText(/search by name/i);
    await userEvent.type(searchInput, 'Alice');

    await waitFor(() => {
      // After filtering, only Alice should remain in the main card grid (h6 heading in PatientCard)
      // Bob and Carol should not have card headings
      expect(screen.queryByRole('heading', { name: /Bob Jones/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: /Carol White/i })).not.toBeInTheDocument();
    });
  });

  it('shows count of filtered patients', async () => {
    renderPatientList();
    await waitFor(() => screen.getAllByText('Bob Jones'));

    const searchInput = screen.getByPlaceholderText(/search by name/i);
    await userEvent.type(searchInput, 'Bob');

    await waitFor(() => {
      expect(screen.getByText(/1 of 3 patients/i)).toBeInTheDocument();
    });
  });

  it('shows clear button when filter is active', async () => {
    renderPatientList();
    await waitFor(() => screen.getAllByText('Alice Smith'));

    await userEvent.type(screen.getByPlaceholderText(/search by name/i), 'x');

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /clear/i })).toBeInTheDocument();
    });
  });
});

describe('PatientList — export CSV', () => {
  beforeEach(() => {
    getPatientsAsync.mockResolvedValue(mockPatients);
  });

  it('has Export CSV button', async () => {
    renderPatientList();
    await waitFor(() => screen.getAllByText('Alice Smith'));
    expect(screen.getByRole('button', { name: /export csv/i })).toBeInTheDocument();
  });

  it('triggers CSV download on click', async () => {
    renderPatientList();
    await waitFor(() => screen.getAllByText('Alice Smith'));

    fireEvent.click(screen.getByRole('button', { name: /export csv/i }));

    expect(URL.createObjectURL).toHaveBeenCalled();
  });
});
