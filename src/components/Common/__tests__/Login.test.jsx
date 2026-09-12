import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import Login from '../Login';

// Mock contexts
const mockLogin = jest.fn();
jest.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ login: mockLogin }),
}));

jest.mock('../../../contexts/ClinicInfoContext', () => ({
  useClinicInfoContext: () => ({ clinicInfo: { clinicName: 'Test Clinic' } }),
}));

// Mock navigate
const mockNavigate = jest.fn();
jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useNavigate: () => mockNavigate,
}));

function renderLogin() {
  return render(
    <MemoryRouter>
      <Login />
    </MemoryRouter>
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  mockLogin.mockResolvedValue({ success: false, error: 'Invalid username or password' });
});

describe('Login — rendering', () => {
  it('renders username and password fields', () => {
    renderLogin();
    expect(screen.getByLabelText(/username/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^password$/i)).toBeInTheDocument();
  });

  it('renders the Sign In button', () => {
    renderLogin();
    expect(screen.getByRole('button', { name: /sign in/i })).toBeInTheDocument();
  });

  it('shows clinic name in header', () => {
    renderLogin();
    expect(screen.getByText('Test Clinic')).toBeInTheDocument();
  });

  it('does not expose default credentials in the UI', () => {
    renderLogin();
    expect(screen.queryByText(/admin123/i)).not.toBeInTheDocument();
  });
});

describe('Login — form submission', () => {
  it('calls login with username and password on submit', async () => {
    mockLogin.mockResolvedValue({ success: true });
    renderLogin();

    await userEvent.type(screen.getByLabelText(/username/i), 'admin');
    await userEvent.type(screen.getByLabelText(/^password$/i), 'admin123');
    fireEvent.submit(screen.getByRole('button', { name: /sign in/i }).closest('form'));

    await waitFor(() => {
      // The third argument is "stay signed in", off unless ticked.
      expect(mockLogin).toHaveBeenCalledWith('admin', 'admin123', false);
    });
  });

  it('passes "stay signed in" when the box is ticked', async () => {
    mockLogin.mockResolvedValue({ success: true });
    renderLogin();

    await userEvent.type(screen.getByLabelText(/username/i), 'admin');
    await userEvent.type(screen.getByLabelText(/^password$/i), 'admin123');
    await userEvent.click(screen.getByRole('checkbox'));
    fireEvent.submit(screen.getByRole('button', { name: /sign in/i }).closest('form'));

    await waitFor(() => {
      expect(mockLogin).toHaveBeenCalledWith('admin', 'admin123', true);
    });
  });

  it('does not stay signed in by default', () => {
    renderLogin();
    expect(screen.getByRole('checkbox')).not.toBeChecked();
  });

  it('navigates to / on successful login', async () => {
    mockLogin.mockResolvedValue({ success: true });
    renderLogin();

    await userEvent.type(screen.getByLabelText(/username/i), 'admin');
    await userEvent.type(screen.getByLabelText(/^password$/i), 'admin123');
    fireEvent.submit(screen.getByRole('button', { name: /sign in/i }).closest('form'));

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('/', { replace: true });
    });
  });

  it('shows error message on failed login', async () => {
    renderLogin();

    await userEvent.type(screen.getByLabelText(/username/i), 'admin');
    await userEvent.type(screen.getByLabelText(/^password$/i), 'wrongpass');
    fireEvent.submit(screen.getByRole('button', { name: /sign in/i }).closest('form'));

    await waitFor(() => {
      expect(screen.getByText(/invalid username or password/i)).toBeInTheDocument();
    });
  });

  it('shows validation error when fields are empty', async () => {
    renderLogin();
    fireEvent.submit(screen.getByRole('button', { name: /sign in/i }).closest('form'));

    await waitFor(() => {
      expect(screen.getByText(/please enter your username and password/i)).toBeInTheDocument();
    });
    expect(mockLogin).not.toHaveBeenCalled();
  });
});

describe('Login — loading state', () => {
  it('disables fields and button while loading', async () => {
    // Make login hang briefly
    mockLogin.mockImplementation(() => new Promise(() => {}));
    renderLogin();

    await userEvent.type(screen.getByLabelText(/username/i), 'admin');
    await userEvent.type(screen.getByLabelText(/^password$/i), 'admin123');
    fireEvent.submit(screen.getByRole('button', { name: /sign in/i }).closest('form'));

    await waitFor(() => {
      expect(screen.getByLabelText(/username/i)).toBeDisabled();
      expect(screen.getByLabelText(/^password$/i)).toBeDisabled();
    });
  });
});
