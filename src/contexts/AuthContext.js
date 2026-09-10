import React, { createContext, useContext, useCallback, useState, useEffect } from 'react';
import { ROLE_PERMISSIONS } from '../../public/db-permissions';

const AuthContext = createContext(null);

const hasIPC = () => typeof window !== 'undefined' && !!window.electronAPI?.database;
const clearSessionMain = () => window.electronAPI?.clearSession?.();

// Permissions by role. 'all' means the admin superpower.
// Imported rather than redeclared so the renderer cannot drift from the rules
// the IPC layer and the network server actually enforce.
export { ROLE_PERMISSIONS };

// Nav items visible per role (path-based)
export const ROLE_NAV_ACCESS = {
  admin: [
    '/',
    '/waiting-room',
    '/to-confirm',
    '/patients',
    '/appointments',
    '/billing',
    '/lab-requests',
    '/inventory',
    '/expenses',
    '/reports',
    '/reminders',
    '/instructions',
    '/settings',
  ],
  provider: [
    '/',
    '/waiting-room',
    '/to-confirm',
    '/patients',
    '/appointments',
    '/billing',
    '/lab-requests',
    '/inventory',
    '/reports',
    '/reminders',
    '/instructions',
  ],
  receptionist: [
    '/',
    '/waiting-room',
    '/to-confirm',
    '/patients',
    '/appointments',
    '/billing',
    '/lab-requests',
    '/inventory',
    '/reminders',
    '/instructions',
  ],
};

export function AuthProvider({ children }) {
  const [currentUser, setCurrentUser] = useState(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [users, setUsers] = useState([]);

  // Restore session on mount.
  // The main process owns the session, so we ask it who is signed in rather
  // than reading an id out of storage and asserting it. A main-process restart
  // therefore correctly lands on the login screen.
  useEffect(() => {
    const restoreSession = async () => {
      try {
        const user = await window.electronAPI?.getSession?.();
        if (user) {
          setCurrentUser(user);
          setIsAuthenticated(true);
        }
      } catch (e) {
        console.warn('Session restore failed:', e?.message);
      } finally {
        setIsLoading(false);
      }
    };
    restoreSession();
  }, []);

  const loadUsers = useCallback(async () => {
    if (!hasIPC()) return [];
    // getUsers requires manage_users; asking without it is a guaranteed 403.
    const perms = ROLE_PERMISSIONS[currentUser?.role] || [];
    if (!perms.includes('all') && !perms.includes('manage_users')) return [];
    try {
      const dbUsers = await window.electronAPI.database.getUsers();
      if (dbUsers && dbUsers.length > 0) {
        setUsers(dbUsers);
        return dbUsers;
      }
    } catch (e) {
      console.warn('Failed to load users:', e?.message);
    }
    return [];
  }, [currentUser]);

  useEffect(() => {
    if (isAuthenticated) loadUsers();
  }, [isAuthenticated, loadUsers]);

  const login = useCallback(async (username, password, remember = false) => {
    if (!hasIPC()) {
      return { success: false, error: 'Database not available' };
    }
    try {
      // `remember` keeps this one device signed in. It never stores a
      // password — the desktop app records only which user, and the browser
      // keeps a revocable device pass.
      const user = await window.electronAPI.database.authenticateUser(username, password, remember);
      if (!user) {
        return { success: false, error: 'Invalid username or password' };
      }
      setCurrentUser(user);
      setIsAuthenticated(true);
      return { success: true, user };
    } catch (e) {
      console.error('Login error:', e?.message || 'Unknown error');
      return { success: false, error: 'Login failed. Please try again.' };
    }
  }, []);

  const logout = useCallback(() => {
    setCurrentUser(null);
    setIsAuthenticated(false);
    clearSessionMain();
  }, []);

  const hasPermission = useCallback(
    (action) => {
      if (!currentUser) return false;
      const perms = ROLE_PERMISSIONS[currentUser.role] || [];
      return perms.includes('all') || perms.includes(action);
    },
    [currentUser]
  );

  const logActivity = useCallback(
    (action, description) => {
      if (hasIPC() && currentUser) {
        window.electronAPI.database.logActivity?.({
          user_id: currentUser.id,
          username: currentUser.username,
          action,
          description,
          timestamp: new Date().toISOString(),
        });
      }
    },
    [currentUser]
  );

  const addUser = useCallback(
    async (userData) => {
      if (!hasIPC()) return { success: false, error: 'Database not available' };
      try {
        const id = await window.electronAPI.database.addUser(userData);
        if (id) {
          await loadUsers();
          return { success: true, id };
        }
        return { success: false, error: 'Failed to add user' };
      } catch (e) {
        return { success: false, error: e.message || 'Failed to add user' };
      }
    },
    [loadUsers]
  );

  const updateUser = useCallback(
    async (id, userData) => {
      if (!hasIPC()) return { success: false, error: 'Database not available' };
      try {
        await window.electronAPI.database.updateUser(id, userData);
        await loadUsers();
        // Update currentUser if they edited their own profile
        if (currentUser && currentUser.id === id) {
          const updated = await window.electronAPI.database.getUserById(id);
          if (updated) setCurrentUser(updated);
        }
        return { success: true };
      } catch (e) {
        return { success: false, error: e.message || 'Failed to update user' };
      }
    },
    [loadUsers, currentUser]
  );

  const changePassword = useCallback(
    async (currentPassword, newPassword) => {
      if (!hasIPC() || !currentUser) return { success: false, error: 'Not authenticated' };
      try {
        const result = await window.electronAPI.database.changePassword(
          currentUser.id,
          currentPassword,
          newPassword
        );
        if (result.success) {
          setCurrentUser((prev) => ({ ...prev, must_change_password: 0 }));
        }
        return result;
      } catch (e) {
        return { success: false, error: e.message || 'Failed to change password' };
      }
    },
    [currentUser]
  );

  const deleteUser = useCallback(
    async (id) => {
      if (!hasIPC()) return { success: false, error: 'Database not available' };
      try {
        await window.electronAPI.database.deleteUser(id);
        await loadUsers();
        return { success: true };
      } catch (e) {
        return { success: false, error: e.message || 'Failed to delete user' };
      }
    },
    [loadUsers]
  );

  const value = {
    user: currentUser,
    users,
    isAuthenticated,
    isLoading,
    login,
    logout,
    hasPermission,
    logActivity,
    changePassword,
    addUser,
    updateUser,
    deleteUser,
    loadUsers,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

export default AuthContext;
