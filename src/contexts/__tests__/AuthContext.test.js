import React from 'react';
import { render, act, waitFor } from '@testing-library/react';
import { AuthProvider, useAuth } from '../AuthContext';

// Helper to consume the context and expose it to the test
function AuthConsumer({ onValue }) {
  const auth = useAuth();
  onValue(auth);
  return null;
}

function renderAuth(onValue) {
  return render(
    <AuthProvider>
      <AuthConsumer onValue={onValue} />
    </AuthProvider>
  );
}

const mockUser = { id: 1, username: 'admin', name: 'Admin User', role: 'admin' };
const mockProvider = { id: 2, username: 'doc', name: 'Dr. Smith', role: 'provider' };
const mockReceptionist = { id: 3, username: 'rec', name: 'Jane', role: 'receptionist' };

beforeEach(() => {
  window.sessionStorage.clear();
  jest.clearAllMocks();
  // Default: no session restored
  window.electronAPI.database.getUserById.mockResolvedValue(null);
  window.electronAPI.database.getUsers.mockResolvedValue([]);
  window.electronAPI.database.authenticateUser.mockResolvedValue(null);
});

describe('AuthContext — initial state', () => {
  it('starts unauthenticated after loading', async () => {
    let auth;
    renderAuth((v) => { auth = v; });
    await waitFor(() => expect(auth.isLoading).toBe(false));
    expect(auth.isAuthenticated).toBe(false);
    expect(auth.user).toBeNull();
  });
});

describe('AuthContext — login', () => {
  it('sets isAuthenticated on successful login', async () => {
    window.electronAPI.database.authenticateUser.mockResolvedValue(mockUser);
    let auth;
    renderAuth((v) => { auth = v; });
    await waitFor(() => expect(auth.isLoading).toBe(false));

    let result;
    await act(async () => {
      result = await auth.login('admin', 'admin123');
    });

    expect(result.success).toBe(true);
    expect(auth.isAuthenticated).toBe(true);
    expect(auth.user).toEqual(mockUser);
  });

  it('stores session in sessionStorage on success', async () => {
    window.electronAPI.database.authenticateUser.mockResolvedValue(mockUser);
    let auth;
    renderAuth((v) => { auth = v; });
    await waitFor(() => expect(auth.isLoading).toBe(false));

    await act(async () => { await auth.login('admin', 'admin123'); });

    const stored = JSON.parse(sessionStorage.getItem('dentcare_session'));
    expect(stored).toEqual({ userId: mockUser.id });
  });

  it('returns error on wrong password', async () => {
    window.electronAPI.database.authenticateUser.mockResolvedValue(null);
    let auth;
    renderAuth((v) => { auth = v; });
    await waitFor(() => expect(auth.isLoading).toBe(false));

    let result;
    await act(async () => {
      result = await auth.login('admin', 'wrong');
    });

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/Invalid/i);
    expect(auth.isAuthenticated).toBe(false);
  });
});

describe('AuthContext — session restore', () => {
  it('restores session from sessionStorage on mount', async () => {
    sessionStorage.setItem('dentcare_session', JSON.stringify({ userId: 1 }));
    window.electronAPI.database.getUserById.mockResolvedValue(mockUser);

    let auth;
    renderAuth((v) => { auth = v; });

    await waitFor(() => expect(auth.isLoading).toBe(false));
    expect(auth.isAuthenticated).toBe(true);
    expect(auth.user).toEqual(mockUser);
  });

  it('clears invalid session from sessionStorage', async () => {
    sessionStorage.setItem('dentcare_session', JSON.stringify({ userId: 99 }));
    window.electronAPI.database.getUserById.mockResolvedValue(null);

    let auth;
    renderAuth((v) => { auth = v; });

    await waitFor(() => expect(auth.isLoading).toBe(false));
    expect(auth.isAuthenticated).toBe(false);
    expect(sessionStorage.getItem('dentcare_session')).toBeNull();
  });
});

describe('AuthContext — logout', () => {
  it('clears auth state and localStorage', async () => {
    window.electronAPI.database.authenticateUser.mockResolvedValue(mockUser);
    let auth;
    renderAuth((v) => { auth = v; });
    await waitFor(() => expect(auth.isLoading).toBe(false));
    await act(async () => { await auth.login('admin', 'admin123'); });
    expect(auth.isAuthenticated).toBe(true);

    act(() => { auth.logout(); });

    expect(auth.isAuthenticated).toBe(false);
    expect(auth.user).toBeNull();
    expect(sessionStorage.getItem('dentcare_session')).toBeNull();
  });
});

describe('AuthContext — hasPermission', () => {
  it('admin has all permissions', async () => {
    window.electronAPI.database.authenticateUser.mockResolvedValue(mockUser);
    let auth;
    renderAuth((v) => { auth = v; });
    await waitFor(() => expect(auth.isLoading).toBe(false));
    await act(async () => { await auth.login('admin', 'admin123'); });

    expect(auth.hasPermission('delete_patient')).toBe(true);
    expect(auth.hasPermission('manage_expenses')).toBe(true);
    expect(auth.hasPermission('all')).toBe(true);
  });

  it('provider has limited permissions', async () => {
    window.electronAPI.database.authenticateUser.mockResolvedValue(mockProvider);
    let auth;
    renderAuth((v) => { auth = v; });
    await waitFor(() => expect(auth.isLoading).toBe(false));
    await act(async () => { await auth.login('doc', 'pass'); });

    expect(auth.hasPermission('view_reports')).toBe(true);
    expect(auth.hasPermission('delete_patient')).toBe(false);
    expect(auth.hasPermission('manage_expenses')).toBe(false);
  });

  it('receptionist has minimal permissions', async () => {
    window.electronAPI.database.authenticateUser.mockResolvedValue(mockReceptionist);
    let auth;
    renderAuth((v) => { auth = v; });
    await waitFor(() => expect(auth.isLoading).toBe(false));
    await act(async () => { await auth.login('rec', 'pass'); });

    expect(auth.hasPermission('view_inventory')).toBe(true);
    expect(auth.hasPermission('view_reports')).toBe(false);
    expect(auth.hasPermission('delete_patient')).toBe(false);
  });

  it('returns false when not logged in', async () => {
    let auth;
    renderAuth((v) => { auth = v; });
    await waitFor(() => expect(auth.isLoading).toBe(false));

    expect(auth.hasPermission('view_reports')).toBe(false);
  });
});
