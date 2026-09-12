import React, { createContext, useContext, useState, useCallback } from 'react';
import { Alert, Stack, IconButton } from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import ErrorIcon from '@mui/icons-material/Error';
import InfoIcon from '@mui/icons-material/Info';
import WarningIcon from '@mui/icons-material/Warning';
import { motion, AnimatePresence } from 'framer-motion';

// Toast context
const ToastContext = createContext(null);

// Toast provider component
export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const addToast = useCallback((message, severity = 'info', duration) => {
    // Errors persist until manually dismissed (duration=0); others auto-dismiss after 4s
    const effectiveDuration = duration !== undefined ? duration : severity === 'error' ? 0 : 4000;
    const id = Date.now() + Math.random();
    const toast = { id, message, severity, duration: effectiveDuration };

    setToasts((prev) => [...prev, toast]);

    // Auto-dismiss only when duration > 0
    if (effectiveDuration > 0) {
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, effectiveDuration);
    }

    return id;
  }, []);

  const removeToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const toast = {
    success: (message, duration) => addToast(message, 'success', duration),
    error: (message, duration) => addToast(message, 'error', duration),
    warning: (message, duration) => addToast(message, 'warning', duration),
    info: (message, duration) => addToast(message, 'info', duration),
    remove: removeToast,
  };

  return (
    <ToastContext.Provider value={toast}>
      {children}
      <ToastContainer toasts={toasts} onClose={removeToast} />
    </ToastContext.Provider>
  );
}

// Hook to use toast
export function useToast() {
  const context = useContext(ToastContext);
  if (!context) {
    // Return no-op if used outside provider
    return {
      success: () => {},
      error: () => {},
      warning: () => {},
      info: () => {},
      remove: () => {},
    };
  }
  return context;
}

// Toast container component
function ToastContainer({ toasts, onClose }) {
  const getIcon = (severity) => {
    switch (severity) {
      case 'success':
        return <CheckCircleIcon fontSize="inherit" />;
      case 'error':
        return <ErrorIcon fontSize="inherit" />;
      case 'warning':
        return <WarningIcon fontSize="inherit" />;
      default:
        return <InfoIcon fontSize="inherit" />;
    }
  };

  return (
    <Stack
      spacing={1}
      sx={{
        position: 'fixed',
        bottom: 24,
        right: 24,
        zIndex: 9999,
        maxWidth: 400,
      }}
    >
      <AnimatePresence mode="popLayout">
        {toasts.map((toast) => (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: 50, scale: 0.3 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, scale: 0.5, transition: { duration: 0.2 } }}
          >
            <Alert
              severity={toast.severity}
              icon={getIcon(toast.severity)}
              action={
                <IconButton
                  size="small"
                  color="inherit"
                  onClick={() => onClose(toast.id)}
                  aria-label="Dismiss"
                >
                  <CloseIcon fontSize="small" />
                </IconButton>
              }
              sx={{
                boxShadow: '0 4px 20px rgba(0,0,0,0.15)',
                borderRadius: 2,
                alignItems: 'center',
                '& .MuiAlert-icon': {
                  fontSize: 22,
                },
              }}
            >
              {toast.message}
            </Alert>
          </motion.div>
        ))}
      </AnimatePresence>
    </Stack>
  );
}

export default ToastProvider;
