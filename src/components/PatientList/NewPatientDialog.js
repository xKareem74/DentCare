import React, { useState } from 'react';
import {
  Alert,
  Autocomplete,
  Button,
  Collapse,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  TextField,
} from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import { addPatientAsync } from '../../services/database';
import { usePatientTags } from '../../hooks/usePatientTags';
import { validateEmail, validatePhone, validateRequired } from '../../utils/validation';
import {
  COMMON_ALLERGIES,
  COMMON_MEDICAL_ALERTS,
  parseAlertList,
} from '../Common/MedicalAlertBanner';
import ConfirmDialog from '../Common/ConfirmDialog';
import DateField from '../Common/DateField';

const EMPTY = {
  first_name: '',
  last_name: '',
  dob: '',
  phone: '',
  email: '',
  address: '',
  medical_history: '',
  allergies: '',
  medical_alerts: '',
  last_visit: '',
  tags: [],
};

/**
 * A new patient: a name and a phone number, which is all a call gives you.
 *
 * Everything else is one press away, or can be filled in at the visit. The
 * form used to open with ten boxes for somebody still on the phone.
 */
function NewPatientDialog({ open, onClose, onSaved }) {
  const { tags: clinicTags } = usePatientTags();
  const [form, setForm] = useState(EMPTY);
  const [age, setAge] = useState('');
  const [more, setMore] = useState(false);
  const [errors, setErrors] = useState({});
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  // { list, book } while asking about someone who looks like the same person.
  const [duplicates, setDuplicates] = useState(null);

  const set = (field) => (e) => setForm((prev) => ({ ...prev, [field]: e.target.value }));

  const reset = () => {
    setForm(EMPTY);
    setAge('');
    setMore(false);
    setErrors({});
    setFailed(false);
    setDuplicates(null);
  };

  const close = () => {
    reset();
    onClose();
  };

  const save = async (book) => {
    setSaving(true);
    setFailed(false);
    setDuplicates(null);
    try {
      const id = await addPatientAsync(form);
      reset();
      onSaved(id, { book });
    } catch (e) {
      console.error('Failed to add patient:', e);
      setFailed(true);
    } finally {
      setSaving(false);
    }
  };

  const submit = async (book) => {
    const found = {
      first_name: validateRequired(form.first_name, 'First name'),
      last_name: validateRequired(form.last_name, 'Last name'),
      phone: validatePhone(form.phone),
      email: validateEmail(form.email),
    };
    setErrors(found);
    // A complaint about a box nobody can see explains nothing.
    if (found.email) setMore(true);
    if (Object.values(found).some(Boolean)) return;
    try {
      const list = await window.electronAPI?.database?.findDuplicatePatients?.(
        form.first_name,
        form.last_name,
        form.phone
      );
      if (list?.length > 0) {
        setDuplicates({ list, book });
        return;
      }
    } catch {
      /* duplicate check unavailable — proceed to save */
    }
    await save(book);
  };

  const field = (name, label, props = {}) => (
    <TextField
      label={label}
      value={form[name]}
      onChange={set(name)}
      error={Boolean(errors[name])}
      helperText={errors[name] || ''}
      fullWidth
      {...props}
      inputProps={{ dir: 'auto', ...props.inputProps }}
    />
  );

  return (
    <>
      <Dialog
        open={open}
        onClose={close}
        fullWidth
        maxWidth="sm"
        PaperProps={{
          component: 'form',
          noValidate: true,
          onSubmit: (e) => {
            e.preventDefault();
            submit(false);
          },
        }}
      >
        <DialogTitle>New patient</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            {failed && (
              <Alert severity="error">The patient could not be saved. Please try again.</Alert>
            )}
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
              {field('first_name', 'First name', { required: true, autoFocus: true })}
              {field('last_name', 'Last name', { required: true })}
            </Stack>
            {field('phone', 'Phone', { inputProps: { inputMode: 'tel', dir: 'ltr' } })}

            <Button
              onClick={() => setMore(!more)}
              endIcon={more ? <ExpandLessIcon /> : <ExpandMoreIcon />}
              aria-expanded={more}
              sx={{ alignSelf: 'flex-start' }}
            >
              More details
            </Button>
            <Collapse in={more} unmountOnExit>
              <Stack spacing={2} sx={{ pt: 1 }}>
                <Autocomplete
                  multiple
                  freeSolo
                  options={COMMON_ALLERGIES}
                  value={parseAlertList(form.allergies)}
                  onChange={(_, value) => setForm({ ...form, allergies: value.join(', ') })}
                  renderInput={(params) => (
                    <TextField
                      {...params}
                      label="Allergies"
                      helperText="Shown in red wherever this patient appears"
                    />
                  )}
                />
                <Autocomplete
                  multiple
                  freeSolo
                  options={COMMON_MEDICAL_ALERTS}
                  value={parseAlertList(form.medical_alerts)}
                  onChange={(_, value) => setForm({ ...form, medical_alerts: value.join(', ') })}
                  renderInput={(params) => <TextField {...params} label="Medical alerts" />}
                />
                {field('medical_history', 'Medical history', { multiline: true, minRows: 2 })}
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                  <DateField
                    label="Date of birth"
                    value={form.dob}
                    onChange={(e) => {
                      setAge('');
                      set('dob')(e);
                    }}
                  />
                  <TextField
                    label="or age"
                    type="number"
                    value={age}
                    inputProps={{ min: 0, max: 150 }}
                    onChange={(e) => {
                      const years = parseInt(e.target.value, 10);
                      setAge(e.target.value);
                      if (years > 0 && years < 150) {
                        setForm({ ...form, dob: `${new Date().getFullYear() - years}-01-01` });
                      }
                    }}
                    sx={{ width: { sm: 130 }, flexShrink: 0 }}
                  />
                </Stack>
                {field('email', 'Email')}
                {field('address', 'Address')}
                <Autocomplete
                  multiple
                  freeSolo
                  options={clinicTags}
                  value={form.tags}
                  onChange={(_, value) => setForm({ ...form, tags: value })}
                  renderInput={(params) => <TextField {...params} label="Tags" />}
                />
              </Stack>
            </Collapse>
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Button onClick={close}>Cancel</Button>
          <Button variant="outlined" disabled={saving} onClick={() => submit(true)}>
            Save and book
          </Button>
          <Button type="submit" variant="contained" disabled={saving}>
            Save
          </Button>
        </DialogActions>
      </Dialog>

      <ConfirmDialog
        open={Boolean(duplicates)}
        onClose={() => setDuplicates(null)}
        onConfirm={() => save(duplicates.book)}
        title="Already on file?"
        message={`This looks like ${(duplicates?.list || [])
          .slice(0, 3)
          .map((p) => `${p.first_name} ${p.last_name} (${p.phone || 'no phone'})`)
          .join(', ')}. Save a new patient anyway?`}
        cancelText="Go back"
        confirmText="Save anyway"
        variant="warning"
      />
    </>
  );
}

export default NewPatientDialog;
