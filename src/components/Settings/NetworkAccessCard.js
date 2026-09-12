import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Divider,
  IconButton,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import CheckIcon from '@mui/icons-material/Check';
import RefreshIcon from '@mui/icons-material/Refresh';
import WifiIcon from '@mui/icons-material/Wifi';
import LockOpenIcon from '@mui/icons-material/LockOpen';
import QRCode from 'qrcode';

/**
 * Where other devices on the clinic network reach this machine.
 *
 * The address was only ever written to the log at startup, so using DentCare
 * from reception's browser meant someone had to find it. It can also change
 * when the router hands out a new one, which breaks a bookmark that worked
 * yesterday — so this reads it live rather than storing it, and offers a
 * refresh for the moment someone suspects it has moved.
 *
 * The QR code is the point: an IP address and port is an awkward thing to
 * read out and a worse thing to type on a phone.
 */
function NetworkAccessCard() {
  const [info, setInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [qr, setQr] = useState({});
  const [copied, setCopied] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await window.electronAPI?.getNetworkInfo?.();
      setInfo(result || null);
      const codes = {};
      for (const { address } of result?.addresses || []) {
        const url = `http://${address}:${result.port}`;
        try {
          codes[address] = await QRCode.toDataURL(url, { width: 220, margin: 1 });
        } catch {
          // A missing QR is survivable; the address is written out beside it.
        }
      }
      setQr(codes);
    } catch {
      setInfo(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const copy = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(text);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      /* clipboard blocked; the address is on screen and selectable */
    }
  };

  if (loading) {
    return (
      <Stack alignItems="center" sx={{ py: 6 }}>
        <CircularProgress size={28} />
      </Stack>
    );
  }

  // Browser clients have no IPC, and are already looking at the thing this
  // panel explains how to reach.
  if (!window.electronAPI?.getNetworkInfo) {
    return (
      <Alert severity="info" sx={{ borderRadius: 2 }}>
        You are already using DentCare over the network. This panel shows the address to give other
        devices, and is available on the computer DentCare is installed on.
      </Alert>
    );
  }

  const addresses = info?.addresses || [];

  return (
    <Stack spacing={2.5}>
      <Box>
        <Stack direction="row" alignItems="center" spacing={1.5}>
          <WifiIcon color="primary" />
          <Typography variant="h6" fontWeight={700}>
            Network access
          </Typography>
          {info?.running ? (
            <Chip size="small" color="success" label="Running" />
          ) : (
            <Chip size="small" color="error" label="Not running" />
          )}
          <Box flex={1} />
          <Tooltip title="Check again — the address can change">
            <IconButton onClick={load} size="small">
              <RefreshIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        </Stack>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
          Other computers, tablets and phones on the clinic&apos;s network can use DentCare through
          a web browser. They need nothing installed — just this address. They still sign in with
          their own account.
        </Typography>
      </Box>

      {!info?.running && (
        <Alert severity="error" sx={{ borderRadius: 2 }}>
          The network server did not start, so other devices cannot connect
          {info?.error ? `: ${info.error}` : '.'} DentCare itself is unaffected on this computer.
        </Alert>
      )}

      {/* The one thing this screen has to say and did not: the trade-off was
          written down in a comment in server.js, where nobody choosing which
          network to use would ever read it. */}
      {info?.running && (
        <Alert severity="warning" icon={<LockOpenIcon />} sx={{ borderRadius: 2 }}>
          <Typography variant="body2" fontWeight={700} gutterBottom>
            Use this only on the clinic&apos;s own network
          </Typography>
          <Typography variant="body2" color="text.secondary">
            The connection is not encrypted. Anyone able to watch traffic on the same network could
            read sign-in details and patient records as they pass. That is acceptable on a private
            clinic network with its own password — it is not acceptable on a shared building
            network, or one with an open guest WiFi.
          </Typography>
        </Alert>
      )}

      {info?.running && addresses.length === 0 && (
        <Alert severity="warning" sx={{ borderRadius: 2 }}>
          This computer is not connected to a network, so there is no address to share. Connect it
          to the clinic&apos;s WiFi or cable, then press refresh.
        </Alert>
      )}

      {addresses.map(({ address, adapter }) => {
        const url = `http://${address}:${info.port}`;
        return (
          <Card key={address} variant="outlined" sx={{ borderRadius: 2 }}>
            <CardContent>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={3} alignItems="center">
                {qr[address] && (
                  <Box
                    component="img"
                    src={qr[address]}
                    alt={`QR code for ${url}`}
                    sx={{
                      width: 150,
                      height: 150,
                      borderRadius: 1,
                      // The code has to stay dark-on-light to scan, whatever
                      // the app's theme is doing.
                      bgcolor: '#fff',
                      p: 0.5,
                    }}
                  />
                )}
                <Stack spacing={1.5} flex={1} sx={{ width: '100%' }}>
                  <Typography variant="caption" color="text.secondary">
                    {adapter}
                  </Typography>
                  <Typography
                    variant="h5"
                    fontWeight={700}
                    sx={{ fontFamily: 'monospace', wordBreak: 'break-all' }}
                  >
                    {url}
                  </Typography>
                  <Stack direction="row" spacing={1}>
                    <Button
                      size="small"
                      variant="outlined"
                      startIcon={copied === url ? <CheckIcon /> : <ContentCopyIcon />}
                      onClick={() => copy(url)}
                      sx={{ textTransform: 'none' }}
                    >
                      {copied === url ? 'Copied' : 'Copy address'}
                    </Button>
                  </Stack>
                  <Typography variant="body2" color="text.secondary">
                    Scan the code with a phone camera, or type the address into a browser on another
                    computer.
                  </Typography>
                </Stack>
              </Stack>
            </CardContent>
          </Card>
        );
      })}

      {addresses.length > 1 && (
        <Alert severity="info" sx={{ borderRadius: 2 }}>
          This computer has more than one network connection. Use the one on the same network as the
          other devices — if a code does not work, try the next.
        </Alert>
      )}

      <Divider />

      <Box>
        <Typography variant="subtitle2" fontWeight={700} gutterBottom>
          If another device cannot connect
        </Typography>
        <Stack spacing={1} component="ul" sx={{ pl: 2.5, m: 0 }}>
          <Typography variant="body2" color="text.secondary" component="li">
            <strong>Windows may be blocking it.</strong> The first time DentCare runs, Windows asks
            whether to allow it on the network. If that was declined, allow DentCare for private
            networks in Windows Defender Firewall.
          </Typography>
          <Typography variant="body2" color="text.secondary" component="li">
            <strong>This computer has to be switched on</strong> and awake. The other devices are
            viewing what runs here.
          </Typography>
          <Typography variant="body2" color="text.secondary" component="li">
            <strong>The address can change</strong> when the router restarts. Press refresh above to
            see the current one. Asking whoever set up the router to reserve a fixed address for
            this computer stops it moving.
          </Typography>
          <Typography variant="body2" color="text.secondary" component="li">
            <strong>Everyone must be on the clinic&apos;s own network.</strong> This does not work
            from home or over mobile data, which is deliberate — it is not exposed to the internet.
          </Typography>
        </Stack>
      </Box>
    </Stack>
  );
}

export default NetworkAccessCard;
