import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import PrivateRoute from '../PrivateRoute';

// Mock PageLoader
jest.mock('../PageLoader', () => () => <div data-testid="page-loader">Loading...</div>);

// We'll control the auth state via this mock
let mockAuth = { isAuthenticated: false, isLoading: false };
jest.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => mockAuth,
}));

function renderWithRouter(auth, path = '/protected') {
  mockAuth = auth;
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/login" element={<div data-testid="login-page">Login Page</div>} />
        <Route
          path="/protected"
          element={
            <PrivateRoute>
              <div data-testid="protected-content">Protected Content</div>
            </PrivateRoute>
          }
        />
      </Routes>
    </MemoryRouter>
  );
}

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

  it('renders children when authenticated', () => {
    renderWithRouter({ isAuthenticated: true, isLoading: false });
    expect(screen.getByTestId('protected-content')).toBeInTheDocument();
    expect(screen.queryByTestId('login-page')).not.toBeInTheDocument();
  });
});
