import { useEffect, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';

/**
 * Hook to register global keyboard shortcuts for the app
 *
 * Shortcuts:
 * - Ctrl+K: Open Command Palette (global search)
 * - Ctrl+N: Navigate to Patients (to add new patient)
 * - Ctrl+Shift+A: Navigate to Appointments (to add new appointment)
 * - Ctrl+D: Navigate to Dashboard
 * - Ctrl+B: Navigate to Billing
 * - Ctrl+R: Navigate to Reports
 * - Ctrl+,: Navigate to Settings
 * - Escape: Close any open dialog (handled by individual components)
 */
export function useKeyboardShortcuts() {
  const navigate = useNavigate();
  const location = useLocation();

  const handleKeyDown = useCallback(
    (event) => {
      // Don't trigger shortcuts when typing in inputs
      const tagName = event.target.tagName.toLowerCase();
      const isInput = tagName === 'input' || tagName === 'textarea' || event.target.isContentEditable;
      
      // Allow Escape even in inputs
      if (event.key === 'Escape') {
        // Escape is handled by individual dialogs
        return;
      }

      // Skip shortcuts when typing in inputs
      if (isInput) {
        return;
      }

      // Ctrl/Cmd key combinations
      if (event.ctrlKey || event.metaKey) {
        switch (event.key.toLowerCase()) {
          case 'k':
            // Ctrl+K: Open Command Palette
            event.preventDefault();
            window.dispatchEvent(new CustomEvent('openCommandPalette'));
            break;

          case 'n':
            // Ctrl+N: New Patient (navigate to patients page)
            event.preventDefault();
            navigate('/patients');
            // Dispatch a custom event that the PatientList can listen for
            window.dispatchEvent(new CustomEvent('openNewPatient'));
            break;
            
          case 'a':
            if (event.shiftKey) {
              // Ctrl+Shift+A: New Appointment
              event.preventDefault();
              navigate('/appointments');
              window.dispatchEvent(new CustomEvent('openNewAppointment'));
            }
            break;
            
          case 'd':
            // Ctrl+D: Go to Dashboard
            event.preventDefault();
            navigate('/');
            break;
            
          case 'b':
            // Ctrl+B: Go to Billing
            event.preventDefault();
            navigate('/billing');
            break;
            
          case 'r':
            // Ctrl+R: Go to Reports (prevent browser refresh)
            event.preventDefault();
            navigate('/reports');
            break;
            
          case ',':
            // Ctrl+,: Go to Settings
            event.preventDefault();
            navigate('/settings');
            break;
            
          default:
            break;
        }
      }
    },
    [navigate]
  );

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [handleKeyDown]);

  return {
    currentPath: location.pathname
  };
}

export default useKeyboardShortcuts;
