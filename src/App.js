import React, { Suspense, lazy } from 'react';
import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AnimatePresence, MotionConfig } from 'framer-motion';
import MainLayout from './components/Layout/MainLayout';
import PageLoader from './components/Common/PageLoader';
import PrivateRoute from './components/Common/PrivateRoute';
import Login from './components/Common/Login';
import useKeyboardShortcuts from './hooks/useKeyboardShortcuts';
import { AuthProvider } from './contexts/AuthContext';
import { ClinicInfoProvider } from './contexts/ClinicInfoContext';
import { useReducedMotionSetting } from './hooks/useReducedMotionSetting';

// Lazy load route components for code splitting
const Dashboard = lazy(() => import('./components/Dashboard/Dashboard'));
const PatientList = lazy(() => import('./components/PatientList/PatientList'));
const PatientDetail = lazy(() => import('./components/PatientDetail/PatientDetail'));
const Appointments = lazy(() => import('./components/Appointments/Appointments'));
const GlobalBilling = lazy(() => import('./components/GlobalBilling/GlobalBilling'));
const Inventory = lazy(() => import('./components/Inventory/Inventory'));
const Expenses = lazy(() => import('./components/Expenses/Expenses'));
const LabRequests = lazy(() => import('./components/LabRequests/LabRequests'));
const Instructions = lazy(() => import('./components/Instructions/Instructions'));
const Reports = lazy(() => import('./components/Reports/Reports'));
const Settings = lazy(() => import('./components/Settings/Settings'));
const RemindersPage = lazy(() => import('./components/Reminders/RemindersPage'));
const WaitingRoom = lazy(() => import('./components/WaitingRoom/WaitingRoom'));
const ToConfirm = lazy(() => import('./components/ToConfirm/ToConfirm'));

function ProtectedRoutes() {
  const location = useLocation();

  // Enable global keyboard shortcuts
  useKeyboardShortcuts();

  return (
    <PrivateRoute>
      <MainLayout>
        <Suspense fallback={<PageLoader />}>
          <AnimatePresence mode="wait">
            <Routes location={location} key={location.pathname}>
              <Route path="/" element={<Dashboard />} />
              <Route path="/waiting-room" element={<WaitingRoom />} />
              <Route path="/to-confirm" element={<ToConfirm />} />
              <Route path="/patients" element={<PatientList />} />
              <Route path="/patients/:patientId" element={<PatientDetail />} />
              <Route path="/appointments" element={<Appointments />} />
              <Route path="/billing" element={<GlobalBilling />} />
              <Route path="/lab-requests" element={<LabRequests />} />
              <Route path="/inventory" element={<Inventory />} />
              <Route path="/expenses" element={<Expenses />} />
              <Route path="/reports" element={<Reports />} />
              <Route path="/settings" element={<Settings />} />
              <Route path="/reminders" element={<RemindersPage />} />
              <Route path="/instructions" element={<Instructions />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </AnimatePresence>
        </Suspense>
      </MainLayout>
    </PrivateRoute>
  );
}

function App() {
  const { reduced } = useReducedMotionSetting();

  return (
    // One switch for all 294 animated elements. Framer Motion drops every
    // transform and fade to an instant state change when this is on, which is
    // the difference between usable and juddering on an old tablet.
    <MotionConfig reducedMotion={reduced ? 'always' : 'never'}>
      <AuthProvider>
        <ClinicInfoProvider>
          <HashRouter>
            <Routes>
              <Route path="/login" element={<Login />} />
              <Route path="/*" element={<ProtectedRoutes />} />
            </Routes>
          </HashRouter>
        </ClinicInfoProvider>
      </AuthProvider>
    </MotionConfig>
  );
}

export default App;
