import React from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Divider,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  Typography,
} from '@mui/material';
import BackupIcon from '@mui/icons-material/Backup';
import RestoreIcon from '@mui/icons-material/Restore';
import StorageIcon from '@mui/icons-material/Storage';
import NotificationsIcon from '@mui/icons-material/Notifications';
import { motion } from 'framer-motion';
import { format, parseISO } from 'date-fns';
import { gradients } from '../../theme';
import { useBackupManagement } from '../../hooks';

interface BackupCardProps {
  onMessage?: (message: { type: 'success' | 'error' | 'warning' | 'info'; text: string }) => void;
}

const REMINDER_OPTIONS = [
  { value: 0, label: 'Never' },
  { value: 1, label: 'Daily' },
  { value: 7, label: 'Weekly' },
  { value: 14, label: 'Every 2 weeks' },
  { value: 30, label: 'Monthly' },
];

const itemVariants = {
  hidden: { opacity: 0, y: 20 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.3 } },
};

export function BackupCard({ onMessage }: BackupCardProps) {
  const {
    fileInputRef,
    backupReminderDays,
    lastBackup,
    lastRestore,
    handleBackup,
    handleRestoreClick,
    handleFileSelect,
    handleBackupReminderChange,
  } = useBackupManagement();

  const onBackupClick = async () => {
    const result = await handleBackup();
    onMessage?.(result);
  };

  const onFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const result = await handleFileSelect(event);
    if (result) {
      onMessage?.(result);
    }
  };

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
                <StorageIcon sx={{ color: 'white', fontSize: 18 }} />
              </Box>
              <Box>
                <Typography variant="subtitle1" fontWeight={700}>
                  Data Backup
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  Export and restore your data
                </Typography>
              </Box>
            </Stack>
          </Box>

          <Box sx={{ p: 2.5 }}>
            <Stack spacing={1.5} sx={{ mb: 2 }}>
              {lastBackup && (
                <Alert severity="info" sx={{ borderRadius: 2, py: 0.5 }} icon={false}>
                  <Typography variant="body2">
                    <strong>Last backup:</strong>{' '}
                    {format(parseISO(lastBackup), 'MMM d, yyyy h:mm a')}
                  </Typography>
                </Alert>
              )}
              {lastRestore && (
                <Alert severity="success" sx={{ borderRadius: 2, py: 0.5 }} icon={false}>
                  <Typography variant="body2">
                    <strong>Last restore:</strong>{' '}
                    {format(parseISO(lastRestore), 'MMM d, yyyy h:mm a')}
                  </Typography>
                </Alert>
              )}
            </Stack>

            <Stack spacing={2}>
              <Button
                variant="contained"
                startIcon={<BackupIcon />}
                onClick={onBackupClick}
                fullWidth
                sx={{
                  background: gradients.secondary,
                  '&:hover': { background: gradients.secondary },
                }}
              >
                Download Backup
              </Button>

              <Divider sx={{ '&::before, &::after': { borderColor: 'divider' } }}>
                <Typography variant="caption" color="text.secondary">
                  or
                </Typography>
              </Divider>

              <Button
                variant="outlined"
                startIcon={<RestoreIcon />}
                onClick={handleRestoreClick}
                fullWidth
              >
                Restore from Backup
              </Button>
              <input
                ref={fileInputRef as React.RefObject<HTMLInputElement>}
                type="file"
                accept=".json"
                hidden
                onChange={onFileChange}
              />

              <Divider sx={{ my: 2 }} />

              <Stack direction="row" spacing={2} alignItems="center">
                <NotificationsIcon sx={{ color: 'text.secondary', fontSize: 20 }} />
                <FormControl size="small" sx={{ minWidth: 160 }}>
                  <InputLabel>Remind me</InputLabel>
                  <Select
                    value={backupReminderDays}
                    label="Remind me"
                    onChange={(e) => handleBackupReminderChange(e.target.value as number)}
                  >
                    {REMINDER_OPTIONS.map((option) => (
                      <MenuItem key={option.value} value={option.value}>
                        {option.label}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Stack>

              <Typography
                variant="caption"
                color="text.secondary"
                sx={{ lineHeight: 1.5, mt: 2, display: 'block' }}
              >
                Backup includes all patients, appointments, billing records, treatment plans,
                prescriptions, and dental charts.
              </Typography>
            </Stack>
          </Box>
        </CardContent>
      </Card>
    </motion.div>
  );
}

export default BackupCard;
