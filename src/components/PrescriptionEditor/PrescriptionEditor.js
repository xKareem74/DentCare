import React, { useEffect, useState } from 'react';
import {
  Autocomplete,
  Box,
  Button,
  Card,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Grid,
  IconButton,
  Menu,
  MenuItem,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import SaveIcon from '@mui/icons-material/Save';
import BookmarkIcon from '@mui/icons-material/Bookmark';
import DeleteIcon from '@mui/icons-material/Delete';
import EditIcon from '@mui/icons-material/Edit';
import MedicationIcon from '@mui/icons-material/Medication';
import { format, addDays } from 'date-fns';
import {
  getPrescriptionTemplatesAsync,
  addPrescriptionTemplate,
  deletePrescriptionTemplate,
} from '../../services/database';
import MedicalAlertBanner from '../Common/MedicalAlertBanner';
import DateField from '../Common/DateField';

// Common dental medications database
const commonMedications = [
  // Antibiotics
  {
    name: 'Amoxicillin',
    category: 'Antibiotic',
    dosages: ['250mg', '500mg', '875mg'],
    frequencies: ['3 times daily', 'Every 8 hours'],
    defaultDuration: 7,
    instructions: 'Take with or without food. Complete the full course.',
    color: '#DC2626',
  },
  {
    name: 'Augmentin (Amoxicillin/Clavulanate)',
    category: 'Antibiotic',
    dosages: ['375mg', '625mg', '1000mg'],
    frequencies: ['Twice daily', '3 times daily'],
    defaultDuration: 7,
    instructions: 'Take with food to reduce stomach upset. Complete the full course.',
    color: '#DC2626',
  },
  {
    name: 'Metronidazole (Flagyl)',
    category: 'Antibiotic',
    dosages: ['250mg', '400mg', '500mg'],
    frequencies: ['3 times daily', 'Every 8 hours'],
    defaultDuration: 7,
    instructions: 'Take with food. Avoid alcohol during treatment and for 48 hours after.',
    color: '#DC2626',
  },
  {
    name: 'Clindamycin',
    category: 'Antibiotic',
    dosages: ['150mg', '300mg', '450mg'],
    frequencies: ['3 times daily', '4 times daily', 'Every 6 hours'],
    defaultDuration: 7,
    instructions: 'Take with a full glass of water. May be taken with or without food.',
    color: '#DC2626',
  },
  {
    name: 'Azithromycin (Zithromax)',
    category: 'Antibiotic',
    dosages: ['250mg', '500mg', 'Z-Pack'],
    frequencies: ['Once daily', 'As directed'],
    defaultDuration: 5,
    instructions: 'Take at the same time each day. May be taken with or without food.',
    color: '#DC2626',
  },
  // Pain Relief
  {
    name: 'Ibuprofen',
    category: 'Pain Relief',
    dosages: ['200mg', '400mg', '600mg', '800mg'],
    frequencies: ['Every 6 hours as needed', 'Every 4-6 hours', '3 times daily'],
    defaultDuration: 5,
    instructions: 'Take with food. Do not exceed 2400mg per day.',
    color: '#4338CA',
  },
  {
    name: 'Acetaminophen (Paracetamol)',
    category: 'Pain Relief',
    dosages: ['325mg', '500mg', '650mg', '1000mg'],
    frequencies: ['Every 4-6 hours as needed', 'Every 6 hours', '4 times daily'],
    defaultDuration: 5,
    instructions: 'Do not exceed 3000mg per day. Avoid alcohol.',
    color: '#4338CA',
  },
  {
    name: 'Diclofenac',
    category: 'Pain Relief',
    dosages: ['25mg', '50mg', '75mg'],
    frequencies: ['Twice daily', '3 times daily'],
    defaultDuration: 5,
    instructions: 'Take with food. Avoid if you have stomach ulcers.',
    color: '#4338CA',
  },
  {
    name: 'Naproxen',
    category: 'Pain Relief',
    dosages: ['250mg', '500mg'],
    frequencies: ['Twice daily', 'Every 12 hours'],
    defaultDuration: 5,
    instructions: 'Take with food or milk. Do not exceed 1250mg per day.',
    color: '#4338CA',
  },
  {
    name: 'Tramadol',
    category: 'Pain Relief',
    dosages: ['50mg', '100mg'],
    frequencies: ['Every 4-6 hours as needed', '3 times daily'],
    defaultDuration: 5,
    instructions: 'May cause drowsiness. Do not drive or operate machinery.',
    color: '#4338CA',
  },
  // Mouth Rinses
  {
    name: 'Chlorhexidine Gluconate 0.12%',
    category: 'Mouth Rinse',
    dosages: ['15ml'],
    frequencies: ['Twice daily', 'After brushing morning and night'],
    defaultDuration: 14,
    instructions:
      'Rinse for 30 seconds then spit. Do not swallow. Do not eat or drink for 30 minutes after.',
    color: '#059669',
  },
  {
    name: 'Orovex H (Chlorhexidine + Hydrogen Peroxide)',
    category: 'Mouth Rinse',
    dosages: ['15ml', '125ml bottle', '250ml bottle'],
    frequencies: ['Twice daily', '3 times daily', 'After meals'],
    defaultDuration: 14,
    instructions: 'Rinse for 30-60 seconds then spit. Do not swallow.',
    color: '#059669',
  },
  {
    name: 'Orovex (Chlorhexidine 0.2%)',
    category: 'Mouth Rinse',
    dosages: ['10ml', '15ml', '200ml bottle'],
    frequencies: ['Twice daily', 'Morning and night'],
    defaultDuration: 14,
    instructions: 'Rinse for 1 minute then spit. Do not swallow. Use undiluted.',
    color: '#059669',
  },
  {
    name: 'Tantum Verde (Benzydamine)',
    category: 'Mouth Rinse',
    dosages: ['15ml'],
    frequencies: ['Every 1.5-3 hours', '3-4 times daily'],
    defaultDuration: 7,
    instructions: 'Gargle and rinse for 30 seconds. Can be diluted with water if stinging occurs.',
    color: '#059669',
  },
  // Steroids
  {
    name: 'Prednisone',
    category: 'Steroid',
    dosages: ['5mg', '10mg', '20mg', '40mg'],
    frequencies: ['Once daily', 'As directed'],
    defaultDuration: 5,
    instructions: 'Take with food. Follow dosing schedule exactly. Do not stop abruptly.',
    color: '#B45309',
  },
  {
    name: 'Dexamethasone',
    category: 'Steroid',
    dosages: ['0.5mg', '2mg', '4mg', '8mg'],
    frequencies: ['Once daily', 'Twice daily', 'As directed'],
    defaultDuration: 5,
    instructions: 'Take with food. Follow dosing schedule exactly.',
    color: '#B45309',
  },
  // Topical
  {
    name: 'Orajel (Benzocaine)',
    category: 'Topical',
    dosages: ['10%', '20%'],
    frequencies: ['Apply as needed', 'Up to 4 times daily'],
    defaultDuration: 7,
    instructions: 'Apply small amount to affected area. Do not swallow.',
    color: '#4338CA',
  },
  {
    name: 'Kenacomb (Triamcinolone + Neomycin)',
    category: 'Topical',
    dosages: ['Apply thinly'],
    frequencies: ['2-3 times daily', 'After meals and at bedtime'],
    defaultDuration: 7,
    instructions: 'Apply thin layer to affected area.',
    color: '#4338CA',
  },
  // Antifungal
  {
    name: 'Nystatin Oral Suspension',
    category: 'Antifungal',
    dosages: ['100,000 units/ml', '5ml'],
    frequencies: ['4 times daily', 'After meals and at bedtime'],
    defaultDuration: 14,
    instructions: 'Swish in mouth for as long as possible before swallowing.',
    color: '#ec4899',
  },
  {
    name: 'Fluconazole',
    category: 'Antifungal',
    dosages: ['50mg', '100mg', '150mg', '200mg'],
    frequencies: ['Once daily', 'As directed'],
    defaultDuration: 14,
    instructions: 'Take with or without food. Complete the full course.',
    color: '#ec4899',
  },
  // Supplements
  {
    name: 'Vitamin C',
    category: 'Supplement',
    dosages: ['500mg', '1000mg'],
    frequencies: ['Once daily', 'Twice daily'],
    defaultDuration: 30,
    instructions: 'Take with food. Helps with healing.',
    color: '#B45309',
  },
  {
    name: 'Calcium + Vitamin D',
    category: 'Supplement',
    dosages: ['500mg/400IU', '600mg/400IU'],
    frequencies: ['Once daily', 'Twice daily'],
    defaultDuration: 30,
    instructions: 'Take with food for better absorption.',
    color: '#B45309',
  },
];

const categoryColors = {
  Antibiotic: '#DC2626',
  'Pain Relief': '#4338CA',
  'Mouth Rinse': '#059669',
  Steroid: '#B45309',
  Topical: '#4338CA',
  Antifungal: '#ec4899',
  Supplement: '#B45309',
};

const emptyMedication = {
  medication: '',
  dosage: '',
  frequency: '',
  duration: 7,
  instructions: '',
};

function PrescriptionEditor({ open, onClose, onSave, editPrescription, patient }) {
  const [medications, setMedications] = useState([]);
  const [currentMed, setCurrentMed] = useState({ ...emptyMedication });
  const [selectedMed, setSelectedMed] = useState(null);
  const [editingIndex, setEditingIndex] = useState(null);
  const [templates, setTemplates] = useState([]);
  const [templateMenuAnchor, setTemplateMenuAnchor] = useState(null);
  const [templateName, setTemplateName] = useState('');
  const [showSaveTemplate, setShowSaveTemplate] = useState(false);
  const [prescriptionDate, setPrescriptionDate] = useState(format(new Date(), 'yyyy-MM-dd'));

  const isEditMode = !!editPrescription;

  // Load templates on mount
  useEffect(() => {
    const loadTemplates = async () => {
      const data = await getPrescriptionTemplatesAsync();
      setTemplates(data);
    };
    if (open) loadTemplates();
  }, [open]);

  useEffect(() => {
    if (editPrescription) {
      // When editing, load the single medication
      setMedications([
        {
          medication: editPrescription.medication || '',
          dosage: editPrescription.dosage || '',
          frequency: editPrescription.frequency || '',
          duration:
            calculateDurationFromDates(editPrescription.start_date, editPrescription.end_date) || 7,
          instructions: editPrescription.instructions || '',
        },
      ]);
      setPrescriptionDate(editPrescription.start_date || format(new Date(), 'yyyy-MM-dd'));
    } else {
      setMedications([]);
      setPrescriptionDate(format(new Date(), 'yyyy-MM-dd'));
    }
    setCurrentMed({ ...emptyMedication });
    setSelectedMed(null);
    setEditingIndex(null);
  }, [editPrescription, open]);

  const calculateDurationFromDates = (start, end) => {
    if (!start || !end) return 7;
    try {
      const startDate = new Date(start);
      const endDate = new Date(end);
      return Math.ceil((endDate - startDate) / (1000 * 60 * 60 * 24));
    } catch {
      return 7;
    }
  };

  const handleMedicationSelect = (med) => {
    setSelectedMed(med);
    setCurrentMed({
      medication: med.name,
      dosage: med.dosages[0],
      frequency: med.frequencies[0],
      duration: med.defaultDuration,
      instructions: med.instructions,
    });
  };

  const handleAddMedication = () => {
    if (!currentMed.medication || !currentMed.dosage) return;

    if (editingIndex !== null) {
      // Update existing medication
      const updated = [...medications];
      updated[editingIndex] = { ...currentMed };
      setMedications(updated);
      setEditingIndex(null);
    } else {
      // Add new medication
      setMedications([...medications, { ...currentMed }]);
    }

    // Reset form
    setCurrentMed({ ...emptyMedication });
    setSelectedMed(null);
  };

  const handleEditMedication = (index) => {
    const med = medications[index];
    setCurrentMed({ ...med });
    setEditingIndex(index);
    const existingMed = commonMedications.find((m) => m.name === med.medication);
    setSelectedMed(existingMed || null);
  };

  const handleRemoveMedication = (index) => {
    setMedications(medications.filter((_, i) => i !== index));
    if (editingIndex === index) {
      setEditingIndex(null);
      setCurrentMed({ ...emptyMedication });
      setSelectedMed(null);
    }
  };

  const handleSaveTemplate = () => {
    if (!templateName.trim() || !currentMed.medication) return;

    addPrescriptionTemplate({
      name: templateName.trim(),
      medication: currentMed.medication,
      dosage: currentMed.dosage,
      frequency: currentMed.frequency,
      instructions: currentMed.instructions,
      duration_days: currentMed.duration || 7,
    });

    getPrescriptionTemplatesAsync().then(setTemplates);
    setTemplateName('');
    setShowSaveTemplate(false);
  };

  const handleLoadTemplate = (template) => {
    setCurrentMed({
      medication: template.medication,
      dosage: template.dosage,
      frequency: template.frequency,
      duration: template.duration_days || 7,
      instructions: template.instructions,
    });
    const existingMed = commonMedications.find((m) => m.name === template.medication);
    setSelectedMed(existingMed || null);
    setTemplateMenuAnchor(null);
  };

  const handleDeleteTemplate = (e, templateId) => {
    e.stopPropagation();
    deletePrescriptionTemplate(templateId);
    getPrescriptionTemplatesAsync().then(setTemplates);
  };

  const handleSubmit = () => {
    // If there's a current medication being entered, add it first
    let finalMedications = [...medications];
    if (currentMed.medication && currentMed.dosage) {
      if (editingIndex !== null) {
        finalMedications[editingIndex] = { ...currentMed };
      } else {
        finalMedications.push({ ...currentMed });
      }
    }

    if (finalMedications.length === 0) return;

    // Everything written in this sitting is one prescription. Without a shared
    // group each medication came back as a separate prescription, and printing
    // the sheet you had just written meant picking them out of the list again.
    const group =
      (isEditMode && editPrescription?.prescription_group) ||
      `rx-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    // Save all medications
    finalMedications.forEach((med, index) => {
      const startDate = prescriptionDate;
      const endDate = format(addDays(new Date(prescriptionDate), med.duration || 7), 'yyyy-MM-dd');

      const prescriptionData = {
        medication: med.medication,
        dosage: med.dosage,
        frequency: med.frequency,
        start_date: startDate,
        end_date: endDate,
        instructions: med.instructions,
        prescription_group: group,
      };

      if (isEditMode && index === 0) {
        // For edit mode, only update the first (original) prescription
        onSave(prescriptionData, editPrescription.id);
      } else if (!isEditMode) {
        // For new prescriptions, create each one
        onSave(prescriptionData, null);
      }
    });

    handleClose();
  };

  const handleClose = () => {
    setMedications([]);
    setCurrentMed({ ...emptyMedication });
    setSelectedMed(null);
    setEditingIndex(null);
    onClose();
  };

  const getMedCategoryColor = (medName) => {
    const med = commonMedications.find((m) => m.name === medName);
    return med ? categoryColors[med.category] : '#5B616E';
  };

  return (
    <Dialog open={open} onClose={handleClose} fullWidth maxWidth="md">
      <DialogTitle sx={{ pb: 1 }}>
        <Stack direction="row" justifyContent="space-between" alignItems="center">
          <Box>
            <Typography variant="h6" fontWeight={600}>
              {isEditMode ? 'Edit Prescription' : 'New Prescription'}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {isEditMode ? 'Update medication details' : 'Add one or more medications'}
            </Typography>
          </Box>
          <DateField
            label="Prescription Date"
            size="small"
            value={prescriptionDate}
            onChange={(e) => setPrescriptionDate(e.target.value)}
            InputLabelProps={{ shrink: true }}
            sx={{ width: 160 }}
          />
        </Stack>
      </DialogTitle>

      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          {/* Allergies first: this is the screen where missing one does harm. */}
          <MedicalAlertBanner patient={patient} dense />
          {/* Added Medications List */}
          {medications.length > 0 && (
            <Box>
              <Typography
                variant="subtitle2"
                sx={{ mb: 1, fontWeight: 600, color: 'success.dark' }}
              >
                Added Medications ({medications.length})
              </Typography>
              <Stack spacing={1}>
                {medications.map((med, index) => (
                  <Card
                    key={index}
                    variant="outlined"
                    sx={{
                      p: 1.5,
                      bgcolor: editingIndex === index ? '#fef3c7' : '#f0fdf4',
                      borderColor: editingIndex === index ? '#f59e0b' : '#86efac',
                      borderWidth: editingIndex === index ? 2 : 1,
                    }}
                  >
                    <Stack direction="row" justifyContent="space-between" alignItems="center">
                      <Stack direction="row" spacing={1.5} alignItems="center">
                        <Box
                          sx={{
                            width: 32,
                            height: 32,
                            borderRadius: 1,
                            bgcolor: getMedCategoryColor(med.medication),
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          <MedicationIcon sx={{ color: 'white', fontSize: 18 }} />
                        </Box>
                        <Box>
                          <Typography variant="body2" fontWeight={600}>
                            {med.medication}
                          </Typography>
                          <Stack direction="row" spacing={1}>
                            <Chip
                              label={med.dosage}
                              size="small"
                              sx={{ height: 20, fontSize: 11 }}
                            />
                            <Chip
                              label={med.frequency}
                              size="small"
                              sx={{ height: 20, fontSize: 11 }}
                            />
                            <Chip
                              label={`${med.duration} days`}
                              size="small"
                              sx={{ height: 20, fontSize: 11, bgcolor: 'warning.softBorder' }}
                            />
                          </Stack>
                        </Box>
                      </Stack>
                      <Stack direction="row" spacing={0.5}>
                        <IconButton
                          size="small"
                          onClick={() => handleEditMedication(index)}
                          aria-label="Edit medication"
                        >
                          <EditIcon fontSize="small" />
                        </IconButton>
                        <IconButton
                          aria-label="Remove medication"
                          size="small"
                          color="error"
                          onClick={() => handleRemoveMedication(index)}
                        >
                          <DeleteIcon fontSize="small" />
                        </IconButton>
                      </Stack>
                    </Stack>
                  </Card>
                ))}
              </Stack>
              <Divider sx={{ my: 2 }} />
            </Box>
          )}

          {/* Add Medication Form */}
          <Box
            sx={{
              p: 2,
              bgcolor: 'background.default',
              borderRadius: 2,
              border: '1px solid',
              borderColor: 'divider',
            }}
          >
            <Typography variant="subtitle2" sx={{ mb: 1.5, fontWeight: 600 }}>
              {editingIndex !== null ? 'Edit Medication' : 'Add Medication'}
            </Typography>

            {/* Search Medications */}
            <Autocomplete
              options={commonMedications}
              getOptionLabel={(option) => option.name || ''}
              value={selectedMed}
              onChange={(e, newValue) => {
                if (newValue) {
                  handleMedicationSelect(newValue);
                } else {
                  setSelectedMed(null);
                }
              }}
              filterOptions={(options, { inputValue }) => {
                const searchLower = inputValue.toLowerCase();
                return options.filter(
                  (opt) =>
                    opt.name.toLowerCase().includes(searchLower) ||
                    opt.category.toLowerCase().includes(searchLower)
                );
              }}
              groupBy={(option) => option.category}
              renderInput={(params) => (
                <TextField {...params} placeholder="Search medications..." size="small" />
              )}
              renderOption={(props, option) => (
                <Box component="li" {...props} key={option.name}>
                  <Stack direction="row" spacing={1.5} alignItems="center">
                    <Box
                      sx={{
                        width: 8,
                        height: 8,
                        borderRadius: '50%',
                        bgcolor: categoryColors[option.category],
                      }}
                    />
                    <Box>
                      <Typography variant="body2" fontWeight={500}>
                        {option.name}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {option.dosages.slice(0, 3).join(', ')}
                      </Typography>
                    </Box>
                  </Stack>
                </Box>
              )}
              renderGroup={(params) => (
                <Box key={params.key}>
                  <Typography
                    variant="caption"
                    sx={{
                      px: 2,
                      py: 0.5,
                      display: 'block',
                      bgcolor: 'action.hover',
                      color: categoryColors[params.group],
                      fontWeight: 600,
                      textTransform: 'uppercase',
                    }}
                  >
                    {params.group}
                  </Typography>
                  {params.children}
                </Box>
              )}
              fullWidth
              isOptionEqualToValue={(option, value) => option.name === value?.name}
              sx={{ mb: 2 }}
            />

            {/* Quick Select */}
            <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap sx={{ mb: 2 }}>
              {commonMedications.slice(0, 8).map((med) => (
                <Chip
                  key={med.name}
                  label={med.name.split(' ')[0]}
                  size="small"
                  onClick={() => handleMedicationSelect(med)}
                  sx={{
                    fontSize: 11,
                    bgcolor:
                      selectedMed?.name === med.name
                        ? `${med.color}30`
                        : `${categoryColors[med.category]}10`,
                    color: categoryColors[med.category],
                    border: selectedMed?.name === med.name ? `2px solid ${med.color}` : 'none',
                    cursor: 'pointer',
                    '&:hover': { bgcolor: `${categoryColors[med.category]}20` },
                  }}
                />
              ))}
            </Stack>

            {/* Medication Details */}
            <Grid container spacing={1.5}>
              <Grid size={12}>
                <TextField
                  label="Medication Name"
                  value={currentMed.medication}
                  onChange={(e) => setCurrentMed({ ...currentMed, medication: e.target.value })}
                  fullWidth
                  size="small"
                />
              </Grid>
              <Grid size={4}>
                {selectedMed ? (
                  <Autocomplete
                    value={currentMed.dosage}
                    onChange={(e, val) => setCurrentMed({ ...currentMed, dosage: val || '' })}
                    options={selectedMed.dosages}
                    freeSolo
                    renderInput={(params) => <TextField {...params} label="Dosage" size="small" />}
                  />
                ) : (
                  <TextField
                    label="Dosage"
                    value={currentMed.dosage}
                    onChange={(e) => setCurrentMed({ ...currentMed, dosage: e.target.value })}
                    fullWidth
                    size="small"
                  />
                )}
              </Grid>
              <Grid size={4}>
                {selectedMed ? (
                  <Autocomplete
                    value={currentMed.frequency}
                    onChange={(e, val) => setCurrentMed({ ...currentMed, frequency: val || '' })}
                    options={selectedMed.frequencies}
                    freeSolo
                    renderInput={(params) => (
                      <TextField {...params} label="Frequency" size="small" />
                    )}
                  />
                ) : (
                  <TextField
                    label="Frequency"
                    value={currentMed.frequency}
                    onChange={(e) => setCurrentMed({ ...currentMed, frequency: e.target.value })}
                    fullWidth
                    size="small"
                  />
                )}
              </Grid>
              <Grid size={4}>
                <TextField
                  label="Duration (days)"
                  type="number"
                  value={currentMed.duration}
                  onChange={(e) =>
                    setCurrentMed({ ...currentMed, duration: parseInt(e.target.value) || 7 })
                  }
                  fullWidth
                  size="small"
                  inputProps={{ min: 1 }}
                />
              </Grid>
              <Grid size={12}>
                <TextField
                  label="Instructions"
                  value={currentMed.instructions}
                  onChange={(e) => setCurrentMed({ ...currentMed, instructions: e.target.value })}
                  multiline
                  rows={2}
                  fullWidth
                  size="small"
                />
              </Grid>
            </Grid>

            {/* Add Medication Button */}
            <Button
              variant="contained"
              startIcon={editingIndex !== null ? <SaveIcon /> : <AddIcon />}
              onClick={handleAddMedication}
              disabled={!currentMed.medication || !currentMed.dosage}
              fullWidth
              sx={{
                mt: 2,
                bgcolor: editingIndex !== null ? '#f59e0b' : '#10b981',
                '&:hover': { bgcolor: editingIndex !== null ? '#d97706' : '#059669' },
              }}
            >
              {editingIndex !== null ? 'Update Medication' : 'Add to Prescription'}
            </Button>
          </Box>
        </Stack>
      </DialogContent>

      <DialogActions sx={{ p: 2, pt: 0, justifyContent: 'space-between' }}>
        <Stack direction="row" spacing={1}>
          <Tooltip title="Load from template">
            <Button
              size="small"
              startIcon={<BookmarkIcon />}
              onClick={(e) => setTemplateMenuAnchor(e.currentTarget)}
              disabled={templates.length === 0}
            >
              Templates
            </Button>
          </Tooltip>
          <Tooltip title="Save current as template">
            <Button
              size="small"
              startIcon={<SaveIcon />}
              onClick={() => setShowSaveTemplate(true)}
              disabled={!currentMed.medication}
            >
              Save Template
            </Button>
          </Tooltip>
        </Stack>
        <Stack direction="row" spacing={1}>
          <Button onClick={handleClose} color="inherit">
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={handleSubmit}
            disabled={medications.length === 0 && (!currentMed.medication || !currentMed.dosage)}
            sx={{ bgcolor: 'primary.main', '&:hover': { bgcolor: 'primary.dark' } }}
          >
            {isEditMode
              ? 'Save Changes'
              : `Create Prescription${medications.length > 0 ? ` (${medications.length + (currentMed.medication && currentMed.dosage ? 1 : 0)})` : ''}`}
          </Button>
        </Stack>
      </DialogActions>

      {/* Template Menu */}
      <Menu
        anchorEl={templateMenuAnchor}
        open={Boolean(templateMenuAnchor)}
        onClose={() => setTemplateMenuAnchor(null)}
      >
        {templates.length === 0 ? (
          <MenuItem disabled>No templates saved</MenuItem>
        ) : (
          templates.map((template) => (
            <MenuItem
              key={template.id}
              onClick={() => handleLoadTemplate(template)}
              sx={{ minWidth: 250 }}
            >
              <Stack
                direction="row"
                justifyContent="space-between"
                alignItems="center"
                sx={{ width: '100%' }}
              >
                <Box>
                  <Typography variant="body2" fontWeight={500}>
                    {template.name}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {template.medication} - {template.dosage}
                  </Typography>
                </Box>
                <IconButton
                  aria-label="Remove medication"
                  size="small"
                  onClick={(e) => handleDeleteTemplate(e, template.id)}
                  sx={{ ml: 1 }}
                >
                  <DeleteIcon fontSize="small" />
                </IconButton>
              </Stack>
            </MenuItem>
          ))
        )}
      </Menu>

      {/* Save Template Dialog */}
      <Dialog
        open={showSaveTemplate}
        onClose={() => setShowSaveTemplate(false)}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle>Save as Template</DialogTitle>
        <DialogContent>
          <TextField
            label="Template Name"
            value={templateName}
            onChange={(e) => setTemplateName(e.target.value)}
            fullWidth
            size="small"
            sx={{ mt: 1 }}
            placeholder="e.g., Post-extraction antibiotic"
            autoFocus
          />
          <Typography variant="caption" color="text.secondary" sx={{ mt: 1, display: 'block' }}>
            Will save: {currentMed.medication} {currentMed.dosage} - {currentMed.frequency}
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setShowSaveTemplate(false)}>Cancel</Button>
          <Button variant="contained" onClick={handleSaveTemplate} disabled={!templateName.trim()}>
            Save
          </Button>
        </DialogActions>
      </Dialog>
    </Dialog>
  );
}

export default PrescriptionEditor;
