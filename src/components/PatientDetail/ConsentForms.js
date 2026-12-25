import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import {
  addConsentFormAsync,
  attachSignedConsentAsync,
  deleteConsentFormAsync,
  getConsentFormsAsync,
  getDentalChartAsync,
} from '../../services/database';
import { loadPatientImageData, readImageFile } from '../../services/fileStorage';
import { useDataSync } from '../../hooks/useDataSync';
import { useAuth } from '../../contexts/AuthContext';
import { useClinicInfoContext } from '../../contexts/ClinicInfoContext';
import CONSENT_TEMPLATES, { templateByKey } from '../../data/consentTemplates';
import { documentName, patientFullName } from '../../utils/documentName';
import { printHtml } from '../../utils/printHtml';
import { niceDate } from '../../utils/niceDate';
import ConfirmDialog from '../Common/ConfirmDialog';
import TeethPickerDialog from '../Common/TeethPickerDialog';
import { buildConsentHtml } from './consentPrint';
import Section from './Section';

function NewConsent({ patient, onClose, onSaved }) {
  const [key, setKey] = useState(CONSENT_TEMPLATES[0].key);
  const [language, setLanguage] = useState('en');
  const [form, setForm] = useState({
    title: CONSENT_TEMPLATES[0].title,
    body: CONSENT_TEMPLATES[0].en,
    procedure_name: '',
    tooth_numbers: '',
  });
  const [chart, setChart] = useState({});
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    getDentalChartAsync(patient.id).then((c) => setChart(c || {}));
  }, [patient.id]);

  const choose = (nextKey, nextLanguage) => {
    const template = templateByKey(nextKey);
    setKey(nextKey);
    setLanguage(nextLanguage);
    setForm((f) => ({
      ...f,
      title: nextLanguage === 'ar' ? template.titleAr : template.title,
      body: template[nextLanguage],
    }));
  };

  const save = async () => {
    setBusy(true);
    setError('');
    try {
      const record = { ...form, patient_id: patient.id, template_key: key };
      await addConsentFormAsync(record);
      onSaved(record);
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };

  return (
    <Dialog open onClose={busy ? undefined : onClose} fullWidth maxWidth="sm">
      <DialogTitle>New consent form</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <TextField
              select
              fullWidth
              label="Form"
              value={key}
              onChange={(e) => choose(e.target.value, language)}
            >
              {CONSENT_TEMPLATES.map((t) => (
                <MenuItem key={t.key} value={t.key}>
                  {t.title}
                </MenuItem>
              ))}
            </TextField>
            <ToggleButtonGroup
              exclusive
              value={language}
              onChange={(_, value) => value && choose(key, value)}
              aria-label="Language"
              sx={{ flexShrink: 0 }}
            >
              <ToggleButton value="en">English</ToggleButton>
              <ToggleButton value="ar">العربية</ToggleButton>
            </ToggleButtonGroup>
          </Stack>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <TextField
              fullWidth
              label="Treatment (optional)"
              value={form.procedure_name}
              onChange={(e) => setForm({ ...form, procedure_name: e.target.value })}
              inputProps={{ dir: 'auto' }}
            />
            <TextField
              fullWidth
              label="Teeth (optional)"
              value={form.tooth_numbers}
              onClick={() => setPicking(true)}
              InputProps={{ readOnly: true }}
            />
          </Stack>
          <TextField
            fullWidth
            multiline
            minRows={8}
            maxRows={14}
            label="Wording"
            value={form.body}
            onChange={(e) => setForm({ ...form, body: e.target.value })}
            inputProps={{ dir: 'auto' }}
            helperText="Change it to match what your clinic needs. This copy is kept as printed."
          />
          {error && <Alert severity="error">{error}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <Button onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button variant="contained" onClick={save} disabled={busy || !form.body.trim()}>
          Save and print
        </Button>
      </DialogActions>
      <TeethPickerDialog
        open={picking}
        onClose={() => setPicking(false)}
        selectedTeeth={form.tooth_numbers}
        dentalChart={chart}
        onSelect={(teeth) => {
          setForm((f) => ({ ...f, tooth_numbers: teeth }));
          setPicking(false);
        }}
      />
    </Dialog>
  );
}

function SignedPage({ form, onClose }) {
  const [page, setPage] = useState(undefined);
  useEffect(() => {
    loadPatientImageData(form.signed_image_id).then((data) => setPage(data || null));
  }, [form.signed_image_id]);
  return (
    <Dialog open onClose={onClose} maxWidth="md">
      <DialogTitle>
        {form.title}, signed {niceDate(form.signed_at)}
      </DialogTitle>
      <DialogContent>
        {page && (
          <img src={page} alt="Signed page" style={{ maxWidth: '100%', display: 'block' }} />
        )}
        {page === null && <Typography>The signed page could not be opened.</Typography>}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Close</Button>
      </DialogActions>
    </Dialog>
  );
}

/** Consent on paper: print the form, sign it by hand, keep a photo of it. */
function ConsentForms({ patient }) {
  const { clinicInfo } = useClinicInfoContext();
  const { hasPermission } = useAuth();
  const [forms, setForms] = useState(null);
  const [adding, setAdding] = useState(false);
  const [viewing, setViewing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [error, setError] = useState('');
  const fileInput = useRef(null);
  const attachTo = useRef(null);

  const load = useCallback(
    async () => setForms(await getConsentFormsAsync(patient.id)),
    [patient.id]
  );
  useEffect(() => {
    load();
  }, [load]);
  useDataSync(load);

  const print = (record) =>
    printHtml(buildConsentHtml(record, patient, clinicInfo), {
      filename: documentName(record.title, patientFullName(patient)),
    });

  const attach = async (event) => {
    const file = event.target.files?.[0];
    // Cleared, or picking the same photo again after a failure does nothing.
    event.target.value = '';
    if (!file) return;
    setError('');
    try {
      const dataUrl = await readImageFile(file);
      await attachSignedConsentAsync(attachTo.current, { name: file.name, dataUrl });
    } catch (e) {
      setError(
        /not an image/.test(e.message)
          ? 'Choose a photo or a picture scan (JPG or PNG). A PDF cannot be attached.'
          : e.message
      );
    }
  };

  return (
    <Section
      title="Consent forms"
      hint="Print the form, have it signed, then attach a photo or scan of the signed page."
      actions={
        <Button variant="contained" startIcon={<AddIcon />} onClick={() => setAdding(true)}>
          New consent form
        </Button>
      }
    >
      {error && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>
          {error}
        </Alert>
      )}
      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        hidden
        aria-label="Signed page"
        onChange={attach}
      />
      {forms?.length === 0 && <Typography color="text.secondary">No consent forms yet.</Typography>}
      {(forms || []).map((form, i) => (
        <Stack
          key={form.id}
          direction={{ xs: 'column', sm: 'row' }}
          alignItems={{ xs: 'flex-start', sm: 'center' }}
          spacing={1.5}
          sx={{ py: 1.5, borderTop: i ? '1px solid' : 0, borderColor: 'divider' }}
        >
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography dir="auto" sx={{ fontWeight: 600 }}>
              {form.title}
            </Typography>
            <Typography
              sx={{ fontSize: 14, color: form.signed_at ? 'text.secondary' : 'warning.dark' }}
            >
              {form.signed_at
                ? `Signed ${niceDate(form.signed_at)}`
                : `Printed ${niceDate(form.created_at)}, waiting for the signed page`}
              {form.tooth_numbers ? `, teeth ${form.tooth_numbers}` : ''}
            </Typography>
          </Box>
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
            {form.signed_image_id && (
              <Button variant="outlined" onClick={() => setViewing(form)}>
                View signed page
              </Button>
            )}
            {!form.signed_at && (
              <Button
                variant="outlined"
                onClick={() => {
                  attachTo.current = form.id;
                  fileInput.current.click();
                }}
              >
                Attach signed page
              </Button>
            )}
            <Button onClick={() => print(form)}>Print</Button>
            {hasPermission('delete_patient') && (
              <Button color="error" onClick={() => setDeleting(form)}>
                Delete
              </Button>
            )}
          </Stack>
        </Stack>
      ))}

      {adding && (
        <NewConsent
          patient={patient}
          onClose={() => setAdding(false)}
          onSaved={(record) => {
            setAdding(false);
            load();
            print(record);
          }}
        />
      )}
      {viewing && <SignedPage form={viewing} onClose={() => setViewing(null)} />}
      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={async () => {
          const { id } = deleting;
          setDeleting(null);
          await deleteConsentFormAsync(id).catch((e) => setError(e.message));
        }}
        title="Delete this consent form?"
        message={
          deleting?.signed_at
            ? 'It is signed, so it is your record of what the patient agreed to. The photo stays in Photos and X-rays.'
            : 'It was never signed. This cannot be undone.'
        }
        confirmText="Delete"
        variant="danger"
      />
    </Section>
  );
}

export default ConsentForms;
