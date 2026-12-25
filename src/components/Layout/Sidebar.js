import React from 'react';
import {
  Badge,
  Box,
  Drawer,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Stack,
  Tooltip,
  Typography,
  useTheme,
} from '@mui/material';
import DashboardIcon from '@mui/icons-material/Dashboard';
import PeopleAltIcon from '@mui/icons-material/PeopleAlt';
import EventIcon from '@mui/icons-material/Event';
import ReceiptLongIcon from '@mui/icons-material/ReceiptLong';
import Inventory2Icon from '@mui/icons-material/Inventory2';
import AccountBalanceWalletIcon from '@mui/icons-material/AccountBalanceWallet';
import ScienceIcon from '@mui/icons-material/Science';
import AssessmentIcon from '@mui/icons-material/Assessment';
import AssignmentIcon from '@mui/icons-material/Assignment';
import SettingsIcon from '@mui/icons-material/Settings';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import LogoutIcon from '@mui/icons-material/Logout';
import { useLocation, useNavigate } from 'react-router-dom';
import DarkModeIcon from '@mui/icons-material/DarkMode';
import LightModeIcon from '@mui/icons-material/LightMode';
import { useThemeMode } from '../../contexts/ThemeContext';
import { useAuth, ROLE_NAV_ACCESS } from '../../contexts/AuthContext';
import { useState, useEffect } from 'react';
import { getWaitingRoomAsync, reportReadFailure } from '../../services/database';

const drawerWidth = 216;
const miniDrawerWidth = 72;

/**
 * Nine places, short enough to fit without scrolling.
 *
 * Waiting Room, To Confirm and Reminders left the menu when the Dashboard
 * started showing the same people and the same work; their full lists still
 * open from there. Instructions lives in Settings.
 */
const ALL_NAV_ITEMS = [
  { label: 'Dashboard', icon: <DashboardIcon />, path: '/', badgeKey: 'waiting' },
  { label: 'Appointments', icon: <EventIcon />, path: '/appointments' },
  { label: 'Patients', icon: <PeopleAltIcon />, path: '/patients' },
  { label: 'Billing', icon: <ReceiptLongIcon />, path: '/billing' },
  { label: 'Expenses', icon: <AccountBalanceWalletIcon />, path: '/expenses' },
  { label: 'Lab requests', icon: <ScienceIcon />, path: '/lab-requests' },
  { label: 'Inventory', icon: <Inventory2Icon />, path: '/inventory' },
  { label: 'Reports', icon: <AssessmentIcon />, path: '/reports' },
  // Only for people who cannot open Settings, where the sheets otherwise live.
  // Without this the front desk would lose them altogether.
  { label: 'Instructions', icon: <AssignmentIcon />, path: '/instructions', without: '/settings' },
  { label: 'Settings', icon: <SettingsIcon />, path: '/settings' },
];

/** Screens opened from the Dashboard light up Dashboard in the menu. */
const DASHBOARD_PATHS = ['/', '/waiting-room', '/to-confirm', '/reminders'];

const ROLE_LABELS = {
  admin: 'Administrator',
  provider: 'Provider',
  receptionist: 'Receptionist',
};

function Sidebar({
  isMobile = false,
  mobileOpen = false,
  onClose,
  collapsed = false,
  onCollapseChange,
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const [waitingBadge, setWaitingBadge] = useState(0);
  const { toggleTheme } = useThemeMode();
  const isDark = useTheme().palette.mode === 'dark';

  // One lookup per badge key, so adding a screen with a badge does not mean
  // extending a ternary chain.
  const BADGES = { waiting: waitingBadge || undefined };

  useEffect(() => {
    const refresh = () => {
      // How many people are sitting in the waiting room right now. Checked on
      // a one-minute beat, and again on any write, so the badge does
      // not lag a check-in by a minute.
      getWaitingRoomAsync()
        .then((rows) =>
          setWaitingBadge(
            (rows || []).filter((r) => r.checked_in_at && !r.seated_at && r.status !== 'completed')
              .length
          )
        )
        .catch((e) => reportReadFailure('getWaitingRoom', e));
    };

    refresh();
    const id = setInterval(refresh, 60_000);
    window.addEventListener('db-changed', refresh);
    return () => {
      clearInterval(id);
      window.removeEventListener('db-changed', refresh);
    };
  }, []);

  const role = user?.role || 'receptionist';
  const allowedPaths = ROLE_NAV_ACCESS[role] || ROLE_NAV_ACCESS.receptionist;
  const navItems = ALL_NAV_ITEMS.filter(
    (item) =>
      allowedPaths.includes(item.path) && !(item.without && allowedPaths.includes(item.without))
  );

  const currentWidth = collapsed && !isMobile ? miniDrawerWidth : drawerWidth;

  const isActive = (path) => {
    if (path === '/') return DASHBOARD_PATHS.includes(location.pathname);
    return location.pathname.startsWith(path);
  };

  const handleNavClick = (path) => {
    navigate(path);
    if (isMobile && onClose) onClose();
  };

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const toggleCollapse = () => {
    onCollapseChange?.(!collapsed);
  };

  const NavItem = ({ item, showLabel }) => {
    const active = isActive(item.path);

    const button = (
      <ListItemButton
        onClick={() => handleNavClick(item.path)}
        aria-current={active ? 'page' : undefined}
        sx={{
          borderRadius: 2,
          mb: 0.5,
          py: 0,
          px: showLabel ? 1.5 : 0,
          justifyContent: showLabel ? 'flex-start' : 'center',
          minHeight: 44,
          bgcolor: active ? 'primary.soft' : 'transparent',
          '&:hover': { bgcolor: active ? 'primary.soft' : 'action.hover' },
        }}
      >
        <ListItemIcon
          sx={{
            minWidth: showLabel ? 36 : 0,
            color: active ? 'primary.onSoft' : 'text.secondary',
            '& .MuiSvgIcon-root': { fontSize: 21 },
            justifyContent: 'center',
          }}
        >
          {!showLabel && item.badge ? (
            <Badge badgeContent={item.badge} color="error" max={99}>
              {item.icon}
            </Badge>
          ) : (
            item.icon
          )}
        </ListItemIcon>
        {showLabel && (
          <ListItemText
            primary={item.label}
            primaryTypographyProps={{
              fontWeight: active ? 600 : 500,
              fontSize: 15,
              color: active ? 'primary.onSoft' : 'text.primary',
            }}
          />
        )}
        {showLabel && item.badge && (
          <Tooltip title={`${item.badge} waiting to be seen`}>
            <Box
              component="span"
              sx={{
                minWidth: 22,
                height: 22,
                px: 0.75,
                borderRadius: 11 / 4,
                bgcolor: 'primary.main',
                color: 'primary.contrastText',
                fontSize: 13,
                fontWeight: 600,
                lineHeight: '22px',
                textAlign: 'center',
              }}
            >
              {item.badge}
            </Box>
          </Tooltip>
        )}
      </ListItemButton>
    );

    if (!showLabel) {
      return (
        <Tooltip title={item.label} placement="right" arrow>
          {button}
        </Tooltip>
      );
    }
    return button;
  };

  const drawerContent = (
    <Box
      component="nav"
      aria-label="Main menu"
      sx={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        bgcolor: 'background.paper',
      }}
    >
      <Typography
        sx={{
          px: collapsed && !isMobile ? 0 : 3,
          pt: 2.75,
          pb: 2.25,
          fontSize: 20,
          fontWeight: 700,
          lineHeight: 1.2,
          textAlign: collapsed && !isMobile ? 'center' : 'left',
        }}
      >
        {collapsed && !isMobile ? 'D' : 'DentCare'}
      </Typography>

      {/* Navigation */}
      <Box
        sx={{
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          overflowX: 'hidden',
          py: 1.5,
          px: collapsed && !isMobile ? 1 : 1.5,
        }}
      >
        <List sx={{ p: 0 }}>
          {navItems.map((item) => (
            <NavItem
              key={item.label}
              item={{ ...item, badge: BADGES[item.badgeKey] || undefined }}
              showLabel={!collapsed || isMobile}
            />
          ))}
        </List>
      </Box>

      {/* Who is signed in, and the few controls that belong to no page. */}
      <Box
        sx={{ p: collapsed && !isMobile ? 1 : 1.5, borderTop: '1px solid', borderColor: 'divider' }}
      >
        {(!collapsed || isMobile) && (
          <Box sx={{ px: 1.5, pb: 0.5, minWidth: 0 }}>
            <Typography noWrap sx={{ fontSize: 14, fontWeight: 600 }}>
              {user?.name || user?.username || 'User'}
            </Typography>
            <Typography noWrap sx={{ fontSize: 13, color: 'text.secondary' }}>
              {ROLE_LABELS[role] || ROLE_LABELS.receptionist}
            </Typography>
          </Box>
        )}
        <Stack direction={collapsed && !isMobile ? 'column' : 'row'} alignItems="center">
          <Tooltip title="Sign out">
            <IconButton aria-label="Sign out" onClick={handleLogout}>
              <LogoutIcon fontSize="small" />
            </IconButton>
          </Tooltip>
          <Tooltip title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}>
            <IconButton
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              onClick={toggleTheme}
            >
              {isDark ? <LightModeIcon fontSize="small" /> : <DarkModeIcon fontSize="small" />}
            </IconButton>
          </Tooltip>
          {!isMobile && (
            <Tooltip title={collapsed ? 'Show menu names' : 'Make the menu smaller'}>
              <IconButton
                aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                aria-expanded={!collapsed}
                onClick={toggleCollapse}
                sx={{ ml: collapsed ? 0 : 'auto' }}
              >
                {collapsed ? <ChevronRightIcon /> : <ChevronLeftIcon />}
              </IconButton>
            </Tooltip>
          )}
        </Stack>
      </Box>
    </Box>
  );

  if (isMobile) {
    return (
      <Drawer
        variant="temporary"
        open={mobileOpen}
        onClose={onClose}
        ModalProps={{ keepMounted: true }}
        sx={{
          display: { xs: 'block', md: 'none' },
          [`& .MuiDrawer-paper`]: {
            width: drawerWidth,
            boxSizing: 'border-box',
            border: 'none',
          },
        }}
      >
        {drawerContent}
      </Drawer>
    );
  }

  return (
    <Drawer
      variant="permanent"
      sx={{
        display: { xs: 'none', md: 'block' },
        width: currentWidth,
        flexShrink: 0,
        transition: 'width 0.3s ease',
        [`& .MuiDrawer-paper`]: {
          width: currentWidth,
          boxSizing: 'border-box',
          borderRight: '1px solid',
          borderColor: 'divider',
          transition: 'width 0.3s ease',
          overflowX: 'hidden',
        },
      }}
    >
      {drawerContent}
    </Drawer>
  );
}

export default Sidebar;
