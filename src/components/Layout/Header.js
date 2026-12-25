import React from 'react';
import {
  Avatar,
  Badge,
  Box,
  Breadcrumbs,
  IconButton,
  Link,
  Stack,
  Tooltip,
  Typography,
  useTheme,
} from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';
import DarkModeIcon from '@mui/icons-material/DarkMode';
import { useThemeMode } from '../../contexts/ThemeContext';
import LightModeIcon from '@mui/icons-material/LightMode';
import NotificationsNoneIcon from '@mui/icons-material/NotificationsNone';
import HomeIcon from '@mui/icons-material/Home';
import NavigateNextIcon from '@mui/icons-material/NavigateNext';
import MenuIcon from '@mui/icons-material/Menu';
import { useNavigate, useLocation } from 'react-router-dom';
import { gradients, colors } from '../../theme';
import { useAuth } from '../../contexts/AuthContext';

function Header({ isMobile = false, onMenuClick, onSearchClick }) {
  const theme = useTheme();
  const { toggleTheme } = useThemeMode();
  const isDark = theme.palette.mode === 'dark';
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();

  // Get breadcrumbs based on route
  const getBreadcrumbs = () => {
    const paths = location.pathname.split('/').filter(Boolean);
    const crumbs = [{ label: 'Home', path: '/' }];

    if (paths.length === 0) {
      return [...crumbs, { label: 'Dashboard', path: '/' }];
    }

    const routeLabels = {
      patients: 'Patients',
      appointments: 'Appointments',
      billing: 'Billing',
      reports: 'Reports',
      settings: 'Settings',
      inventory: 'Inventory',
      expenses: 'Expenses',
      'lab-requests': 'Lab Requests',
      'waiting-room': 'Waiting Room',
      'to-confirm': 'To Confirm',
      reminders: 'Reminders',
      instructions: 'Instructions',
    };

    if (routeLabels[paths[0]]) {
      crumbs.push({ label: routeLabels[paths[0]], path: `/${paths[0]}` });
      if (paths[1]) {
        if (paths[0] === 'patients') {
          crumbs.push({ label: 'Patient Details', path: location.pathname });
        }
      }
    }

    return crumbs;
  };

  // Get page title based on route
  const getPageTitle = () => {
    const titles = {
      '/': 'Dashboard',
      '/patients': 'Patients',
      '/appointments': 'Appointments',
      '/billing': 'Billing',
      '/reports': 'Reports',
      '/settings': 'Settings',
      '/inventory': 'Inventory',
      '/expenses': 'Expenses',
      '/lab-requests': 'Lab Requests',
      '/waiting-room': 'Waiting Room',
      '/to-confirm': 'To Confirm',
      '/reminders': 'Reminders',
      '/instructions': 'Instructions',
    };

    if (titles[location.pathname]) {
      return titles[location.pathname];
    }

    if (location.pathname.startsWith('/patients/')) {
      return 'Patient Details';
    }

    return 'DentCare';
  };

  const breadcrumbs = getBreadcrumbs();

  return (
    <Box
      sx={{
        backgroundColor: isDark ? 'rgba(15, 23, 42, 0.85)' : 'rgba(255, 255, 255, 0.85)',
        backdropFilter: 'blur(12px)',
        WebkitBackdropFilter: 'blur(12px)',
        borderBottom: '1px solid',
        borderColor: isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(0, 0, 0, 0.06)',
        px: { xs: 2, sm: 3 },
        py: 2,
        position: 'sticky',
        top: 0,
        zIndex: 100,
      }}
    >
      <Stack direction="row" justifyContent="space-between" alignItems="center">
        {/* Mobile Menu Button + Breadcrumbs and Title */}
        <Stack direction="row" alignItems="center" spacing={1}>
          {isMobile && (
            <IconButton
              color="inherit"
              aria-label="open drawer"
              edge="start"
              onClick={onMenuClick}
              sx={{
                mr: 1,
                color: theme.palette.text.primary,
                '&:hover': {
                  backgroundColor: isDark
                    ? 'rgba(255, 255, 255, 0.08)'
                    : 'rgba(99, 102, 241, 0.08)',
                },
              }}
            >
              <MenuIcon />
            </IconButton>
          )}
          <Box>
            <Breadcrumbs
              separator={
                <NavigateNextIcon
                  fontSize="small"
                  sx={{ color: colors.neutral[400], fontSize: 16 }}
                />
              }
              sx={{ mb: 0.5 }}
            >
              {breadcrumbs.map((crumb, index) => {
                const isLast = index === breadcrumbs.length - 1;
                return isLast ? (
                  <Typography
                    key={crumb.path}
                    variant="body2"
                    sx={{
                      fontSize: 12,
                      fontWeight: 600,
                      color: colors.primary.main,
                    }}
                  >
                    {crumb.label}
                  </Typography>
                ) : (
                  <Link
                    key={crumb.path}
                    underline="hover"
                    color="text.secondary"
                    variant="body2"
                    onClick={() => navigate(crumb.path)}
                    sx={{
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 0.5,
                      fontSize: 12,
                      transition: 'color 0.2s ease',
                      '&:hover': { color: colors.primary.main },
                    }}
                  >
                    {index === 0 && <HomeIcon sx={{ fontSize: 14 }} />}
                    {crumb.label}
                  </Link>
                );
              })}
            </Breadcrumbs>
            <Typography
              variant="h5"
              fontWeight={700}
              color="text.primary"
              // The page title was painted by clipping a gradient to the text,
              // which made the name of every screen a block of colour before
              // you had read a word of it. A title is ink.
              sx={{ letterSpacing: '-0.01em' }}
            >
              {getPageTitle()}
            </Typography>
          </Box>
        </Stack>

        {/* Search and Actions */}
        <Stack direction="row" spacing={1.5} alignItems="center">
          {/* Search Button - Opens Command Palette */}
          <Box sx={{ display: { xs: 'none', sm: 'block' } }}>
            <Box
              onClick={onSearchClick}
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 1.25,
                px: 2,
                py: 1,
                borderRadius: 3,
                backgroundColor: isDark ? 'rgba(51, 65, 85, 0.5)' : '#fff',
                border: '1.5px solid',
                borderColor: isDark ? 'rgba(255, 255, 255, 0.1)' : colors.neutral[200],
                transition: 'all 0.2s ease',
                cursor: 'pointer',
                width: 260,
                boxShadow: isDark ? 'none' : `0 1px 4px ${colors.neutral[200]}60`,
                '&:hover': {
                  borderColor: colors.primary[300],
                  backgroundColor: isDark ? 'rgba(51, 65, 85, 0.8)' : '#fff',
                  boxShadow: isDark
                    ? `0 0 0 3px rgba(99, 102, 241, 0.15)`
                    : `0 0 0 3px ${colors.primary.main}12, 0 2px 8px ${colors.neutral[200]}50`,
                  '& .search-icon-box': {
                    bgcolor: `${colors.primary.main}12`,
                    color: colors.primary.main,
                  },
                },
              }}
            >
              <Box
                className="search-icon-box"
                sx={{
                  width: 28,
                  height: 28,
                  borderRadius: 1.5,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  bgcolor: isDark ? 'rgba(71, 85, 105, 0.6)' : colors.neutral[100],
                  transition: 'all 0.2s ease',
                }}
              >
                <SearchIcon
                  sx={{ color: isDark ? colors.neutral[400] : colors.neutral[400], fontSize: 16 }}
                />
              </Box>
              <Typography
                sx={{
                  flex: 1,
                  fontSize: 13,
                  fontWeight: 500,
                  color: colors.neutral[400],
                }}
              >
                Search anything...
              </Typography>
              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 0.4,
                  px: 0.75,
                  py: 0.3,
                  borderRadius: 1.5,
                  backgroundColor: isDark ? 'rgba(71, 85, 105, 0.8)' : colors.neutral[100],
                  border: '1px solid',
                  borderColor: isDark ? 'rgba(255, 255, 255, 0.1)' : colors.neutral[200],
                  boxShadow: `0 1px 1px ${isDark ? 'rgba(0,0,0,0.2)' : colors.neutral[200] + '60'}`,
                }}
              >
                <Typography
                  sx={{
                    fontSize: 10,
                    fontWeight: 700,
                    color: isDark ? colors.neutral[400] : colors.neutral[500],
                    fontFamily: 'system-ui, sans-serif',
                    lineHeight: 1.2,
                  }}
                >
                  Ctrl+K
                </Typography>
              </Box>
            </Box>
          </Box>

          {/* Mobile Search Button */}
          <Tooltip title="Search (Ctrl+K)">
            <IconButton
              onClick={onSearchClick}
              sx={{
                display: { xs: 'flex', sm: 'none' },
                backgroundColor: isDark ? 'rgba(51, 65, 85, 0.5)' : colors.neutral[50],
                border: '1px solid',
                borderColor: isDark ? 'rgba(255, 255, 255, 0.1)' : colors.neutral[200],
                width: 40,
                height: 40,
                transition: 'all 0.2s ease',
                '&:hover': {
                  backgroundColor: isDark ? 'rgba(51, 65, 85, 0.8)' : colors.neutral[100],
                  borderColor: colors.primary.main,
                },
              }}
            >
              <SearchIcon sx={{ color: colors.neutral[500], fontSize: 20 }} />
            </IconButton>
          </Tooltip>

          {/* Light/dark. It lived only in Settings, which is a strange place
              for something people flip by time of day. */}
          <Tooltip title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}>
            <IconButton
              onClick={toggleTheme}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              sx={{
                backgroundColor: isDark ? 'rgba(51, 65, 85, 0.5)' : colors.neutral[50],
                border: '1px solid',
                borderColor: isDark ? 'rgba(255, 255, 255, 0.1)' : colors.neutral[200],
                width: 40,
                height: 40,
                transition: 'all 0.2s ease',
                '&:hover': {
                  backgroundColor: isDark ? 'rgba(51, 65, 85, 0.8)' : colors.neutral[100],
                  borderColor: colors.primary.main,
                  '& .MuiSvgIcon-root': { color: colors.primary.main },
                },
              }}
            >
              {isDark ? (
                <LightModeIcon sx={{ color: colors.neutral[500], fontSize: 20 }} />
              ) : (
                <DarkModeIcon sx={{ color: colors.neutral[500], fontSize: 20 }} />
              )}
            </IconButton>
          </Tooltip>

          {/* Notification Bell */}
          <Tooltip title="Notifications">
            <IconButton
              sx={{
                backgroundColor: isDark ? 'rgba(51, 65, 85, 0.5)' : colors.neutral[50],
                border: '1px solid',
                borderColor: isDark ? 'rgba(255, 255, 255, 0.1)' : colors.neutral[200],
                width: 40,
                height: 40,
                transition: 'all 0.2s ease',
                '&:hover': {
                  backgroundColor: isDark ? 'rgba(51, 65, 85, 0.8)' : colors.neutral[100],
                  borderColor: colors.primary.main,
                  '& .MuiSvgIcon-root': {
                    color: colors.primary.main,
                  },
                },
              }}
            >
              <Badge
                badgeContent={0}
                color="error"
                sx={{
                  '& .MuiBadge-badge': {
                    background: gradients.error,
                    border: '2px solid',
                    borderColor: isDark ? colors.neutral[800] : '#fff',
                  },
                }}
              >
                <NotificationsNoneIcon
                  sx={{ color: colors.neutral[500], fontSize: 20, transition: 'color 0.2s ease' }}
                />
              </Badge>
            </IconButton>
          </Tooltip>

          {/* User Avatar */}
          <Tooltip title={user?.name || 'Account'}>
            <Avatar
              sx={{
                width: 40,
                height: 40,
                background: gradients.primary,
                fontSize: 14,
                fontWeight: 700,
                cursor: 'pointer',
                border: '2px solid',
                borderColor: isDark ? colors.neutral[700] : '#fff',
                boxShadow: '0 2px 8px rgba(99, 102, 241, 0.3)',
                transition: 'all 0.2s ease',
                '&:hover': {
                  transform: 'scale(1.05)',
                  boxShadow: '0 4px 12px rgba(99, 102, 241, 0.4)',
                },
              }}
            >
              {user?.name
                ?.split(' ')
                .map((n) => n[0])
                .join('')
                .toUpperCase()
                .slice(0, 2) || 'DC'}
            </Avatar>
          </Tooltip>
        </Stack>
      </Stack>
    </Box>
  );
}

export default Header;
