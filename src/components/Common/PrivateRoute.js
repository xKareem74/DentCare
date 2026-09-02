import React, { lazy, Suspense } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import PageLoader from './PageLoader';

const ChangePassword = lazy(() => import('./ChangePassword'));

/**
 * Wraps protected routes.
 * - Shows loader while session is being restored.
 * - Redirects to /login if not authenticated.
 * - Forces password change if must_change_password is set.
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

  return children;
}
