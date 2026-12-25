import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Box, useMediaQuery, useTheme } from '@mui/material';
import { useLocation, useNavigate } from 'react-router-dom';
import Header from './Header';
import Sidebar from './Sidebar';
import { PageBarProvider } from './PageBar';
import CommandPalette from '../Common/CommandPalette';
import { useAuth } from '../../contexts/AuthContext';

const DRAWER_WIDTH = 216;
const MINI_DRAWER_WIDTH = 72;

// How often to check for idle (ms)
const IDLE_CHECK_INTERVAL = 30_000;

function MainLayout({ children }) {
  const theme = useTheme();
  // A new page starts at its top, not wherever the last one was scrolled to.
  const { pathname } = useLocation();
  const page = useRef(null);
  useEffect(() => {
    if (page.current) page.current.scrollTop = 0;
  }, [pathname]);
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));
  const [mobileOpen, setMobileOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const { isAuthenticated, logout } = useAuth();
  const navigate = useNavigate();

  // Idle session timeout
  const idleTimeoutMinRef = useRef(0); // default disabled; set in Settings > Security
  const lastActivityRef = useRef(Date.now());

  // Load timeout setting on mount
  useEffect(() => {
    const load = async () => {
      try {
        const val = await window.electronAPI?.database?.getSetting?.('session_timeout_minutes');
        if (val !== null && val !== undefined) {
          idleTimeoutMinRef.current = Number(val);
        }
      } catch {
        /* keep default */
      }
    };
    load();

    // Listen for setting changes from Settings page
    const handleChange = (e) => {
      idleTimeoutMinRef.current = Number(e.detail);
    };
    window.addEventListener('session-timeout-changed', handleChange);
    return () => window.removeEventListener('session-timeout-changed', handleChange);
  }, []);

  // Track user activity
  const handleActivity = useCallback(() => {
    lastActivityRef.current = Date.now();
  }, []);

  // In browser mode the server can reject a token before the idle timer fires
  // (a server restart, or a logout from another tab). The HTTP bridge raises
  // 'session-expired'; treat it exactly like an idle timeout.
  useEffect(() => {
    const handleExpired = () => {
      logout();
      navigate('/login', { state: { expired: true } });
    };
    window.addEventListener('session-expired', handleExpired);
    return () => window.removeEventListener('session-expired', handleExpired);
  }, [logout, navigate]);

  // Idle timer
  useEffect(() => {
    if (!isAuthenticated) return;

    const events = ['mousemove', 'keydown', 'click', 'touchstart'];
    events.forEach((ev) => window.addEventListener(ev, handleActivity, { passive: true }));

    const interval = setInterval(() => {
      const timeoutMin = idleTimeoutMinRef.current;
      if (timeoutMin === 0) return; // disabled
      const idleMs = Date.now() - lastActivityRef.current;
      if (idleMs > timeoutMin * 60_000) {
        logout();
        navigate('/login', { state: { expired: true } });
      }
    }, IDLE_CHECK_INTERVAL);

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, handleActivity));
      clearInterval(interval);
    };
  }, [isAuthenticated, logout, navigate, handleActivity]);

  const handleDrawerToggle = () => {
    setMobileOpen(!mobileOpen);
  };

  // Listen for command palette open event (Ctrl+K)
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        setCommandPaletteOpen(true);
      }
    };

    const handleCustomEvent = () => {
      setCommandPaletteOpen(true);
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('openCommandPalette', handleCustomEvent);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('openCommandPalette', handleCustomEvent);
    };
  }, []);

  // Calculate current sidebar width
  const currentSidebarWidth = isMobile ? 0 : sidebarCollapsed ? MINI_DRAWER_WIDTH : DRAWER_WIDTH;

  return (
    <PageBarProvider>
      <Box sx={{ display: 'flex', height: '100vh' }}>
        <Sidebar
          isMobile={isMobile}
          mobileOpen={mobileOpen}
          onClose={() => setMobileOpen(false)}
          collapsed={sidebarCollapsed}
          onCollapseChange={setSidebarCollapsed}
        />
        <Box
          sx={{
            flexGrow: 1,
            display: 'flex',
            flexDirection: 'column',
            minWidth: 0,
            width: isMobile ? '100%' : `calc(100% - ${currentSidebarWidth}px)`,
            transition: 'width 0.3s ease',
          }}
        >
          <Header
            isMobile={isMobile}
            onMenuClick={handleDrawerToggle}
            onSearchClick={() => setCommandPaletteOpen(true)}
          />
          <Box
            ref={page}
            sx={{
              flexGrow: 1,
              px: { xs: 2, sm: 4 },
              py: { xs: 2, sm: 3.5 },
              backgroundColor: 'background.default',
              overflow: 'auto',
            }}
          >
            {children}
          </Box>
        </Box>

        {/* Command Palette */}
        <CommandPalette open={commandPaletteOpen} onClose={() => setCommandPaletteOpen(false)} />
      </Box>
    </PageBarProvider>
  );
}

export default MainLayout;
