import React, { useEffect, useState, useCallback } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  IconButton,
  Snackbar,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/Delete';
import EditIcon from '@mui/icons-material/Edit';
import PrintIcon from '@mui/icons-material/Print';
import RefreshIcon from '@mui/icons-material/Refresh';
import MedicationIcon from '@mui/icons-material/Medication';
import WarningIcon from '@mui/icons-material/Warning';
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdf';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import { format, parseISO, isValid, isFuture, differenceInDays, addDays } from 'date-fns';
import {
  addPrescription,
  deletePrescription,
  getPrescriptionsAsync,
  updatePrescription,
} from '../../services/database';
import PrescriptionEditor from '../PrescriptionEditor/PrescriptionEditor';
import ConfirmDialog from '../Common/ConfirmDialog';
import EmptyState from '../Common/EmptyState';
import { downloadPDF, shareToWhatsApp } from '../../utils/pdfUtils';
import { useClinicInfoContext } from '../../contexts/ClinicInfoContext';
import { pdfFileName } from '../../utils/documentName';

// Drug interaction warnings (simplified example)
const drugInteractions = {
  Ibuprofen: ['Aspirin', 'Warfarin', 'Blood Thinners'],
  Amoxicillin: ['Methotrexate'],
  Metronidazole: ['Alcohol', 'Warfarin'],
  Clindamycin: ['Erythromycin'],
};

function Prescriptions({ patientId, patientName, patient }) {
  const { clinicInfo } = useClinicInfoContext();
  const [items, setItems] = useState([]);
  const [open, setOpen] = useState(false);
  const [editPrescription, setEditPrescription] = useState(null);
  const [deleteDialog, setDeleteDialog] = useState({ open: false, id: null });
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' });

  // One card per prescription, not per medication.
  //
  // Every medication was its own row with nothing joining it to the others
  // written at the same time, so a prescription for four things appeared as
  // four prescriptions. Rows now carry the group they were written in; older
  // rows were given a group of their own by the migration, and anything
  // without one still falls back to its id so it cannot disappear.
  const prescriptionGroups = React.useMemo(() => {
    const byGroup = new Map();
    for (const item of items) {
      const key = item.prescription_group || `single-${item.id}`;
      if (!byGroup.has(key)) {
        byGroup.set(key, { id: key, date: item.start_date || item.created_at, medications: [] });
      }
      byGroup.get(key).medications.push(item);
    }
    return [...byGroup.values()].sort((a, b) =>
      String(b.date || '').localeCompare(String(a.date || ''))
    );
  }, [items]);

  const loadItems = useCallback(async () => {
    const data = await getPrescriptionsAsync(patientId);
    // Sort by active status and start date
    data.sort((a, b) => {
      const aActive = isActive(a);
      const bActive = isActive(b);
      if (aActive !== bActive) return bActive - aActive;
      return new Date(b.start_date || 0) - new Date(a.start_date || 0);
    });
    setItems(data);
  }, [patientId]);

  useEffect(() => {
    loadItems();
  }, [loadItems]);

  const handleSave = async (prescription, prescriptionId) => {
    if (prescriptionId) {
      await updatePrescription(prescriptionId, prescription);
    } else {
      await addPrescription(patientId, prescription);
    }
    loadItems();
    setOpen(false);
    setEditPrescription(null);
    setSnackbar({
      open: true,
      message: prescriptionId ? 'Prescription updated' : 'Prescription created',
      severity: 'success',
    });
  };

  const handleEdit = (item) => {
    setEditPrescription(item);
    setOpen(true);
  };

  const handleClose = () => {
    setOpen(false);
    setEditPrescription(null);
  };

  const handleDeleteClick = (id) => {
    setDeleteDialog({ open: true, id });
  };

  const handleDeleteConfirm = async () => {
    if (deleteDialog.id) {
      await deletePrescription(deleteDialog.id);
      loadItems();
      setSnackbar({ open: true, message: 'Prescription deleted', severity: 'info' });
    }
    setDeleteDialog({ open: false, id: null });
  };

  const handleRefillGroup = async (group) => {
    const today = format(new Date(), 'yyyy-MM-dd');
    const newGroup = `rx-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    for (const item of group.medications) {
      const duration =
        item.end_date && item.start_date
          ? differenceInDays(parseISO(item.end_date), parseISO(item.start_date))
          : 7;
      await addPrescription(patientId, {
        medication: item.medication,
        dosage: item.dosage,
        frequency: item.frequency,
        instructions: item.instructions,
        start_date: today,
        end_date: format(addDays(new Date(), duration), 'yyyy-MM-dd'),
        prescription_group: newGroup,
      });
    }
    loadItems();
    setSnackbar({
      open: true,
      message: `Refilled ${group.medications.length} medication${group.medications.length === 1 ? '' : 's'}`,
      severity: 'success',
    });
  };

  const isActive = (item) => {
    if (!item.end_date) return true;
    try {
      const endDate = parseISO(item.end_date);
      return isValid(endDate) && isFuture(endDate);
    } catch {
      return false;
    }
  };

  const getDaysRemaining = (item) => {
    if (!item.end_date) return null;
    try {
      const endDate = parseISO(item.end_date);
      if (!isValid(endDate)) return null;
      const days = differenceInDays(endDate, new Date());
      return days;
    } catch {
      return null;
    }
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return '—';
    try {
      const date = parseISO(dateStr);
      return isValid(date) ? format(date, 'dd/MM/yyyy') : dateStr;
    } catch {
      return dateStr;
    }
  };

  const checkInteractions = (medication) => {
    const interactions = [];
    items.forEach((item) => {
      if (item.medication !== medication) {
        const warnings = drugInteractions[medication] || [];
        if (warnings.some((w) => item.medication.toLowerCase().includes(w.toLowerCase()))) {
          interactions.push(item.medication);
        }
      }
    });
    return interactions;
  };

  // Toggle selection of an item
  // Print multiple prescriptions
  const handlePrintMultiple = (prescriptionsToPrint) => {
    const previousFocus = document.activeElement;
    const clinicName = clinicInfo.name || 'DentCare Clinic';
    const doctorName = clinicInfo.doctorName || '';
    const clinicAddress = clinicInfo.address || '123 Dental Street';
    const clinicPhone = clinicInfo.phone || '(555) 123-4567';

    const prescriptionsHtml = prescriptionsToPrint
      .map(
        (item, index) => `
      <div class="prescription ${index > 0 ? 'prescription-separator' : ''}">
        <div class="rx-row">
          <span class="rx-symbol">℞</span>
          <span class="rx-number">${index + 1}</span>
        </div>
        <div class="medication">${item.medication}</div>
        <table class="details-table">
          <tr>
            <td class="label">Dosage:</td>
            <td>${item.dosage || '—'}</td>
            <td class="label">Frequency:</td>
            <td>${item.frequency || '—'}</td>
          </tr>
          <tr>
            <td class="label">Start:</td>
            <td>${formatDate(item.start_date)}</td>
            <td class="label">End:</td>
            <td>${formatDate(item.end_date)}</td>
          </tr>
        </table>
        ${
          item.instructions
            ? `
          <div class="instructions">
            <strong>Instructions:</strong> ${item.instructions}
          </div>
        `
            : ''
        }
      </div>
    `
      )
      .join('');

    const printContent = `
      <!DOCTYPE html>
      <html>
        <head>
          <title>Prescriptions - ${patientName || 'Patient'}</title>
          <style>
            @page { size: letter; margin: 0.75in; }
            @media print {
              body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
            }
            * { box-sizing: border-box; }
            body { 
              font-family: 'Segoe UI', Arial, sans-serif; 
              padding: 20px; 
              color: #333; 
              max-width: 700px; 
              margin: 0 auto;
              font-size: 12px;
            }
            .header { 
              border-bottom: 3px solid #4F46E5; 
              padding-bottom: 15px; 
              margin-bottom: 20px;
              display: flex;
              justify-content: space-between;
              align-items: flex-start;
            }
            .header h1 { color: #4F46E5; margin: 0 0 3px 0; font-size: 20px; }
            .header .doctor-name { color: #1e293b; font-size: 14px; font-weight: 600; margin: 4px 0; }
            .header p { margin: 0; color: #666; font-size: 11px; }
            .header-right { text-align: right; }
            .patient-info { 
              background: #f8fafc; 
              padding: 12px 15px; 
              border-radius: 8px; 
              margin-bottom: 20px;
              display: flex;
              justify-content: space-between;
            }
            .prescription { margin-bottom: 20px; padding-bottom: 15px; }
            .prescription-separator { border-top: 2px dashed #e2e8f0; padding-top: 20px; }
            .rx-row { display: flex; align-items: center; gap: 10px; margin-bottom: 8px; }
            .rx-symbol { font-size: 28px; color: #4F46E5; font-weight: bold; }
            .rx-number { 
              background: #4F46E5; 
              color: white; 
              width: 24px; 
              height: 24px; 
              border-radius: 50%; 
              display: flex; 
              align-items: center; 
              justify-content: center;
              font-size: 12px;
              font-weight: 600;
            }
            .medication { font-size: 16px; font-weight: bold; color: #1e293b; margin-bottom: 10px; }
            .details-table { width: 100%; border-collapse: collapse; margin-bottom: 10px; }
            .details-table td { padding: 4px 8px 4px 0; vertical-align: top; }
            .details-table .label { font-weight: 600; color: #64748b; width: 70px; }
            .instructions { 
              background: #fffbeb; 
              padding: 10px 12px; 
              border-radius: 6px; 
              border-left: 3px solid #B45309;
              font-size: 11px;
              margin-top: 8px;
            }
            .footer { 
              margin-top: 30px; 
              padding-top: 15px; 
              border-top: 1px solid #e2e8f0;
              display: flex;
              justify-content: space-between;
              align-items: flex-end;
            }
            .signature-line { 
              border-top: 1px solid #333; 
              width: 200px; 
              padding-top: 5px;
              font-size: 11px;
            }
            .footer-note { color: #64748B; font-size: 10px; max-width: 300px; }
          </style>
        </head>
        <body>
          <div class="header">
            <div>
              <h1>${clinicName}</h1>
              ${doctorName ? `<div class="doctor-name">${doctorName}</div>` : ''}
              <p>${clinicAddress} • ${clinicPhone}</p>
            </div>
            <div class="header-right">
              <strong>PRESCRIPTION</strong><br>
              <span style="font-size: 10px; color: #666;">Date: ${format(new Date(), 'dd/MM/yyyy')}</span>
            </div>
          </div>
          
          <div class="patient-info">
            <div><strong>Patient:</strong> ${patientName || 'Patient'}</div>
            <div><strong>Total Medications:</strong> ${prescriptionsToPrint.length}</div>
          </div>
          
          ${prescriptionsHtml}
          
          <div class="footer">
            <div class="signature-line">
              ${doctorName || 'Prescriber Signature'}
            </div>
            <div class="footer-note">
              Valid for 30 days from issue date.<br>
              Contact: ${clinicPhone}
            </div>
          </div>
        </body>
      </html>
    `;

    const printFrame = document.createElement('iframe');
    printFrame.style.cssText = 'position:absolute;width:0;height:0;border:none;left:-9999px';
    document.body.appendChild(printFrame);

    const doc = printFrame.contentWindow.document;
    doc.open();
    doc.write(printContent);
    doc.close();

    setTimeout(() => {
      try {
        printFrame.contentWindow.focus();
        printFrame.contentWindow.print();
      } catch (e) {
        console.error('Print failed:', e);
        setSnackbar({ open: true, message: 'Print failed. Please try again.', severity: 'error' });
      }
      setTimeout(() => {
        if (document.body.contains(printFrame)) {
          document.body.removeChild(printFrame);
        }
        // Restore focus after printing
        if (previousFocus && previousFocus.focus) {
          previousFocus.focus();
        }
      }, 1000);
    }, 300);
  };

  // Generate prescription HTML for PDF
  const generatePrescriptionHTML = (prescriptionsToPrint) => {
    const clinicName = clinicInfo.name || 'DentCare Clinic';
    const doctorName = clinicInfo.doctorName || '';
    const clinicAddress = clinicInfo.address || '123 Dental Street';
    const clinicPhone = clinicInfo.phone || '(555) 123-4567';

    const prescriptionsHtml = prescriptionsToPrint
      .map(
        (item, index) => `
      <div class="prescription ${index > 0 ? 'prescription-separator' : ''}">
        <div class="rx-row">
          <span class="rx-symbol">℞</span>
          <span class="rx-number">${index + 1}</span>
        </div>
        <div class="medication">${item.medication}</div>
        <table class="details-table">
          <tr>
            <td class="label">Dosage:</td>
            <td>${item.dosage || '—'}</td>
            <td class="label">Frequency:</td>
            <td>${item.frequency || '—'}</td>
          </tr>
          <tr>
            <td class="label">Start:</td>
            <td>${formatDate(item.start_date)}</td>
            <td class="label">End:</td>
            <td>${formatDate(item.end_date)}</td>
          </tr>
        </table>
        ${
          item.instructions
            ? `
          <div class="instructions">
            <strong>Instructions:</strong> ${item.instructions}
          </div>
        `
            : ''
        }
      </div>
    `
      )
      .join('');

    return `
      <!DOCTYPE html>
      <html>
        <head>
          <title>Prescriptions - ${patientName || 'Patient'}</title>
          <style>
            * { box-sizing: border-box; }
            body { 
              font-family: 'Segoe UI', Arial, sans-serif; 
              padding: 40px; 
              color: #333; 
              max-width: 700px; 
              margin: 0 auto;
            }
            .header { 
              border-bottom: 3px solid #4F46E5; 
              padding-bottom: 15px; 
              margin-bottom: 20px;
              display: flex;
              justify-content: space-between;
              align-items: flex-start;
            }
            .header h1 { color: #4F46E5; margin: 0 0 3px 0; font-size: 20px; }
            .header .doctor-name { color: #1e293b; font-size: 14px; font-weight: 600; margin: 4px 0; }
            .header p { margin: 0; color: #666; font-size: 11px; }
            .patient-info { 
              background: #f8fafc; 
              padding: 12px 15px; 
              border-radius: 8px; 
              margin-bottom: 20px;
            }
            .prescription { margin-bottom: 20px; padding-bottom: 15px; }
            .prescription-separator { border-top: 2px dashed #e2e8f0; padding-top: 20px; }
            .rx-row { display: flex; align-items: center; gap: 10px; margin-bottom: 8px; }
            .rx-symbol { font-size: 28px; color: #4F46E5; font-weight: bold; }
            .rx-number { 
              background: #4F46E5; 
              color: white; 
              width: 24px; 
              height: 24px; 
              border-radius: 50%; 
              display: flex; 
              align-items: center; 
              justify-content: center;
              font-size: 12px;
              font-weight: 600;
            }
            .medication { font-size: 16px; font-weight: bold; color: #1e293b; margin-bottom: 10px; }
            .details-table { width: 100%; border-collapse: collapse; margin-bottom: 10px; }
            .details-table td { padding: 4px 8px 4px 0; vertical-align: top; }
            .details-table .label { font-weight: 600; color: #64748b; width: 70px; }
            .instructions { 
              background: #fffbeb; 
              padding: 10px 12px; 
              border-radius: 6px; 
              border-left: 3px solid #B45309;
              font-size: 11px;
              margin-top: 8px;
            }
            .footer { 
              margin-top: 30px; 
              padding-top: 15px; 
              border-top: 1px solid #e2e8f0;
            }
            .signature-line { 
              border-top: 1px solid #333; 
              width: 200px; 
              padding-top: 5px;
              font-size: 11px;
            }
          </style>
        </head>
        <body>
          <div class="header">
            <div>
              <h1>${clinicName}</h1>
              ${doctorName ? `<div class="doctor-name">${doctorName}</div>` : ''}
              <p>${clinicAddress} • ${clinicPhone}</p>
            </div>
            <div style="text-align: right;">
              <strong>PRESCRIPTION</strong><br>
              <span style="font-size: 10px; color: #666;">Date: ${format(new Date(), 'dd/MM/yyyy')}</span>
            </div>
          </div>
          
          <div class="patient-info">
            <strong>Patient:</strong> ${patientName || 'Patient'} | 
            <strong>Total Medications:</strong> ${prescriptionsToPrint.length}
          </div>
          
          ${prescriptionsHtml}
          
          <div class="footer">
            <div class="signature-line">
              ${doctorName || 'Prescriber Signature'}
            </div>
          </div>
        </body>
      </html>
    `;
  };

  // Download as PDF
  const handleDownloadPDF = async (prescriptionsToPrint) => {
    const html = generatePrescriptionHTML(prescriptionsToPrint);
    const filename = pdfFileName('Prescription', patientName);

    try {
      await downloadPDF(html, filename);
      setSnackbar({ open: true, message: 'PDF downloaded successfully', severity: 'success' });
    } catch (error) {
      setSnackbar({ open: true, message: 'Failed to download PDF', severity: 'error' });
    }
  };

  // Share via WhatsApp
  const handleShareWhatsApp = (prescriptionsToPrint) => {
    const medsList = prescriptionsToPrint
      .map((item, i) => `${i + 1}. ${item.medication} - ${item.dosage}, ${item.frequency}`)
      .join('\n');

    const message = `Prescription for ${patientName || 'Patient'}
Date: ${format(new Date(), 'dd/MM/yyyy')}

Medications:
${medsList}

Please take medications as prescribed.`;

    shareToWhatsApp(message);
  };

  // Statistics
  const activePrescriptions = items.filter(isActive);
  const expiringSoon = items.filter((item) => {
    const days = getDaysRemaining(item);
    return days !== null && days >= 0 && days <= 3;
  });

  return (
    <Box>
      {/* Header Stats */}
      <Card
        sx={{
          borderRadius: 3,
          mb: 3,
          background: '#4F46E5',
        }}
      >
        <CardContent sx={{ color: 'white' }}>
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            justifyContent="space-between"
            alignItems={{ xs: 'stretch', sm: 'center' }}
            spacing={2}
          >
            <Box>
              <Typography variant="h6" fontWeight={700}>
                Prescriptions
              </Typography>
              <Typography variant="body2" sx={{ opacity: 0.9 }}>
                {activePrescriptions.length} active • {items.length - activePrescriptions.length}{' '}
                completed
              </Typography>
            </Box>
            <Stack direction="row" spacing={2} alignItems="center">
              {expiringSoon.length > 0 && (
                <Chip
                  icon={<WarningIcon sx={{ color: '#B45309 !important' }} />}
                  label={`${expiringSoon.length} expiring soon`}
                  sx={{ bgcolor: 'rgba(251, 191, 36, 0.2)', color: 'white', fontWeight: 500 }}
                />
              )}
              <Button
                startIcon={<AddIcon />}
                variant="contained"
                onClick={() => setOpen(true)}
                sx={{
                  bgcolor: 'rgba(255,255,255,0.2)',
                  '&:hover': { bgcolor: 'rgba(255,255,255,0.3)' },
                }}
              >
                New Prescription
              </Button>
            </Stack>
          </Stack>
        </CardContent>
      </Card>

      {/* Prescriptions List */}
      <Stack spacing={2}>
        {prescriptionGroups.map((group) => {
          const active = group.medications.some(isActive);
          const interactions = group.medications.flatMap((m) => checkInteractions(m.medication));

          return (
            <Card key={group.id} sx={{ opacity: active ? 1 : 0.75 }}>
              <CardContent sx={{ p: 3 }}>
                <Stack
                  direction="row"
                  justifyContent="space-between"
                  alignItems="flex-start"
                  spacing={2}
                  sx={{ mb: 2 }}
                >
                  <Box>
                    <Stack direction="row" spacing={1} alignItems="center">
                      <Typography variant="subtitle1" fontWeight={700}>
                        Prescription
                      </Typography>
                      <Chip
                        label={active ? 'Active' : 'Finished'}
                        size="small"
                        variant="outlined"
                        sx={{ color: active ? 'success.main' : 'text.disabled' }}
                      />
                    </Stack>
                    <Typography variant="caption" color="text.secondary">
                      {group.date ? format(parseISO(group.date), 'd MMM yyyy') : ''} ·{' '}
                      {group.medications.length} medication
                      {group.medications.length === 1 ? '' : 's'}
                    </Typography>
                  </Box>

                  {/* The whole sheet, in one action each. Printing what you had
                      just written used to mean going into select mode and
                      ticking the medications back out of the list. */}
                  <Stack direction="row" spacing={0.5}>
                    <Tooltip title="Print prescription">
                      <IconButton
                        size="small"
                        onClick={() => handlePrintMultiple(group.medications)}
                      >
                        <PrintIcon sx={{ fontSize: 18 }} />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title="Save as PDF">
                      <IconButton size="small" onClick={() => handleDownloadPDF(group.medications)}>
                        <PictureAsPdfIcon sx={{ fontSize: 18 }} />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title="Send on WhatsApp">
                      <IconButton
                        size="small"
                        onClick={() => handleShareWhatsApp(group.medications)}
                      >
                        <WhatsAppIcon sx={{ fontSize: 18 }} />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title="Refill — re-issue this whole prescription from today">
                      <IconButton size="small" onClick={() => handleRefillGroup(group)}>
                        <RefreshIcon sx={{ fontSize: 18 }} />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title="Edit">
                      <IconButton size="small" onClick={() => handleEdit(group.medications[0])}>
                        <EditIcon sx={{ fontSize: 18 }} />
                      </IconButton>
                    </Tooltip>
                  </Stack>
                </Stack>

                {interactions.length > 0 && (
                  <Alert severity="warning" sx={{ mb: 2 }}>
                    {interactions.join(' · ')}
                  </Alert>
                )}

                <Stack divider={<Divider />}>
                  {group.medications.map((item) => {
                    const daysRemaining = getDaysRemaining(item);
                    return (
                      <Stack
                        key={item.id}
                        direction="row"
                        spacing={2}
                        alignItems="center"
                        sx={{ py: 1.25 }}
                      >
                        <MedicationIcon sx={{ fontSize: 18, color: 'text.disabled' }} />
                        <Box sx={{ flex: 1, minWidth: 0 }}>
                          <Typography variant="body2" fontWeight={600}>
                            {item.medication}
                          </Typography>
                          <Typography variant="caption" color="text.secondary">
                            {[item.dosage, item.frequency].filter(Boolean).join(' · ')}
                            {item.instructions ? ` · ${item.instructions}` : ''}
                          </Typography>
                        </Box>
                        <Typography variant="caption" color="text.secondary" sx={{ flexShrink: 0 }}>
                          {isActive(item) && daysRemaining > 0
                            ? `${daysRemaining} day${daysRemaining === 1 ? '' : 's'} left`
                            : 'Finished'}
                        </Typography>
                        <Tooltip title="Remove this medication">
                          <IconButton size="small" onClick={() => handleDeleteClick(item.id)}>
                            <DeleteIcon sx={{ fontSize: 16 }} />
                          </IconButton>
                        </Tooltip>
                      </Stack>
                    );
                  })}
                </Stack>
              </CardContent>
            </Card>
          );
        })}

        {items.length === 0 && (
          <EmptyState
            type="prescriptions"
            actionLabel="New Prescription"
            onAction={() => setOpen(true)}
          />
        )}
      </Stack>

      {/* Editor Dialog */}
      <PrescriptionEditor
        open={open}
        onClose={handleClose}
        onSave={handleSave}
        editPrescription={editPrescription}
        patient={patient}
      />

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={deleteDialog.open}
        onClose={() => setDeleteDialog({ open: false, id: null })}
        onConfirm={handleDeleteConfirm}
        title="Delete Prescription"
        message="Are you sure you want to delete this prescription? This action cannot be undone."
        confirmText="Delete"
        variant="danger"
      />

      {/* Snackbar */}
      <Snackbar
        open={snackbar.open}
        autoHideDuration={3000}
        onClose={() => setSnackbar({ ...snackbar, open: false })}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert
          onClose={() => setSnackbar({ ...snackbar, open: false })}
          severity={snackbar.severity}
          variant="filled"
        >
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}

export default Prescriptions;
