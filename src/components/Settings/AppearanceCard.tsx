import React from 'react';
import { Box, Card, CardContent, Stack, Switch, Typography } from '@mui/material';
import DarkModeIcon from '@mui/icons-material/DarkMode';
import LightModeIcon from '@mui/icons-material/LightMode';
import PaletteIcon from '@mui/icons-material/Palette';
import SpeedIcon from '@mui/icons-material/Speed';
import { motion } from 'framer-motion';
import { gradients } from '../../theme';
import { useThemeMode } from '../../contexts/ThemeContext';
import { useReducedMotionSetting } from '../../hooks/useReducedMotionSetting';

const itemVariants = {
  hidden: { opacity: 0, y: 20 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.3 } },
};

export function AppearanceCard() {
  const { mode, toggleTheme } = useThemeMode();
  const { reduced, followingSystem, setReduced } = useReducedMotionSetting();

  return (
    <motion.div variants={itemVariants}>
      <Card sx={{ borderRadius: 3, height: '100%' }}>
        <CardContent sx={{ p: 0 }}>
          <Box sx={{ p: 2.5, borderBottom: '1px solid', borderColor: 'divider' }}>
            <Stack direction="row" spacing={1.5} alignItems="center">
              <Box
                sx={{
                  width: 36,
                  height: 36,
                  borderRadius: 2,
                  background: gradients.accent,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <PaletteIcon sx={{ color: 'white', fontSize: 18 }} />
              </Box>
              <Box>
                <Typography variant="subtitle1" fontWeight={700}>
                  Appearance
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  Customize the look and feel
                </Typography>
              </Box>
            </Stack>
          </Box>

          <Box sx={{ p: 2.5 }}>
            <Stack spacing={2}>
              <Stack
                direction="row"
                justifyContent="space-between"
                alignItems="center"
                sx={{
                  p: 2,
                  bgcolor: mode === 'dark' ? 'rgba(139, 92, 246, 0.1)' : 'action.hover',
                  borderRadius: 2,
                  border: '1px solid',
                  borderColor: mode === 'dark' ? 'rgba(139, 92, 246, 0.3)' : 'divider',
                }}
              >
                <Stack direction="row" spacing={2} alignItems="center">
                  <Box
                    sx={{
                      width: 40,
                      height: 40,
                      borderRadius: 2,
                      bgcolor: mode === 'dark' ? 'text.primary' : 'action.hover',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {mode === 'dark' ? (
                      <DarkModeIcon sx={{ color: 'primary.main' }} />
                    ) : (
                      <LightModeIcon sx={{ color: 'warning.main' }} />
                    )}
                  </Box>
                  <Box>
                    <Typography variant="subtitle2" fontWeight={600}>
                      Dark Mode
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {mode === 'dark'
                        ? 'Currently using dark theme'
                        : 'Currently using light theme'}
                    </Typography>
                  </Box>
                </Stack>
                <Switch checked={mode === 'dark'} onChange={toggleTheme} color="secondary" />
              </Stack>

              {/* Set on the device that is struggling, not clinic-wide: the
                  desk machine keeps its animations while an old tablet on the
                  wifi turns them off. */}
              <Stack
                direction="row"
                justifyContent="space-between"
                alignItems="center"
                sx={{
                  p: 2,
                  bgcolor: 'action.hover',
                  borderRadius: 2,
                  border: '1px solid',
                  borderColor: 'divider',
                }}
              >
                <Stack direction="row" spacing={2} alignItems="center">
                  <Box
                    sx={{
                      width: 40,
                      height: 40,
                      borderRadius: 2,
                      bgcolor: 'action.hover',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <SpeedIcon sx={{ color: reduced ? 'success.main' : 'text.disabled' }} />
                  </Box>
                  <Box>
                    <Typography variant="subtitle2" fontWeight={600}>
                      Reduce animations
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {followingSystem
                        ? 'Following this device’s own setting'
                        : 'Faster on older phones and tablets. This device only.'}
                    </Typography>
                  </Box>
                </Stack>
                <Switch
                  checked={reduced}
                  onChange={(event) => setReduced(event.target.checked)}
                  color="secondary"
                />
              </Stack>

              <Typography variant="caption" color="text.secondary">
                Both settings are saved on this device and applied on your next visit.
              </Typography>
            </Stack>
          </Box>
        </CardContent>
      </Card>
    </motion.div>
  );
}

export default AppearanceCard;
