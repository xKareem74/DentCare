import React from 'react';
import {
  Avatar,
  Badge,
  Box,
  Chip,
  Divider,
  Drawer,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';
import DashboardIcon from '@mui/icons-material/Dashboard';
import MeetingRoomIcon from '@mui/icons-material/MeetingRoom';
import HowToRegIcon from '@mui/icons-material/HowToReg';
import PeopleAltIcon from '@mui/icons-material/PeopleAlt';
import EventIcon from '@mui/icons-material/Event';
import ReceiptLongIcon from '@mui/icons-material/ReceiptLong';
import Inventory2Icon from '@mui/icons-material/Inventory2';
import AccountBalanceWalletIcon from '@mui/icons-material/AccountBalanceWallet';
import ScienceIcon from '@mui/icons-material/Science';
import AssessmentIcon from '@mui/icons-material/Assessment';
import AssignmentIcon from '@mui/icons-material/Assignment';
import SettingsIcon from '@mui/icons-material/Settings';
import NotificationsActiveIcon from '@mui/icons-material/NotificationsActive';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import LogoutIcon from '@mui/icons-material/Logout';
import { useLocation, useNavigate } from 'react-router-dom';
import { gradients, colors } from '../../theme';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth, ROLE_NAV_ACCESS } from '../../contexts/AuthContext';
import { useState, useEffect } from 'react';
import {
  getPendingReminderCountAsync,
  getWaitingRoomAsync,
  countAppointmentsToConfirmAsync,
  reportReadFailure,
} from '../../services/database';

const tomorrowStr = () => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const drawerWidth = 240;
const miniDrawerWidth = 72;

const ALL_NAV_ITEMS = [
  { label: 'Dashboard', icon: <DashboardIcon />, path: '/', section: 'Today' },
  {
    label: 'Waiting Room',
    icon: <MeetingRoomIcon />,
    path: '/waiting-room',
    badgeKey: 'waiting',
    section: 'Today',
  },
  {
    label: 'To Confirm',
    icon: <HowToRegIcon />,
    path: '/to-confirm',
    badgeKey: 'toConfirm',
    section: 'Today',
  },
  { label: 'Patients', icon: <PeopleAltIcon />, path: '/patients', section: 'Clinic' },
  { label: 'Appointments', icon: <EventIcon />, path: '/appointments', section: 'Clinic' },
  { label: 'Billing', icon: <ReceiptLongIcon />, path: '/billing', section: 'Money' },
  { label: 'Lab Requests', icon: <ScienceIcon />, path: '/lab-requests', section: 'Clinic' },
  { label: 'Inventory', icon: <Inventory2Icon />, path: '/inventory', section: 'Manage' },
  { label: 'Expenses', icon: <AccountBalanceWalletIcon />, path: '/expenses', section: 'Money' },
  { label: 'Reports', icon: <AssessmentIcon />, path: '/reports', section: 'Money' },
  {
    label: 'Reminders',
    icon: <NotificationsActiveIcon />,
    path: '/reminders',
    badgeKey: 'reminders',
    section: 'Manage',
  },
  {
    label: 'Instructions',
    icon: <AssignmentIcon />,
    path: '/instructions',
    section: 'Manage',
  },
  { label: 'Settings', icon: <SettingsIcon />, path: '/settings', section: 'Manage' },
];

// Section order: roughly the shape of a working day, then the money, then the
// things you set up once.
const NAV_SECTIONS = ['Today', 'Clinic', 'Money', 'Manage'];

const ROLE_LABELS = {
  admin: { label: 'Administrator', color: 'error' },
  provider: { label: 'Provider', color: 'primary' },
  receptionist: { label: 'Receptionist', color: 'default' },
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
  const [reminderBadge, setReminderBadge] = useState(0);
  const [waitingBadge, setWaitingBadge] = useState(0);
  const [confirmBadge, setConfirmBadge] = useState(0);

  // One lookup per badge key, so adding a screen with a badge does not mean
  // extending a ternary chain.
  const BADGES = {
    reminders: reminderBadge || undefined,
    waiting: waitingBadge || undefined,
    toConfirm: confirmBadge || undefined,
  };

  useEffect(() => {
    const refresh = () => {
      getPendingReminderCountAsync()
        .then((c) => setReminderBadge(c || 0))
        .catch((e) => reportReadFailure('getPendingReminderCount', e));
      // How many people are sitting in the waiting room right now. Checked on
      // the same beat as reminders, and again on any write, so the badge does
      // not lag a check-in by a minute.
      getWaitingRoomAsync()
        .then((rows) =>
          setWaitingBadge(
            (rows || []).filter((r) => r.checked_in_at && !r.seated_at && r.status !== 'completed')
              .length
          )
        )
        .catch((e) => reportReadFailure('getWaitingRoom', e));
      // Tomorrow's bookings still to be confirmed — the badge is the whole
      // prompt to do the round of calls, so it has to be right without anyone
      // opening the screen.
      countAppointmentsToConfirmAsync(tomorrowStr())
        .then((c) => setConfirmBadge(c || 0))
        .catch((e) => reportReadFailure('countAppointmentsToConfirm', e));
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
  const navItems = ALL_NAV_ITEMS.filter((item) => allowedPaths.includes(item.path));

  const currentWidth = collapsed && !isMobile ? miniDrawerWidth : drawerWidth;

  const isActive = (path) => {
    if (path === '/') return location.pathname === '/';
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

  const userInitials = user?.name
    ? user.name
        .split(' ')
        .map((n) => n[0])
        .join('')
        .toUpperCase()
        .slice(0, 2)
    : 'U';

  const roleInfo = ROLE_LABELS[role] || ROLE_LABELS.receptionist;

  const NavItem = ({ item, showLabel }) => {
    const active = isActive(item.path);

    const button = (
      <ListItemButton
        onClick={() => handleNavClick(item.path)}
        sx={{
          borderRadius: 2,
          mb: 0.5,
          py: 1.25,
          px: showLabel ? 2 : 0,
          justifyContent: showLabel ? 'flex-start' : 'center',
          transition: 'all 0.2s ease',
          position: 'relative',
          overflow: 'hidden',
          minHeight: 44,
          ...(active
            ? {
                background: 'rgba(255, 255, 255, 0.10)',
                '&::before': {
                  content: '""',
                  position: 'absolute',
                  left: 0,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  width: 3,
                  height: '60%',
                  background: gradients.primary,
                  borderRadius: '0 4px 4px 0',
                },
                '&:hover': {
                  background: 'rgba(255, 255, 255, 0.14)',
                },
              }
            : { '&:hover': { background: 'rgba(255,255,255,0.08)' } }),
        }}
      >
        <ListItemIcon
          sx={{
            minWidth: showLabel ? 36 : 0,
            color: active ? colors.primary.light : 'rgba(255,255,255,0.6)',
            transition: 'color 0.2s ease',
            justifyContent: 'center',
          }}
        >
          {item.badge !== undefined && item.badge !== null ? (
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
              fontSize: 14,
              color: active ? 'white' : 'rgba(255,255,255,0.8)',
            }}
          />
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
      sx={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        background: gradients.sidebar,
        transition: 'width 0.3s ease',
      }}
    >
      {/* Logo Section */}
      <Box sx={{ p: collapsed && !isMobile ? 1.5 : 2.5, pb: 2 }}>
        <Stack
          direction="row"
          alignItems="center"
          spacing={collapsed && !isMobile ? 0 : 1.5}
          justifyContent={collapsed && !isMobile ? 'center' : 'flex-start'}
        >
          <Box
            sx={{
              width: 40,
              height: 40,
              borderRadius: 2,
              background: gradients.primary,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 4px 12px rgba(99, 102, 241, 0.4)',
              flexShrink: 0,
            }}
          >
            <Typography sx={{ fontSize: 20, fontWeight: 800, color: 'white' }}>D</Typography>
          </Box>
          <AnimatePresence>
            {(!collapsed || isMobile) && (
              <motion.div
                initial={{ opacity: 0, width: 0 }}
                animate={{ opacity: 1, width: 'auto' }}
                exit={{ opacity: 0, width: 0 }}
                transition={{ duration: 0.2 }}
              >
                <Box>
                  <Typography
                    variant="h6"
                    sx={{
                      fontWeight: 700,
                      color: 'white',
                      lineHeight: 1.2,
                      letterSpacing: '-0.01em',
                      whiteSpace: 'nowrap',
                      fontSize: 18,
                    }}
                  >
                    DentCare
                  </Typography>
                  <Typography
                    variant="caption"
                    sx={{ color: 'rgba(255,255,255,0.5)', fontSize: 10, whiteSpace: 'nowrap' }}
                  >
                    Clinic Management
                  </Typography>
                </Box>
              </motion.div>
            )}
          </AnimatePresence>
        </Stack>
      </Box>

      <Divider sx={{ borderColor: 'rgba(255,255,255,0.08)', mx: collapsed && !isMobile ? 1 : 2 }} />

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
          {NAV_SECTIONS.map((section) => {
            const sectionItems = navItems.filter((item) => item.section === section);
            if (sectionItems.length === 0) return null;
            return (
              <Box key={section} sx={{ mb: 2 }}>
                {/* Hidden while collapsed: with no labels beside them the
                    headings would caption nothing. */}
                {(!collapsed || isMobile) && (
                  <Typography
                    variant="caption"
                    sx={{
                      display: 'block',
                      px: 1.5,
                      pb: 0.75,
                      fontSize: 10,
                      fontWeight: 700,
                      letterSpacing: '0.08em',
                      textTransform: 'uppercase',
                      color: 'rgba(255,255,255,0.35)',
                    }}
                  >
                    {section}
                  </Typography>
                )}
                {sectionItems.map((item) => (
                  <NavItem
                    key={item.label}
                    item={{
                      ...item,
                      badge: BADGES[item.badgeKey] || undefined,
                    }}
                    showLabel={!collapsed || isMobile}
                  />
                ))}
              </Box>
            );
          })}
        </List>
      </Box>

      {/* Collapse Toggle - Desktop only */}
      {!isMobile && (
        <Box sx={{ px: collapsed ? 1 : 1.5, pb: 1 }}>
          <IconButton
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!collapsed}
            onClick={toggleCollapse}
            sx={{
              width: '100%',
              borderRadius: 2,
              py: 1,
              color: 'rgba(255,255,255,0.5)',
              bgcolor: 'rgba(255,255,255,0.05)',
              '&:hover': { bgcolor: 'rgba(255,255,255,0.1)', color: 'white' },
            }}
          >
            {collapsed ? <ChevronRightIcon /> : <ChevronLeftIcon />}
          </IconButton>
        </Box>
      )}

      {/* User Profile + Logout */}
      <Box sx={{ p: collapsed && !isMobile ? 1 : 1.5 }}>
        <Box
          sx={{
            p: collapsed && !isMobile ? 1 : 1.5,
            borderRadius: 2,
            background: 'rgba(255,255,255,0.05)',
            border: '1px solid rgba(255,255,255,0.08)',
          }}
        >
          <Stack
            direction={collapsed && !isMobile ? 'column' : 'row'}
            alignItems="center"
            spacing={collapsed && !isMobile ? 1 : 1.5}
          >
            <Tooltip title={collapsed && !isMobile ? user?.name || '' : ''} placement="right">
              <Avatar
                sx={{
                  width: 36,
                  height: 36,
                  background: gradients.secondary,
                  fontSize: 13,
                  fontWeight: 700,
                  boxShadow: '0 2px 8px rgba(6, 182, 212, 0.3)',
                  flexShrink: 0,
                }}
              >
                {userInitials}
              </Avatar>
            </Tooltip>

            <AnimatePresence>
              {(!collapsed || isMobile) && (
                <motion.div
                  initial={{ opacity: 0, width: 0 }}
                  animate={{ opacity: 1, width: 'auto' }}
                  exit={{ opacity: 0, width: 0 }}
                  transition={{ duration: 0.2 }}
                  style={{ flex: 1, minWidth: 0, overflow: 'hidden' }}
                >
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography
                      variant="body2"
                      sx={{ fontWeight: 600, color: 'white', fontSize: 13 }}
                      noWrap
                    >
                      {user?.name || user?.username || 'User'}
                    </Typography>
                    <Chip
                      label={roleInfo.label}
                      size="small"
                      color={roleInfo.color}
                      sx={{ height: 16, fontSize: 10, mt: 0.25 }}
                    />
                  </Box>
                </motion.div>
              )}
            </AnimatePresence>

            <Tooltip title="Sign Out" placement="right">
              <IconButton
                size="small"
                onClick={handleLogout}
                sx={{
                  color: 'rgba(255,255,255,0.5)',
                  flexShrink: 0,
                  '&:hover': { color: 'white', bgcolor: 'rgba(255,255,255,0.1)' },
                }}
              >
                <LogoutIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          </Stack>
        </Box>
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
            background: gradients.sidebar,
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
          border: 'none',
          transition: 'width 0.3s ease',
          overflowX: 'hidden',
          background: gradients.sidebar,
        },
      }}
    >
      {drawerContent}
    </Drawer>
  );
}

export default Sidebar;
