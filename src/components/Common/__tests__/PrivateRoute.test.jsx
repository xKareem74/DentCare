import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import PrivateRoute from '../PrivateRoute';

// Mock PageLoader
jest.mock('../PageLoader', () => {
  const MockPageLoader = () => <div data-testid="page-loader">Loading...</div>;
  return MockPageLoader;
});

// We'll control the auth state via this mock
let mockAuth = { isAuthenticated: false, isLoading: false };
jest.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => mockAuth,
  // PrivateRoute reads this to decide whether a role may open a section.
  ROLE_NAV_ACCESS: {
    admin: ['/', '/patients', '/settings', '/reports'],
    receptionist: ['/', '/patients'],
  },
}));

const guarded = (testId) => (
  <PrivateRoute>
    <div data-testid={testId}>{testId}</div>
  </PrivateRoute>
);

function renderWithRouter(auth, path = '/patients') {
  mockAuth = auth;
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/login" element={<div data-testid="login-page">Login Page</div>} />
        <Route path="/" element={guarded('dashboard')} />
        <Route path="/patients" element={guarded('protected-content')} />
        <Route path="/patients/:id" element={guarded('patient-detail')} />
        <Route path="/settings" element={guarded('settings-page')} />
      </Routes>
    </MemoryRouter>
  );
}

const admin = { isAuthenticated: true, isLoading: false, user: { role: 'admin' } };
const receptionist = { isAuthenticated: true, isLoading: false, user: { role: 'receptionist' } };

describe('PrivateRoute', () => {
  it('shows PageLoader while session is loading', () => {
    renderWithRouter({ isAuthenticated: false, isLoading: true });
    expect(screen.getByTestId('page-loader')).toBeInTheDocument();
    expect(screen.queryByTestId('protected-content')).not.toBeInTheDocument();
  });

  it('redirects to /login when not authenticated', () => {
    renderWithRouter({ isAuthenticated: false, isLoading: false });
    expect(screen.getByTestId('login-page')).toBeInTheDocument();
    expect(screen.queryByTestId('protected-content')).not.toBeInTheDocument();
  });

  it('renders children when authenticated and permitted', () => {
    renderWithRouter(admin);
    expect(screen.getByTestId('protected-content')).toBeInTheDocument();
    expect(screen.queryByTestId('login-page')).not.toBeInTheDocument();
  });
});

describe('PrivateRoute — role authorisation', () => {
  it('lets an admin open a section their role allows', () => {
    renderWithRouter(admin, '/settings');
    expect(screen.getByTestId('settings-page')).toBeInTheDocument();
  });

  it('sends a receptionist typing /settings back to the dashboard', () => {
    renderWithRouter(receptionist, '/settings');
    expect(screen.queryByTestId('settings-page')).not.toBeInTheDocument();
    expect(screen.getByTestId('dashboard')).toBeInTheDocument();
  });

  it('allows a detail route under a permitted section', () => {
    renderWithRouter(receptionist, '/patients/12');
    expect(screen.getByTestId('patient-detail')).toBeInTheDocument();
  });

  it('still allows the dashboard itself', () => {
    renderWithRouter(receptionist, '/');
    expect(screen.getByTestId('dashboard')).toBeInTheDocument();
  });
});
