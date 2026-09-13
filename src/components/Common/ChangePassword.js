import React, { useState } from 'react';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  IconButton,
  InputAdornment,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import VisibilityIcon from '@mui/icons-material/Visibility';
import VisibilityOffIcon from '@mui/icons-material/VisibilityOff';
import LockResetIcon from '@mui/icons-material/LockReset';
import { useAuth } from '../../contexts/AuthContext';
import { gradients } from '../../theme';

const MIN_LENGTH = 8;

export default function ChangePassword() {
  const { changePassword, user } = useAuth();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!currentPassword || !newPassword || !confirmPassword) {
      setError('All fields are required.');
      return;
    }
    if (newPassword.length < MIN_LENGTH) {
      setError(`New password must be at least ${MIN_LENGTH} characters.`);
      return;
    }
    if (newPassword === currentPassword) {
      setError('New password must be different from the current password.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    let result;
    try {
      result = await changePassword(currentPassword, newPassword);
    } catch (e) {
      result = { success: false, error: e?.message || 'Could not change the password.' };
    } finally {
      // This screen is the only way past a forced password change, so a button
      // stuck on "Saving…" here locks the user out of the app entirely.
      setLoading(false);
    }

    if (!result.success) {
      setError(result.error || 'Failed to change password. Please try again.');
    }
    // On success, PrivateRoute will unmount this component automatically
    // because currentUser.must_change_password becomes 0.
  };

  return (
    <Box
      sx={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: '#1E293B',
        p: 2,
      }}
    >
      <Paper
        elevation={24}
        sx={{ width: '100%', maxWidth: 420, borderRadius: 3, overflow: 'hidden' }}
      >
        {/* Header */}
        <Box sx={{ background: gradients.primary, p: 4, textAlign: 'center' }}>
          <Box
            sx={{
              width: 56,
              height: 56,
              borderRadius: 2,
              background: 'rgba(255,255,255,0.2)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              mx: 'auto',
              mb: 2,
            }}
          >
            <LockResetIcon sx={{ fontSize: 28, color: 'white' }} />
          </Box>
          <Typography variant="h6" fontWeight={700} color="white">
            Change Your Password
          </Typography>
          <Typography variant="body2" sx={{ color: 'rgba(255,255,255,0.7)', mt: 0.5 }}>
            You must set a new password before continuing.
          </Typography>
          {user?.username && (
            <Typography
              variant="caption"
              sx={{ color: 'rgba(255,255,255,0.5)', mt: 0.5, display: 'block' }}
            >
              Signed in as <strong>{user.username}</strong>
            </Typography>
          )}
        </Box>

        {/* Form */}
        <Box component="form" onSubmit={handleSubmit} sx={{ p: 4 }}>
          <Stack spacing={2.5}>
            {error && (
              <Alert severity="error" sx={{ borderRadius: 2 }}>
                {error}
              </Alert>
            )}

            <TextField
              fullWidth
              label="Current Password"
              type={showCurrent ? 'text' : 'password'}
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              autoComplete="current-password"
              autoFocus
              disabled={loading}
              InputProps={{
                endAdornment: (
                  <InputAdornment position="end">
                    <IconButton
                      aria-label={showCurrent ? 'Hide current password' : 'Show current password'}
                      onClick={() => setShowCurrent((s) => !s)}
                      edge="end"
                      disabled={loading}
                    >
                      {showCurrent ? <VisibilityOffIcon /> : <VisibilityIcon />}
                    </IconButton>
                  </InputAdornment>
                ),
              }}
            />

            <TextField
              fullWidth
              label="New Password"
              type={showNew ? 'text' : 'password'}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              autoComplete="new-password"
              disabled={loading}
              helperText={`Minimum ${MIN_LENGTH} characters`}
              InputProps={{
                endAdornment: (
                  <InputAdornment position="end">
                    <IconButton
                      onClick={() => setShowNew((s) => !s)}
                      edge="end"
                      disabled={loading}
                      aria-label={showNew ? 'Hide new password' : 'Show new password'}
                    >
                      {showNew ? <VisibilityOffIcon /> : <VisibilityIcon />}
                    </IconButton>
                  </InputAdornment>
                ),
              }}
            />

            <TextField
              fullWidth
              label="Confirm New Password"
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              autoComplete="new-password"
              disabled={loading}
            />

            <Button
              type="submit"
              variant="contained"
              fullWidth
              size="large"
              disabled={loading}
              sx={{
                background: gradients.primary,
                borderRadius: 2,
                py: 1.5,
                fontWeight: 600,
                fontSize: 15,
              }}
            >
              {loading ? <CircularProgress size={22} color="inherit" /> : 'Set New Password'}
            </Button>
          </Stack>
        </Box>
      </Paper>
    </Box>
  );
}
