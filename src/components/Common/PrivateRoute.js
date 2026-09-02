import React, { lazy, Suspense } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth, ROLE_NAV_ACCESS } from '../../contexts/AuthContext';
import PageLoader from './PageLoader';

const ChangePassword = lazy(() => import('./ChangePassword'));

/**
 * Is this role allowed to open this path?
 * ROLE_NAV_ACCESS lists section roots, so a detail route such as
 * /patients/12 is matched by its /patients parent. '/' matches only itself,
 * otherwise it would authorise everything.
 */
function isPathAllowed(role, pathname) {
  const allowed = ROLE_NAV_ACCESS[role] || ROLE_NAV_ACCESS.receptionist;
  return allowed.some(
    (base) => base === pathname || (base !== '/' && pathname.startsWith(`${base}/`))
  );
}

/**
 * Wraps protected routes.
 * - Shows loader while session is being restored.
 * - Redirects to /login if not authenticated.
 * - Forces password change if must_change_password is set.
 * - Sends a user to the dashboard if their role may not open this section.
 * - Renders children when authenticated.
 */
export default function PrivateRoute({ children }) {
  const { isAuthenticated, isLoading, user } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return <PageLoader />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (user?.must_change_password) {
    return (
      <Suspense fallback={<PageLoader />}>
        <ChangePassword />
      </Suspense>
    );
  }

  // ROLE_NAV_ACCESS used to filter only the sidebar, so typing a URL or using
  // the command palette reached pages the role was never meant to open.
  if (!isPathAllowed(user?.role, location.pathname)) {
    return <Navigate to="/" replace />;
  }

  return children;
}
