import React from 'react';
import { Box, Card, CardContent, Stack, Typography } from '@mui/material';
import { motion } from 'framer-motion';
import { gradients } from '../../theme';
import { useThemeMode } from '../../contexts/ThemeContext';

const SHORTCUTS = [
  { keys: 'Ctrl + N', action: 'New Patient' },
  { keys: 'Ctrl + Shift + A', action: 'New Appointment' },
  { keys: 'Ctrl + D', action: 'Go to Dashboard' },
  { keys: 'Ctrl + B', action: 'Go to Billing' },
  { keys: 'Ctrl + R', action: 'Go to Reports' },
  { keys: 'Ctrl + ,', action: 'Open Settings' },
  { keys: 'Escape', action: 'Close Dialog' },
];

const itemVariants = {
  hidden: { opacity: 0, y: 20 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.3 } },
};

export function ShortcutsCard() {
  const { mode } = useThemeMode();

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
                  background: gradients.secondary,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Typography sx={{ color: 'white', fontSize: 14, fontWeight: 700 }}>⌘</Typography>
              </Box>
              <Box>
                <Typography variant="subtitle1" fontWeight={700}>
                  Keyboard Shortcuts
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  Quick navigation and actions
                </Typography>
              </Box>
            </Stack>
          </Box>

          <Box sx={{ p: 2.5 }}>
            <Stack spacing={1}>
              {SHORTCUTS.map((shortcut) => (
                <Stack
                  key={shortcut.keys}
                  direction="row"
                  justifyContent="space-between"
                  alignItems="center"
                  sx={{ py: 0.75 }}
                >
                  <Typography variant="body2" color="text.secondary">
                    {shortcut.action}
                  </Typography>
                  <Stack direction="row" spacing={0.5}>
                    {shortcut.keys.split(' + ').map((key, idx) => (
                      <React.Fragment key={key}>
                        {idx > 0 && (
                          <Typography variant="caption" color="text.secondary">
                            +
                          </Typography>
                        )}
                        <Box
                          sx={{
                            px: 1,
                            py: 0.25,
                            bgcolor: mode === 'dark' ? 'rgba(255,255,255,0.1)' : 'action.hover',
                            borderRadius: 1,
                            border: '1px solid',
                            borderColor: mode === 'dark' ? 'rgba(255,255,255,0.2)' : 'divider',
                            fontSize: 11,
                            fontWeight: 600,
                            fontFamily: 'monospace',
                          }}
                        >
                          {key}
                        </Box>
                      </React.Fragment>
                    ))}
                  </Stack>
                </Stack>
              ))}
            </Stack>
          </Box>
        </CardContent>
      </Card>
    </motion.div>
  );
}

export default ShortcutsCard;
