import { useEffect, useRef } from 'react';
import { useToast } from './Toast';

// Turns a camelCase database method into something a receptionist can read:
// "addBillingItem" -> "add billing item".
function describe(operation) {
  return operation.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
}

/**
 * Shows a toast when a write never reached the database.
 *
 * These writes are fire-and-forget — services/database.js updates its
 * in-memory copy and fires the IPC call without awaiting it — so the screen
 * would otherwise show the change as saved whether or not it persisted. This
 * listener is the difference between "saved" and "appeared to save".
 *
 * Error toasts do not auto-dismiss, so the user has to acknowledge one.
 * Renders nothing.
 */
export default function WriteFailureToasts() {
  const toast = useToast();
  const lastReadToast = useRef(-Infinity);

  useEffect(() => {
    const handle = (event) => {
      const { operation, message } = event.detail || {};
      toast.error(
        `Could not ${describe(operation || 'save')} — your change was not saved. ${message || ''}`.trim()
      );
    };
    // One screen makes many reads at once, and they fail together. Say it once.
    const handleRead = () => {
      const now = Date.now();
      if (now - lastReadToast.current < 30000) return;
      lastReadToast.current = now;
      toast.error(
        'Some information could not be loaded, so this screen may be incomplete. Close DentCare and open it again. If it keeps happening, do not re-enter anything that looks missing.'
      );
    };
    window.addEventListener('db-write-failed', handle);
    window.addEventListener('db-read-failed', handleRead);
    return () => {
      window.removeEventListener('db-write-failed', handle);
      window.removeEventListener('db-read-failed', handleRead);
    };
  }, [toast]);

  return null;
}
