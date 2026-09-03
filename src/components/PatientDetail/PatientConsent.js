import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  MenuItem,
  Paper,
  Snackbar,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import AddIcon from '@mui/icons-material/Add';
import PrintIcon from '@mui/icons-material/Print';
import DeleteIcon from '@mui/icons-material/Delete';
import GestureIcon from '@mui/icons-material/Gesture';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import { format, parseISO, isValid } from 'date-fns';
import { motion } from 'framer-motion';
import SignaturePad from '../Common/SignaturePad';
import EmptyState from '../Common/EmptyState';
import ConfirmDialog from '../Common/ConfirmDialog';
import { CONSENT_TEMPLATES, templateByKey } from '../../data/consentTemplates';
import { printHtml } from '../../utils/printHtml';
import { useClinicInfoContext } from '../../contexts/ClinicInfoContext';
import { useAuth } from '../../contexts/AuthContext';
import {
  addConsentFormAsync,
  deleteConsentFormAsync,
  getConsentFormsAsync,
} from '../../services/database';

/**
 * Signed consent, kept with the patient record.
 *
 * The wording is editable before signing and is stored alongside the
 * signature rather than referenced by template id, because the form has to
 * still say what this patient agreed to years from now, after the template
 * has been edited.
 *
 * A signed form is never editable afterwards — the database refuses it too,
 * not just this screen.
 */

const escapeHtml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const prettyDate = (value) => {
  if (!value) return '';
  const date = parseISO(value);
  return isValid(date) ? format(date, 'd MMM yyyy, HH:mm') : value;
};

function PatientConsent({ patientId, patientName, patient }) {
  const theme = useTheme();
  const { clinicInfo } = useClinicInfoContext();
  const { hasPermission } = useAuth();
  const [forms, setForms] = useState([]);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' });
  const signatureRef = useRef(null);

  const [language, setLanguage] = useState('en');
  const [templateKey, setTemplateKey] = useState(CONSENT_TEMPLATES[0].key);
  const [form, setForm] = useState({
    title: '',
    body: '',
    procedure_name: '',
    tooth_numbers: '',
    signed_name: '',
    witness_name: '',
    signature: null,
  });
  // Editing the wording by hand must survive a re-render; only switching
  // template or language should replace it.
  const [bodyEdited, setBodyEdited] = useState(false);

  const load = useCallback(async () => {
    setForms((await getConsentFormsAsync(patientId)) || []);
  }, [patientId]);

  useEffect(() => {
    load();
  }, [load]);

  const applyTemplate = useCallback((key, lang) => {
    const template = templateByKey(key);
    if (!template) return;
    setForm((f) => ({
      ...f,
      title: lang === 'ar' ? template.titleAr : template.title,
      body: lang === 'ar' ? template.ar : template.en,
    }));
    setBodyEdited(false);
  }, []);

  const openNew = () => {
    setForm({
      title: '',
      body: '',
      procedure_name: '',
      tooth_numbers: '',
      signed_name: patientName || '',
      witness_name: '',
      signature: null,
    });
    setTemplateKey(CONSENT_TEMPLATES[0].key);
    setLanguage('en');
    applyTemplate(CONSENT_TEMPLATES[0].key, 'en');
    setOpen(true);
  };

  const handleSave = async () => {
    if (!form.signature) {
      setSnackbar({ open: true, severity: 'error', message: 'The form needs a signature.' });
      return;
    }
    if (!form.signed_name.trim()) {
      setSnackbar({ open: true, severity: 'error', message: 'Enter who signed the form.' });
      return;
    }
    setSaving(true);
    try {
      await addConsentFormAsync({
        patient_id: patientId,
        template_key: templateKey,
        title: form.title,
        body: form.body,
        procedure_name: form.procedure_name || null,
        tooth_numbers: form.tooth_numbers || null,
        signed_name: form.signed_name.trim(),
        witness_name: form.witness_name.trim() || null,
        signature: form.signature,
        signed_at: new Date().toISOString(),
      });
      setOpen(false);
      load();
      setSnackbar({ open: true, severity: 'success', message: 'Consent form saved' });
    } catch {
      setSnackbar({ open: true, severity: 'error', message: 'Could not save the consent form' });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    const target = deleteTarget;
    setDeleteTarget(null);
    if (!target) return;
    try {
      await deleteConsentFormAsync(target.id);
      load();
      setSnackbar({ open: true, severity: 'success', message: 'Consent form deleted' });
    } catch {
      setSnackbar({ open: true, severity: 'error', message: 'Could not delete the form' });
    }
  };

  const handlePrint = async (record) => {
    const clinic = clinicInfo?.clinicName || clinicInfo?.name || 'DentCare';
    const isArabic = /[؀-ۿ]/.test(record.body || '');
    const html = `<!doctype html>
<html dir="${isArabic ? 'rtl' : 'ltr'}">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(record.title)}</title>
<style>
  body { font-family: ${isArabic ? "'Tahoma','Arial Unicode MS',sans-serif" : "'Segoe UI',Arial,sans-serif"};
         color:#0f172a; margin:40px; line-height:1.65; }
  h1 { font-size:20px; margin:0 0 4px; }
  .clinic { color:#475569; font-size:13px; margin-bottom:24px; }
  .meta { font-size:13px; color:#475569; margin-bottom:20px; }
  .meta div { margin:2px 0; }
  .body { white-space:pre-wrap; font-size:14px; border-top:1px solid #e2e8f0; padding-top:16px; }
  .sign { margin-top:40px; display:flex; gap:60px; }
  .sign img { height:70px; display:block; }
  .line { border-bottom:1px solid #0f172a; width:240px; margin-bottom:6px; height:74px; }
  .label { font-size:12px; color:#475569; }
</style>
</head>
<body>
  <h1>${escapeHtml(record.title)}</h1>
  <div class="clinic">${escapeHtml(clinic)}${clinicInfo?.phone ? ` — ${escapeHtml(clinicInfo.phone)}` : ''}</div>
  <div class="meta">
    <div><strong>Patient:</strong> ${escapeHtml(patientName)}${patient?.patient_code ? ` (${escapeHtml(patient.patient_code)})` : ''}</div>
    ${record.procedure_name ? `<div><strong>Procedure:</strong> ${escapeHtml(record.procedure_name)}</div>` : ''}
    ${record.tooth_numbers ? `<div><strong>Teeth:</strong> ${escapeHtml(record.tooth_numbers)}</div>` : ''}
    <div><strong>Signed:</strong> ${escapeHtml(prettyDate(record.signed_at))}</div>
  </div>
  <div class="body">${escapeHtml(record.body)}</div>
  <div class="sign">
    <div>
      <div class="line">${record.signature ? `<img src="${record.signature}" alt="" />` : ''}</div>
      <div class="label">Signed by ${escapeHtml(record.signed_name || '')}</div>
    </div>
    ${
      record.witness_name
        ? `<div><div class="line"></div><div class="label">Witness: ${escapeHtml(record.witness_name)}</div></div>`
        : ''
    }
  </div>
</body>
</html>`;

    try {
      await printHtml(html, { title: record.title });
    } catch (e) {
      setSnackbar({ open: true, severity: 'error', message: e.message || 'Could not print' });
    }
  };

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.2 }}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
        <Typography variant="h6" sx={{ fontWeight: 700 }}>
          Consent — {forms.length} form{forms.length === 1 ? '' : 's'}
        </Typography>
        <Button variant="contained" size="small" startIcon={<AddIcon />} onClick={openNew}>
          New Consent
        </Button>
      </Stack>

      {forms.length === 0 ? (
        <EmptyState
          type="default"
          title="No consent forms yet"
          subtitle="Record a signed consent before treatment, and it stays on the patient's record."
          actionLabel="New Consent"
          onAction={openNew}
        />
      ) : (
        <Stack spacing={1.5}>
          {forms.map((record) => (
            <Paper
              key={record.id}
              elevation={0}
              sx={{ p: 2, borderRadius: 2, border: '1px solid', borderColor: 'divider' }}
            >
              <Stack direction="row" spacing={2} alignItems="flex-start">
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
                    <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                      {record.title}
                    </Typography>
                    {record.signed_at && (
                      <Chip
                        size="small"
                        icon={<CheckCircleIcon />}
                        label="Signed"
                        sx={{
                          height: 22,
                          fontWeight: 700,
                          bgcolor: alpha(theme.palette.success.main, 0.14),
                          color:
                            theme.palette.mode === 'dark'
                              ? theme.palette.success.light
                              : theme.palette.success.dark,
                        }}
                      />
                    )}
                  </Stack>
                  <Typography variant="caption" color="text.secondary" display="block">
                    {[
                      record.procedure_name,
                      record.tooth_numbers ? `Teeth ${record.tooth_numbers}` : null,
                      prettyDate(record.signed_at),
                      record.signed_name ? `signed by ${record.signed_name}` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </Typography>
                  {record.signature && (
                    <Box
                      component="img"
                      src={record.signature}
                      alt=""
                      sx={{
                        mt: 1,
                        height: 44,
                        bgcolor: '#fff',
                        borderRadius: 1,
                        border: '1px solid',
                        borderColor: 'divider',
                        p: 0.5,
                      }}
                    />
                  )}
                </Box>
                <Stack direction="row" spacing={0.5}>
                  <Tooltip title="Print">
                    <IconButton size="small" onClick={() => handlePrint(record)}>
                      <PrintIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                  {hasPermission?.('delete_patient') && (
                    <Tooltip title="Delete">
                      <IconButton size="small" onClick={() => setDeleteTarget(record)}>
                        <DeleteIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  )}
                </Stack>
              </Stack>
            </Paper>
          ))}
        </Stack>
      )}

      <Dialog open={open} onClose={() => setOpen(false)} fullWidth maxWidth="md">
        <DialogTitle sx={{ pb: 1 }}>
          <Stack direction="row" spacing={1} alignItems="center">
            <GestureIcon color="primary" />
            <Box>
              <Typography variant="h6" sx={{ fontWeight: 700, lineHeight: 1.2 }}>
                New consent form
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
              These are starting points, not legal advice. Edit the wording to match what your
              regulator and insurer require — what you save here is what the record will show.
            </Alert>

            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
              <TextField
                select
                label="Template"
                value={templateKey}
                onChange={(e) => {
                  setTemplateKey(e.target.value);
                  applyTemplate(e.target.value, language);
                }}
                size="small"
                fullWidth
              >
                {CONSENT_TEMPLATES.map((t) => (
                  <MenuItem key={t.key} value={t.key}>
                    {t.title}
                  </MenuItem>
                ))}
              </TextField>
              <ToggleButtonGroup
                size="small"
                exclusive
                value={language}
                onChange={(event, value) => {
                  if (!value) return;
                  setLanguage(value);
                  applyTemplate(templateKey, value);
                }}
              >
                <ToggleButton value="en" sx={{ textTransform: 'none' }}>
                  English
                </ToggleButton>
                <ToggleButton value="ar" sx={{ textTransform: 'none' }}>
                  العربية
                </ToggleButton>
              </ToggleButtonGroup>
            </Stack>

            <TextField
              label="Title"
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              size="small"
              fullWidth
            />

            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
              <TextField
                label="Procedure"
                value={form.procedure_name}
                onChange={(e) => setForm((f) => ({ ...f, procedure_name: e.target.value }))}
                placeholder="Extraction of upper left first molar"
                size="small"
                fullWidth
              />
              <TextField
                label="Teeth"
                value={form.tooth_numbers}
                onChange={(e) => setForm((f) => ({ ...f, tooth_numbers: e.target.value }))}
                placeholder="26, 27"
                size="small"
                sx={{ minWidth: 140 }}
              />
            </Stack>

            <TextField
              label="Wording"
              value={form.body}
              onChange={(e) => {
                setForm((f) => ({ ...f, body: e.target.value }));
                setBodyEdited(true);
              }}
              multiline
              minRows={10}
              fullWidth
              size="small"
              helperText={
                bodyEdited
                  ? 'Edited. Changing template or language will replace this.'
                  : 'Edit freely before signing.'
              }
              inputProps={{ dir: language === 'ar' ? 'rtl' : 'ltr' }}
            />

            <Box>
              <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1 }}>
                Signature
              </Typography>
              <SignaturePad
                ref={signatureRef}
                onChange={(dataUrl) => setForm((f) => ({ ...f, signature: dataUrl }))}
              />
            </Box>

            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
              <TextField
                label="Signed by"
                value={form.signed_name}
                onChange={(e) => setForm((f) => ({ ...f, signed_name: e.target.value }))}
                helperText="The patient, or the guardian signing for them"
                size="small"
                fullWidth
              />
              <TextField
                label="Witness (optional)"
                value={form.witness_name}
                onChange={(e) => setForm((f) => ({ ...f, witness_name: e.target.value }))}
                size="small"
                fullWidth
              />
            </Stack>

            <Alert severity="warning" sx={{ borderRadius: 2 }}>
              Once saved, a signed form cannot be edited — only printed or deleted.
            </Alert>
          </Stack>
        </DialogContent>

        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setOpen(false)} sx={{ textTransform: 'none' }}>
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={handleSave}
            disabled={saving}
            sx={{ textTransform: 'none' }}
          >
            Save signed form
          </Button>
        </DialogActions>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        variant="danger"
        title="Delete this consent form?"
        message={`"${deleteTarget?.title || ''}" is a signed record. Deleting it cannot be undone.`}
        confirmText="Delete"
      />

      <Snackbar
        open={snackbar.open}
        autoHideDuration={snackbar.severity === 'error' ? null : 4000}
        onClose={() => setSnackbar((s) => ({ ...s, open: false }))}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert
          severity={snackbar.severity}
          onClose={() => setSnackbar((s) => ({ ...s, open: false }))}
          sx={{ borderRadius: 2 }}
        >
          {snackbar.message}
        </Alert>
      </Snackbar>
    </motion.div>
  );
}

export default PatientConsent;
