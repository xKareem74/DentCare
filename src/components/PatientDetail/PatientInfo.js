import React, { useState } from 'react';
import { usePatientTags } from '../../hooks/usePatientTags';
import {
  Autocomplete,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Grid,
  InputAdornment,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import LabelIcon from '@mui/icons-material/Label';
import EditIcon from '@mui/icons-material/Edit';
import PersonIcon from '@mui/icons-material/Person';
import PhoneIcon from '@mui/icons-material/Phone';
import EmailIcon from '@mui/icons-material/Email';
import CakeIcon from '@mui/icons-material/Cake';
import HomeIcon from '@mui/icons-material/Home';
import LocalHospitalIcon from '@mui/icons-material/LocalHospital';
import BadgeIcon from '@mui/icons-material/Badge';
import HealthAndSafetyIcon from '@mui/icons-material/HealthAndSafety';
import PercentIcon from '@mui/icons-material/Percent';
import EventRepeatIcon from '@mui/icons-material/EventRepeat';
import HowToRegIcon from '@mui/icons-material/HowToReg';
import MenuItem from '@mui/material/MenuItem';
import { parseISO, isValid, differenceInYears, addMonths, format } from 'date-fns';
import { motion } from 'framer-motion';
import { updatePatient, getInsurersAsync } from '../../services/database';
import MedicalAlertBanner, {
  COMMON_ALLERGIES,
  COMMON_MEDICAL_ALERTS,
  hasMedicalAlerts,
  parseAlertList,
} from '../Common/MedicalAlertBanner';
import DateField from '../Common/DateField';

// How often this patient should be seen. Blank means "whatever the clinic
// default is", which is what almost everyone should be on; the override exists
// for the few who need watching more closely.
const RECALL_OPTIONS = [3, 4, 6, 9, 12, 18, 24];

// Patient tags - managed in Settings
const InfoItem = ({ icon: Icon, label, value, color = 'primary.main' }) => (
  <Box>
    <Stack direction="row" spacing={1.5} alignItems="flex-start">
      <Box
        sx={{
          width: 36,
          height: 36,
          borderRadius: 2,
          bgcolor: `${color}15`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}
      >
        <Icon sx={{ fontSize: 18, color }} />
      </Box>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography
          variant="caption"
          color="text.secondary"
          sx={{ fontWeight: 500, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5 }}
        >
          {label}
        </Typography>
        <Typography
          variant="body2"
          fontWeight={600}
          sx={{ color: value ? 'text.primary' : 'text.disabled' }}
        >
          {value || 'Not provided'}
        </Typography>
      </Box>
    </Stack>
  </Box>
);

function PatientInfo({ patient, onUpdated }) {
  // The clinic's tag list, read from the database so it is the same list on
  // every device rather than whatever this machine happens to have stored.
  const { tags: patientTags } = usePatientTags();
  const [open, setOpen] = useState(false);

  // Parse tags from patient and ensure it's an array
  const parseTags = (tags) => {
    if (!tags) return [];
    if (Array.isArray(tags)) return tags;
    try {
      return JSON.parse(tags);
    } catch {
      return [];
    }
  };

  const [form, setForm] = useState({
    ...patient,
    tags: parseTags(patient.tags),
  });

  // The clinic default, so the "use the default" option can name the number it
  // will actually use rather than leaving the user to guess.
  const [insurers, setInsurers] = useState([]);
  React.useEffect(() => {
    getInsurersAsync()
      .then(setInsurers)
      .catch(() => setInsurers([]));
  }, []);

  const [clinicRecall, setClinicRecall] = useState(6);
  React.useEffect(() => {
    (async () => {
      try {
        const value = await window.electronAPI?.database?.getSetting?.('default_recall_months');
        const months = Number(value);
        if (Number.isFinite(months) && months > 0) setClinicRecall(months);
      } catch {
        // Falls back to six months, the same figure the database uses.
      }
    })();
  }, []);

  // Reset form when patient changes
  React.useEffect(() => {
    setForm({
      ...patient,
      tags: parseTags(patient.tags),
    });
  }, [patient]);

  const handleSave = () => {
    // Convert tags array to JSON string for storage
    const dataToSave = {
      ...form,
      tags: JSON.stringify(form.tags || []),
    };
    updatePatient(patient.id, dataToSave);
    onUpdated({ ...dataToSave, id: patient.id });
    setOpen(false);
  };

  // "Every 6 months · next due 12 Mar 2027" — the interval on its own does not
  // answer the question anyone actually has about a patient in front of them.
  const recallMonths = patient.recall_interval_months || clinicRecall;
  const recallSummary = (() => {
    const interval = `${recallMonths} months`;
    if (!patient.last_visit) return `${interval} · no visit recorded yet`;
    try {
      const last = parseISO(patient.last_visit);
      if (!isValid(last)) return interval;
      return `${interval} · next due ${format(addMonths(last, recallMonths), 'd MMM yyyy')}`;
    } catch {
      return interval;
    }
  })();

  // Estimated for anyone on file before joining dates were recorded — their
  // earliest appointment or charge — so say so rather than implying precision.
  const registeredLabel = (() => {
    if (!patient.registered_at) return null;
    try {
      const joined = parseISO(patient.registered_at);
      return isValid(joined) ? format(joined, 'd MMM yyyy') : patient.registered_at;
    } catch {
      return patient.registered_at;
    }
  })();

  const getAge = (dob) => {
    if (!dob) return null;
    try {
      const date = parseISO(dob);
      if (!isValid(date)) return null;
      const age = differenceInYears(new Date(), date);
      return `${age} years`;
    } catch {
      return null;
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
    >
      <Card sx={{ borderRadius: 3 }}>
        <CardContent sx={{ p: 0 }}>
          {/* Header */}
          <Box sx={{ p: 2.5, borderBottom: '1px solid', borderColor: 'divider' }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Stack direction="row" spacing={1.5} alignItems="center">
                <Box
                  sx={{
                    width: 36,
                    height: 36,
                    borderRadius: 2,
                    background: 'transparent',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <PersonIcon sx={{ color: 'text.secondary', fontSize: 18 }} />
                </Box>
                <Typography variant="subtitle1" fontWeight={700}>
                  Patient Details
                </Typography>
              </Stack>
              <Button
                variant="outlined"
                size="small"
                startIcon={<EditIcon sx={{ fontSize: 16 }} />}
                onClick={() => setOpen(true)}
              >
                Edit
              </Button>
            </Stack>
          </Box>

          {/* Content */}
          <Box sx={{ p: 2.5 }}>
            <Grid container spacing={3}>
              <Grid size={{ xs: 12, sm: 6 }}>
                <InfoItem
                  icon={BadgeIcon}
                  label="Patient Code"
                  value={patient.patient_code}
                  color="primary.main"
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <InfoItem
                  icon={PhoneIcon}
                  label="Phone"
                  value={patient.phone}
                  color="primary.main"
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <InfoItem
                  icon={EmailIcon}
                  label="Email"
                  value={patient.email}
                  color="primary.main"
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <InfoItem
                  icon={CakeIcon}
                  label="Age"
                  value={getAge(patient.dob)}
                  color="warning.dark"
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <InfoItem
                  icon={HomeIcon}
                  label="Address"
                  value={patient.address}
                  color="success.main"
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <InfoItem
                  icon={EventRepeatIcon}
                  label="Check-up every"
                  value={recallSummary}
                  color="primary.main"
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <InfoItem
                  icon={HowToRegIcon}
                  label="Patient since"
                  value={registeredLabel}
                  color="#14b8a6"
                />
              </Grid>
              {/* Tags Section */}
              {patient.tags &&
                (Array.isArray(patient.tags) ? patient.tags : JSON.parse(patient.tags || '[]'))
                  .length > 0 && (
                  <Grid size={12}>
                    <Box>
                      <Stack direction="row" spacing={1.5} alignItems="flex-start">
                        <Box
                          sx={{
                            width: 36,
                            height: 36,
                            borderRadius: 2,
                            bgcolor: '#818cf815',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                          }}
                        >
                          <LabelIcon sx={{ fontSize: 18, color: 'primary.light' }} />
                        </Box>
                        <Box sx={{ flex: 1, minWidth: 0 }}>
                          <Typography
                            variant="caption"
                            color="text.secondary"
                            sx={{
                              fontWeight: 500,
                              fontSize: 11,
                              textTransform: 'uppercase',
                              letterSpacing: 0.5,
                            }}
                          >
                            Tags
                          </Typography>
                          <Stack
                            direction="row"
                            spacing={0.5}
                            flexWrap="wrap"
                            sx={{ mt: 0.5, gap: 0.5 }}
                          >
                            {(Array.isArray(patient.tags)
                              ? patient.tags
                              : JSON.parse(patient.tags || '[]')
                            ).map((tag, i) => (
                              <Chip
                                key={i}
                                label={tag}
                                size="small"
                                sx={{
                                  bgcolor: 'primary.softBorder',
                                  color: 'primary.dark',
                                  fontWeight: 500,
                                }}
                              />
                            ))}
                          </Stack>
                        </Box>
                      </Stack>
                    </Box>
                  </Grid>
                )}
              {hasMedicalAlerts(patient) && (
                <Grid size={12}>
                  <Divider sx={{ mb: 2 }} />
                  <MedicalAlertBanner patient={patient} dense />
                </Grid>
              )}
              <Grid size={12}>
                <Divider sx={{ mb: 2 }} />
                <InfoItem
                  icon={LocalHospitalIcon}
                  label="Medical History"
                  value={patient.medical_history}
                  color="error.main"
                />
              </Grid>
              {(patient.insurer_name || patient.policy_number) && (
                <Grid size={12}>
                  <Divider sx={{ mb: 2 }} />
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{
                      fontWeight: 600,
                      textTransform: 'uppercase',
                      letterSpacing: 0.5,
                      mb: 1.5,
                      display: 'block',
                    }}
                  >
                    Insurance
                  </Typography>
                  <Grid container spacing={2}>
                    {patient.insurer_name && (
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <InfoItem
                          icon={HealthAndSafetyIcon}
                          label="Insurer"
                          value={patient.insurer_name}
                          color="primary.main"
                        />
                      </Grid>
                    )}
                    {patient.policy_number && (
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <InfoItem
                          icon={BadgeIcon}
                          label="Policy Number"
                          value={patient.policy_number}
                          color="primary.main"
                        />
                      </Grid>
                    )}
                    {patient.coverage_percent > 0 && (
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <InfoItem
                          icon={PercentIcon}
                          label="Coverage"
                          value={`${patient.coverage_percent}%`}
                          color="success.main"
                        />
                      </Grid>
                    )}
                  </Grid>
                </Grid>
              )}
            </Grid>
          </Box>
        </CardContent>
      </Card>

      {/* Edit Dialog */}
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        fullWidth
        maxWidth="sm"
        PaperProps={{ sx: { borderRadius: 3 } }}
      >
        <DialogTitle sx={{ fontWeight: 700 }}>Edit Patient Information</DialogTitle>
        <DialogContent>
          <Stack spacing={2.5} sx={{ mt: 1 }}>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
              <TextField
                label="First Name"
                value={form.first_name}
                onChange={(event) => setForm({ ...form, first_name: event.target.value })}
                fullWidth
                size="small"
              />
              <TextField
                label="Last Name"
                value={form.last_name}
                onChange={(event) => setForm({ ...form, last_name: event.target.value })}
                fullWidth
                size="small"
              />
            </Stack>
            <DateField
              label="Date of Birth"
              InputLabelProps={{ shrink: true }}
              value={form.dob || ''}
              onChange={(event) => setForm({ ...form, dob: event.target.value })}
              fullWidth
              size="small"
            />
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
              <TextField
                label="Phone"
                value={form.phone || ''}
                onChange={(event) => setForm({ ...form, phone: event.target.value })}
                fullWidth
                size="small"
              />
              <TextField
                label="Email"
                value={form.email || ''}
                onChange={(event) => setForm({ ...form, email: event.target.value })}
                fullWidth
                size="small"
              />
            </Stack>
            <TextField
              label="Address"
              value={form.address || ''}
              onChange={(event) => setForm({ ...form, address: event.target.value })}
              fullWidth
              size="small"
            />
            <Autocomplete
              multiple
              freeSolo
              options={patientTags}
              value={form.tags || []}
              onChange={(event, newValue) => setForm({ ...form, tags: newValue })}
              renderTags={(value, getTagProps) =>
                value.map((option, index) => (
                  <Chip
                    key={option}
                    label={option}
                    size="small"
                    {...getTagProps({ index })}
                    sx={{ bgcolor: 'primary.softBorder', color: 'primary.dark' }}
                  />
                ))
              }
              renderInput={(params) => (
                <TextField
                  {...params}
                  label="Tags"
                  placeholder="Add tags..."
                  size="small"
                  helperText="Select from list or type custom tags"
                />
              )}
            />
            <Autocomplete
              multiple
              freeSolo
              options={COMMON_ALLERGIES}
              value={parseAlertList(form.allergies)}
              onChange={(event, value) => setForm({ ...form, allergies: value.join(', ') })}
              renderInput={(params) => (
                <TextField
                  {...params}
                  label="Allergies"
                  placeholder="Penicillin, latex..."
                  size="small"
                  helperText="Shown as a red alert on the patient record and when prescribing"
                />
              )}
            />
            <Autocomplete
              multiple
              freeSolo
              options={COMMON_MEDICAL_ALERTS}
              value={parseAlertList(form.medical_alerts)}
              onChange={(event, value) => setForm({ ...form, medical_alerts: value.join(', ') })}
              renderInput={(params) => (
                <TextField
                  {...params}
                  label="Medical Alerts"
                  placeholder="Anticoagulants, pregnancy..."
                  size="small"
                  helperText="Conditions to check before treatment"
                />
              )}
            />
            <TextField
              label="Medical History"
              value={form.medical_history || ''}
              onChange={(event) => setForm({ ...form, medical_history: event.target.value })}
              multiline
              minRows={3}
              fullWidth
              size="small"
            />

            {/* Insurance Section */}
            <Box>
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{ fontWeight: 600, textTransform: 'uppercase', letterSpacing: 0.5 }}
              >
                Insurance (optional)
              </Typography>
            </Box>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
              {/* Chosen from the clinic's list, not typed. A typed name meant
                  "BlueCare" and "Blue Care" were different companies, neither
                  of which could be totalled or chased. */}
              <TextField
                select
                label="Insurance company"
                value={form.insurer_id ?? ''}
                onChange={(e) => {
                  const id = e.target.value === '' ? null : Number(e.target.value);
                  const chosen = insurers.find((i) => i.id === id);
                  setForm({
                    ...form,
                    insurer_id: id,
                    insurer_name: chosen ? chosen.name : '',
                    // Their standard cover, unless this patient already has a
                    // figure of their own.
                    coverage_percent:
                      chosen && !form.coverage_percent
                        ? chosen.default_coverage_percent || 0
                        : form.coverage_percent,
                  });
                }}
                fullWidth
                size="small"
                helperText={
                  insurers.length === 0
                    ? 'Add companies in Settings → Insurers'
                    : 'Self-funding if left blank'
                }
              >
                <MenuItem value="">None — self funding</MenuItem>
                {insurers.map((insurer) => (
                  <MenuItem key={insurer.id} value={insurer.id}>
                    {insurer.name}
                    {insurer.default_coverage_percent > 0
                      ? ` (${insurer.default_coverage_percent}%)`
                      : ''}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                label="Policy Number"
                value={form.policy_number || ''}
                onChange={(e) => setForm({ ...form, policy_number: e.target.value })}
                fullWidth
                size="small"
              />
            </Stack>
            <TextField
              label="Coverage %"
              type="number"
              value={form.coverage_percent ?? ''}
              onChange={(e) =>
                setForm({
                  ...form,
                  coverage_percent:
                    e.target.value === ''
                      ? 0
                      : Math.min(100, Math.max(0, parseFloat(e.target.value) || 0)),
                })
              }
              fullWidth
              size="small"
              inputProps={{ min: 0, max: 100, step: 5 }}
              InputProps={{ endAdornment: <InputAdornment position="end">%</InputAdornment> }}
              helperText="Percentage of charges covered by insurance"
            />

            {/* Recall */}
            <Box>
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{ fontWeight: 600, textTransform: 'uppercase', letterSpacing: 0.5 }}
              >
                Check-up interval
              </Typography>
            </Box>
            <TextField
              select
              label="Due for a check-up every"
              value={form.recall_interval_months ?? ''}
              onChange={(e) =>
                setForm({
                  ...form,
                  recall_interval_months: e.target.value === '' ? null : Number(e.target.value),
                })
              }
              fullWidth
              size="small"
              helperText="Drives the recall list. Leave on the clinic default unless this patient needs watching more closely."
            >
              <MenuItem value="">Clinic default ({clinicRecall} months)</MenuItem>
              {RECALL_OPTIONS.map((months) => (
                <MenuItem key={months} value={months}>
                  {months} months
                </MenuItem>
              ))}
            </TextField>
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 3 }}>
          <Button onClick={() => setOpen(false)}>Cancel</Button>
          <Button variant="contained" onClick={handleSave}>
            Save Changes
          </Button>
        </DialogActions>
      </Dialog>
    </motion.div>
  );
}

export default PatientInfo;
