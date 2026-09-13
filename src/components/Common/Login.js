import React, { useState } from 'react';
import {
  Checkbox,
  FormControlLabel,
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
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useClinicInfoContext } from '../../contexts/ClinicInfoContext';
import { gradients, colors } from '../../theme';

export default function Login() {
  const { login } = useAuth();
  const { clinicInfo } = useClinicInfoContext();
  const navigate = useNavigate();
  const location = useLocation();
  const sessionExpired = location.state?.expired === true;

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  // Keeps this one device signed in. Stores a revocable pass, never a password.
  const [staySignedIn, setStaySignedIn] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [capsLock, setCapsLock] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!username.trim() || !password) {
      setError('Please enter your username and password.');
      return;
    }
    setError('');
    setLoading(true);
    let result;
    try {
      result = await login(username.trim(), password, staySignedIn);
    } catch (e) {
      result = { success: false, error: e?.message || 'Could not sign in. Please try again.' };
    } finally {
      // Being unable to sign in is bad; being unable to sign in *and* left with
      // a button stuck on "Signing in…" gives you nothing to try next.
      setLoading(false);
    }
    if (result.success) {
      navigate('/', { replace: true });
    } else {
      setError(result.error || 'Login failed. Please try again.');
    }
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
        sx={{
          width: '100%',
          maxWidth: 400,
          borderRadius: 3,
          overflow: 'hidden',
        }}
      >
        {/* Header */}
        <Box
          sx={{
            background: gradients.primary,
            p: 4,
            textAlign: 'center',
          }}
        >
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
            <Typography sx={{ fontSize: 28, fontWeight: 800, color: 'white' }}>D</Typography>
          </Box>
          <Typography variant="h5" fontWeight={700} color="white">
            {clinicInfo?.name || clinicInfo?.clinicName || 'DentCare'}
          </Typography>
          <Typography variant="body2" sx={{ color: 'rgba(255,255,255,0.7)', mt: 0.5 }}>
            Sign in to continue
          </Typography>
        </Box>

        {/* Form */}
        <Box component="form" onSubmit={handleSubmit} sx={{ p: 4 }}>
          <Stack spacing={2.5}>
            {sessionExpired && !error && (
              <Alert severity="info" sx={{ borderRadius: 2 }}>
                Your session expired due to inactivity. Please sign in again.
              </Alert>
            )}
            {error && (
              <Alert severity="error" sx={{ borderRadius: 2 }}>
                {error}
              </Alert>
            )}

            <TextField
              fullWidth
              label="Username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              autoFocus
              disabled={loading}
            />

            <Box>
              <TextField
                fullWidth
                label="Password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onKeyUp={(e) => setCapsLock(e.getModifierState('CapsLock'))}
                autoComplete="current-password"
                disabled={loading}
                InputProps={{
                  endAdornment: (
                    <InputAdornment position="end">
                      <IconButton
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        onClick={() => setShowPassword((s) => !s)}
                        edge="end"
                        disabled={loading}
                      >
                        {showPassword ? <VisibilityOffIcon /> : <VisibilityIcon />}
                      </IconButton>
                    </InputAdornment>
                  ),
                }}
              />
              {capsLock && (
                <Stack direction="row" spacing={0.5} alignItems="center" sx={{ mt: 0.75, px: 0.5 }}>
                  <WarningAmberIcon sx={{ fontSize: 14, color: 'warning.dark' }} />
                  <Typography variant="caption" sx={{ color: 'warning.dark', fontWeight: 500 }}>
                    Caps Lock is on
                  </Typography>
                </Stack>
              )}
            </Box>

            <FormControlLabel
              control={
                <Checkbox
                  checked={staySignedIn}
                  onChange={(e) => setStaySignedIn(e.target.checked)}
                  disabled={loading}
                  size="small"
                />
              }
              label={
                <Box>
                  <Typography variant="body2">Stay signed in on this device</Typography>
                  <Typography variant="caption" color="text.secondary">
                    Skip this screen next time. Only use it on clinic devices.
                  </Typography>
                </Box>
              }
              sx={{ alignItems: 'flex-start', ml: 0 }}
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
                '&:hover': { background: colors.primary.dark },
              }}
            >
              {loading ? <CircularProgress size={22} color="inherit" /> : 'Sign In'}
            </Button>
          </Stack>
        </Box>
      </Paper>
    </Box>
  );
}
