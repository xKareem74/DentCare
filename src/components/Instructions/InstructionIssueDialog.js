import React, { useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Grid,
  IconButton,
  Paper,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import PrintIcon from '@mui/icons-material/Print';
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdf';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import { INSTRUCTION_TEMPLATES, TEMPLATE_ICONS } from '../../data/instructionTemplates';
import { shareToWhatsApp } from '../../utils/pdfUtils';
import { toWhatsAppNumber, isInternationalNumber } from '../../utils/appointmentMessages';
import { printInstruction, downloadInstructionPDF, buildWhatsAppMessage } from './InstructionPrint';

export default function InstructionIssueDialog({
  open,
  onClose,
  patient,
  clinicInfo,
  suggestedTemplateId,
  onIssued,
}) {
  const [step, setStep] = useState(1); // 1 = select template, 2 = customise
  const [selectedTemplate, setSelectedTemplate] = useState(null);
  const [language, setLanguage] = useState('both');
  const [siteNote, setSiteNote] = useState('');
  const [customNote, setCustomNote] = useState('');
  const [whatsappPhone, setWhatsappPhone] = useState('');
  const [distributing, setDistributing] = useState(false);
  const [alert, setAlert] = useState(null); // { severity, message }

  const handleClose = () => {
    setStep(1);
    setSelectedTemplate(null);
    setLanguage('both');
    setSiteNote('');
    setCustomNote('');
    setWhatsappPhone('');
    setAlert(null);
    onClose();
  };

  const handleSelectTemplate = (tpl) => {
    setSelectedTemplate(tpl);
    setStep(2);
    setAlert(null);
    // Pre-fill phone from patient record when entering step 2
    setWhatsappPhone(patient?.phone || '');
  };

  const getOptions = () => ({
    siteNote: siteNote.trim() || undefined,
    customNote: customNote.trim() || undefined,
  });

  // Build a combined saved note that includes the site note prefix so re-prints work
  const buildSavedNote = () => {
    const parts = [];
    if (siteNote.trim()) parts.push(`[Site: ${siteNote.trim()}]`);
    if (customNote.trim()) parts.push(customNote.trim());
    return parts.join('\n') || null;
  };

  const handlePrint = () => {
    printInstruction(patient, selectedTemplate, language, clinicInfo, getOptions());
    setAlert({ severity: 'success', message: 'Print dialog opened.' });
  };

  const handleDownloadPDF = async () => {
    setDistributing(true);
    try {
      await downloadInstructionPDF(patient, selectedTemplate, language, clinicInfo, getOptions());
      setAlert({ severity: 'success', message: 'PDF downloaded successfully.' });
    } catch {
      setAlert({ severity: 'error', message: 'Failed to generate PDF. Please try again.' });
    } finally {
      setDistributing(false);
    }
  };

  // A patient number is stored the local way — "01550002530" — so it needs the
  // clinic's country code before wa.me can find the chat. This used to strip
  // the number to digits and send it as-is, which opened an empty chat while
  // reporting success.
  const whatsappDigits = toWhatsAppNumber(whatsappPhone, clinicInfo?.countryCode);
  const whatsappDialable = isInternationalNumber(whatsappDigits);

  const handleWhatsApp = () => {
    const message = buildWhatsAppMessage(patient, selectedTemplate, language, clinicInfo);
    shareToWhatsApp(message, whatsappDigits);
    setAlert({
      severity: 'success',
      message: `WhatsApp opened with the message pre-filled for +${whatsappDigits}.`,
    });
  };

  const handleIssueAndRecord = () => {
    if (onIssued) {
      onIssued({
        template_id: selectedTemplate.id,
        template_name: selectedTemplate.name,
        template_name_ar: selectedTemplate.nameAr,
        language,
        custom_note: buildSavedNote(),
      });
    }
    handleClose();
  };

  return (
    <Dialog open={open} onClose={handleClose} maxWidth="md" fullWidth>
      <DialogTitle sx={{ pb: 1 }}>
        <Stack direction="row" justifyContent="space-between" alignItems="center">
          <Stack direction="row" spacing={1} alignItems="center">
            {step === 2 && (
              <IconButton size="small" onClick={() => setStep(1)} sx={{ mr: 0.5 }}>
                <ArrowBackIcon fontSize="small" />
              </IconButton>
            )}
            <Box>
              <Typography variant="h6" fontWeight={700}>
                {step === 1 ? 'Issue Patient Instructions' : `${selectedTemplate?.name}`}
              </Typography>
              <Typography variant="body2" color="text.secondary" fontSize={12}>
                {step === 1
                  ? 'Select the type of instructions to issue'
                  : `${selectedTemplate?.nameAr} — choose language and distribute`}
              </Typography>
            </Box>
          </Stack>
          <IconButton onClick={handleClose} size="small">
            <CloseIcon />
          </IconButton>
        </Stack>
      </DialogTitle>

      <DialogContent dividers sx={{ pt: 2 }}>
        {/* ── STEP 1: Template grid ── */}
        {step === 1 && (
          <Grid container spacing={1.5}>
            {INSTRUCTION_TEMPLATES.map((tpl) => {
              const isSuggested = tpl.id === suggestedTemplateId;
              return (
                <Grid size={{ xs: 12, sm: 6, md: 4 }} key={tpl.id}>
                  <Paper
                    onClick={() => handleSelectTemplate(tpl)}
                    elevation={0}
                    sx={{
                      p: 2,
                      borderRadius: 2.5,
                      border: `2px solid ${isSuggested ? tpl.color : 'divider'}`,
                      cursor: 'pointer',
                      transition: 'all 0.15s',
                      bgcolor: isSuggested ? `${tpl.color}08` : 'white',
                      position: 'relative',
                      '&:hover': {
                        borderColor: tpl.color,
                        bgcolor: `${tpl.color}08`,
                        transform: 'translateY(-2px)',
                        boxShadow: `0 4px 16px ${tpl.color}25`,
                      },
                    }}
                  >
                    {isSuggested && (
                      <Chip
                        label="Suggested"
                        size="small"
                        sx={{
                          position: 'absolute',
                          top: 8,
                          right: 8,
                          height: 18,
                          fontSize: 9,
                          fontWeight: 700,
                          bgcolor: tpl.color,
                          color: 'white',
                        }}
                      />
                    )}
                    <Typography fontSize={28} lineHeight={1} sx={{ mb: 1 }}>
                      {TEMPLATE_ICONS[tpl.id] || '📄'}
                    </Typography>
                    <Typography variant="body2" fontWeight={700} lineHeight={1.3}>
                      {tpl.name}
                    </Typography>
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      sx={{
                        fontFamily: "'Tahoma','Arial Unicode MS',sans-serif",
                        display: 'block',
                        mt: 0.5,
                      }}
                    >
                      {tpl.nameAr}
                    </Typography>
                    <Box
                      sx={{
                        mt: 1.5,
                        height: 3,
                        borderRadius: 2,
                        bgcolor: tpl.color,
                        opacity: 0.6,
                        width: 32,
                      }}
                    />
                  </Paper>
                </Grid>
              );
            })}
          </Grid>
        )}

        {/* ── STEP 2: Customise & distribute ── */}
        {step === 2 && selectedTemplate && (
          <Stack spacing={2.5}>
            {/* Language selector */}
            <Box>
              <Typography
                variant="caption"
                fontWeight={700}
                color="text.secondary"
                sx={{ textTransform: 'uppercase', letterSpacing: 0.5, mb: 1, display: 'block' }}
              >
                Language / اللغة
              </Typography>
              <ToggleButtonGroup
                value={language}
                exclusive
                onChange={(_, val) => {
                  if (val) setLanguage(val);
                }}
                size="small"
              >
                <ToggleButton value="en" sx={{ px: 2.5, fontWeight: 600 }}>
                  🇬🇧 English
                </ToggleButton>
                <ToggleButton
                  value="ar"
                  sx={{ px: 2.5, fontWeight: 600, fontFamily: "'Tahoma',sans-serif" }}
                >
                  🇸🇦 عربي
                </ToggleButton>
                <ToggleButton value="both" sx={{ px: 2.5, fontWeight: 600 }}>
                  📄 Both / كلاهما
                </ToggleButton>
              </ToggleButtonGroup>
            </Box>

            {/* Site note */}
            <TextField
              label="Treatment Site / Tooth (optional)"
              placeholder="e.g. Upper right wisdom tooth / ضرس العقل العلوي الأيمن"
              value={siteNote}
              onChange={(e) => setSiteNote(e.target.value)}
              size="small"
              fullWidth
            />

            {/* Custom note */}
            <TextField
              label="Additional Note (optional)"
              placeholder="Any personalised instructions for this patient..."
              value={customNote}
              onChange={(e) => setCustomNote(e.target.value)}
              size="small"
              fullWidth
              multiline
              rows={2}
            />

            {/* Distribution actions */}
            <Box>
              <Typography
                variant="caption"
                fontWeight={700}
                color="text.secondary"
                sx={{ textTransform: 'uppercase', letterSpacing: 0.5, mb: 1.5, display: 'block' }}
              >
                Distribute
              </Typography>
              <Stack spacing={1.5}>
                <Stack direction="row" spacing={1.5} flexWrap="wrap" useFlexGap>
                  <Tooltip title="Open system print dialog">
                    <Button
                      variant="outlined"
                      startIcon={<PrintIcon />}
                      onClick={handlePrint}
                      sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600 }}
                    >
                      Print
                    </Button>
                  </Tooltip>
                  <Tooltip title="Download as PDF file">
                    <Button
                      variant="outlined"
                      color="error"
                      startIcon={<PictureAsPdfIcon />}
                      onClick={handleDownloadPDF}
                      disabled={distributing}
                      sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600 }}
                    >
                      {distributing ? 'Generating…' : 'Download PDF'}
                    </Button>
                  </Tooltip>
                </Stack>
                {/* WhatsApp row: phone field + send button together */}
                <Stack direction="row" spacing={1} alignItems="center">
                  <TextField
                    size="small"
                    label="WhatsApp Number"
                    placeholder="+9715XXXXXXXX"
                    value={whatsappPhone}
                    onChange={(e) => setWhatsappPhone(e.target.value)}
                    sx={{ flex: 1 }}
                    error={Boolean(whatsappPhone.trim()) && !whatsappDialable}
                    helperText={
                      !whatsappPhone.trim()
                        ? ' '
                        : whatsappDialable
                          ? `Opens the chat for +${whatsappDigits}.`
                          : 'Not an international number — set the clinic country code in Settings → General.'
                    }
                    InputProps={{
                      startAdornment: (
                        <Box component="span" sx={{ color: '#25D366', mr: 0.5, fontSize: 16 }}>
                          <WhatsAppIcon
                            sx={{ fontSize: 16, verticalAlign: 'middle', color: '#25D366' }}
                          />
                        </Box>
                      ),
                    }}
                  />
                  <Button
                    variant="contained"
                    startIcon={<WhatsAppIcon />}
                    onClick={handleWhatsApp}
                    disabled={!whatsappDialable}
                    sx={{
                      borderRadius: 2,
                      textTransform: 'none',
                      fontWeight: 600,
                      flexShrink: 0,
                      bgcolor: '#25D366',
                      '&:hover': { bgcolor: '#128C7E' },
                      '&.Mui-disabled': { bgcolor: 'divider' },
                    }}
                  >
                    Send via WhatsApp
                  </Button>
                </Stack>
              </Stack>
            </Box>

            {alert && (
              <Alert
                severity={alert.severity}
                onClose={() => setAlert(null)}
                sx={{ borderRadius: 2 }}
              >
                {alert.message}
              </Alert>
            )}

            {/* Preview summary */}
            <Box
              sx={{
                p: 2,
                borderRadius: 2,
                border: `1px solid ${selectedTemplate.color}30`,
                bgcolor: `${selectedTemplate.color}06`,
              }}
            >
              <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }}>
                <Typography fontSize={20}>{TEMPLATE_ICONS[selectedTemplate.id] || '📄'}</Typography>
                <Box>
                  <Typography variant="body2" fontWeight={700}>
                    {selectedTemplate.name}
                  </Typography>
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{ fontFamily: "'Tahoma',sans-serif" }}
                  >
                    {selectedTemplate.nameAr}
                  </Typography>
                </Box>
              </Stack>
              <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                {selectedTemplate.sections.map((sec) => (
                  <Chip
                    key={sec.title}
                    label={language === 'ar' ? sec.titleAr : sec.title}
                    size="small"
                    sx={{
                      height: 20,
                      fontSize: 10,
                      fontFamily: language === 'ar' ? "'Tahoma',sans-serif" : undefined,
                    }}
                  />
                ))}
              </Stack>
            </Box>
          </Stack>
        )}
      </DialogContent>

      {step === 2 && (
        <DialogActions sx={{ p: 2, justifyContent: 'space-between' }}>
          <Button
            onClick={() => setStep(1)}
            startIcon={<ArrowBackIcon />}
            sx={{ textTransform: 'none' }}
          >
            Back
          </Button>
          <Button
            variant="contained"
            startIcon={<CheckCircleIcon />}
            onClick={handleIssueAndRecord}
            sx={{ textTransform: 'none', fontWeight: 700, borderRadius: 2 }}
          >
            Record as Issued
          </Button>
        </DialogActions>
      )}
    </Dialog>
  );
}
