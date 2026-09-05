import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import CheckIcon from '@mui/icons-material/Check';
import { shareToWhatsApp } from '../../utils/pdfUtils';
import {
  buildAppointmentReminder,
  toWhatsAppNumber,
  isInternationalNumber,
} from '../../utils/appointmentMessages';
import { useClinicInfoContext } from '../../contexts/ClinicInfoContext';

/**
 * Send an appointment reminder over WhatsApp.
 *
 * The app has no WhatsApp Business account behind it, so it cannot send on
 * anyone's behalf. What it does is hand WhatsApp a written message and the
 * right conversation; the person at the desk presses send. The dialog says
 * that plainly rather than implying the reminder has gone.
 *
 * The number is editable and pre-filled, because turning a locally-stored
 * "0100 123 4567" into the international form wa.me needs is guesswork the app
 * should not do behind someone's back.
 */
function RemindDialog({ open, onClose, appointment, patient, onSent }) {
  const { clinicInfo } = useClinicInfoContext();
  const [language, setLanguage] = useState('en');
  const [phone, setPhone] = useState('');
  const [message, setMessage] = useState('');
  const [copied, setCopied] = useState(false);
  // The message is editable, but re-picking a language should give a fresh
  // one rather than silently keeping an old draft.
  const [edited, setEdited] = useState(false);

  const generated = useMemo(
    () => buildAppointmentReminder({ appointment, patient, clinicInfo, language }),
    [appointment, patient, clinicInfo, language]
  );

  useEffect(() => {
    if (!open) return;
    setPhone(patient?.phone || '');
    setEdited(false);
    setCopied(false);
  }, [open, patient]);

  useEffect(() => {
    if (!edited) setMessage(generated);
  }, [generated, edited]);

  const digits = toWhatsAppNumber(phone, clinicInfo?.countryCode);
  const dialable = isInternationalNumber(digits);

  const handleSend = () => {
    shareToWhatsApp(message, digits);
    onSent?.();
    onClose?.();
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked; the text is on screen and selectable */
    }
  };

  const patientName = `${patient?.first_name || ''} ${patient?.last_name || ''}`.trim();

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle component="div" sx={{ pb: 1 }}>
        <Stack direction="row" spacing={1} alignItems="center">
          <WhatsAppIcon sx={{ color: '#25D366' }} />
          <Box>
            <Typography variant="h6" sx={{ fontWeight: 700, lineHeight: 1.2 }}>
              Send a reminder
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {patientName}
            </Typography>
          </Box>
        </Stack>
      </DialogTitle>

      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <Alert severity="info" sx={{ borderRadius: 2 }}>
            This opens WhatsApp with the message ready. You still press send there — nothing is sent
            from this app.
          </Alert>

          <ToggleButtonGroup
            size="small"
            exclusive
            value={language}
            onChange={(event, value) => {
              if (!value) return;
              setLanguage(value);
              setEdited(false);
            }}
          >
            <ToggleButton value="en" sx={{ textTransform: 'none' }}>
              English
            </ToggleButton>
            <ToggleButton value="ar" sx={{ textTransform: 'none' }}>
              العربية
            </ToggleButton>
            <ToggleButton value="both" sx={{ textTransform: 'none' }}>
              Both
            </ToggleButton>
          </ToggleButtonGroup>

          <TextField
            label="WhatsApp number"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            size="small"
            fullWidth
            error={Boolean(digits) && !dialable}
            helperText={
              !digits
                ? 'Enter the number including its country code.'
                : dialable
                  ? `WhatsApp will open the chat for +${digits}. Check the country code is right.`
                  : 'This is not an international number, so WhatsApp would open an empty chat. ' +
                    'Set the clinic country code in Settings → General (20 for Egypt), or type ' +
                    'the full number here.'
            }
          />

          <TextField
            label="Message"
            value={message}
            onChange={(event) => {
              setMessage(event.target.value);
              setEdited(true);
            }}
            multiline
            minRows={8}
            fullWidth
            size="small"
          />
        </Stack>
      </DialogContent>

      <DialogActions sx={{ px: 3, pb: 2, justifyContent: 'space-between' }}>
        <Tooltip title="Copy the message to paste somewhere else">
          <Button
            onClick={handleCopy}
            startIcon={copied ? <CheckIcon /> : <ContentCopyIcon />}
            sx={{ textTransform: 'none' }}
          >
            {copied ? 'Copied' : 'Copy'}
          </Button>
        </Tooltip>
        <Stack direction="row" spacing={1}>
          <Button onClick={onClose} sx={{ textTransform: 'none' }}>
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={handleSend}
            disabled={!dialable || !message.trim()}
            startIcon={<WhatsAppIcon />}
            sx={{ textTransform: 'none', bgcolor: '#25D366', '&:hover': { bgcolor: '#1da851' } }}
          >
            Open WhatsApp
          </Button>
        </Stack>
      </DialogActions>
    </Dialog>
  );
}

export default RemindDialog;
