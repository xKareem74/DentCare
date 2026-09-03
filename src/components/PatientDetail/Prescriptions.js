import React, { useEffect, useState } from 'react';
import { clickable } from '../../utils/clickable';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  Chip,
  Collapse,
  Divider,
  Grid,
  IconButton,
  LinearProgress,
  Snackbar,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/Delete';
import EditIcon from '@mui/icons-material/Edit';
import PrintIcon from '@mui/icons-material/Print';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import RefreshIcon from '@mui/icons-material/Refresh';
import MedicationIcon from '@mui/icons-material/Medication';
import WarningIcon from '@mui/icons-material/Warning';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import ScheduleIcon from '@mui/icons-material/Schedule';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import CheckBoxOutlineBlankIcon from '@mui/icons-material/CheckBoxOutlineBlank';
import CheckBoxIcon from '@mui/icons-material/CheckBox';
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdf';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import { format, parseISO, isValid, isPast, isFuture, differenceInDays, addDays } from 'date-fns';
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

// Drug interaction warnings (simplified example)
const drugInteractions = {
  Ibuprofen: ['Aspirin', 'Warfarin', 'Blood Thinners'],
  Amoxicillin: ['Methotrexate'],
  Metronidazole: ['Alcohol', 'Warfarin'],
  Clindamycin: ['Erythromycin'],
};

function Prescriptions({ patientId, patientName }) {
  const { clinicInfo } = useClinicInfoContext();
  const [items, setItems] = useState([]);
  const [open, setOpen] = useState(false);
  const [editPrescription, setEditPrescription] = useState(null);
  const [deleteDialog, setDeleteDialog] = useState({ open: false, id: null });
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' });
  const [expandedId, setExpandedId] = useState(null);
  const [selectedItems, setSelectedItems] = useState([]);
  const [selectMode, setSelectMode] = useState(false);

  const loadItems = async () => {
    const data = await getPrescriptionsAsync(patientId);
    // Sort by active status and start date
    data.sort((a, b) => {
      const aActive = isActive(a);
      const bActive = isActive(b);
      if (aActive !== bActive) return bActive - aActive;
      return new Date(b.start_date || 0) - new Date(a.start_date || 0);
    });
    setItems(data);
  };

  useEffect(() => {
    loadItems();
  }, [patientId]);

  const handleSave = (prescription, prescriptionId) => {
    if (prescriptionId) {
      updatePrescription(prescriptionId, prescription);
    } else {
      addPrescription(patientId, prescription);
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

  const handleDeleteConfirm = () => {
    if (deleteDialog.id) {
      deletePrescription(deleteDialog.id);
      loadItems();
      setSnackbar({ open: true, message: 'Prescription deleted', severity: 'info' });
    }
    setDeleteDialog({ open: false, id: null });
  };

  const handleRefill = (item) => {
    // Create a new prescription based on the existing one
    const newStartDate = format(new Date(), 'yyyy-MM-dd');
    const duration =
      item.end_date && item.start_date
        ? differenceInDays(parseISO(item.end_date), parseISO(item.start_date))
        : 7;
    const newEndDate = format(addDays(new Date(), duration), 'yyyy-MM-dd');

    addPrescription(patientId, {
      ...item,
      start_date: newStartDate,
      end_date: newEndDate,
      refill_of: item.id,
    });
    loadItems();
    setSnackbar({ open: true, message: 'Refill prescription created', severity: 'success' });
  };

  const handleDuplicate = (item) => {
    addPrescription(patientId, {
      medication: item.medication,
      dosage: item.dosage,
      frequency: item.frequency,
      instructions: item.instructions,
      start_date: format(new Date(), 'yyyy-MM-dd'),
      end_date: '',
    });
    loadItems();
    setSnackbar({ open: true, message: 'Prescription duplicated', severity: 'success' });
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

  const getProgress = (item) => {
    if (!item.start_date || !item.end_date) return null;
    try {
      const start = parseISO(item.start_date);
      const end = parseISO(item.end_date);
      if (!isValid(start) || !isValid(end)) return null;
      const total = differenceInDays(end, start);
      const elapsed = differenceInDays(new Date(), start);
      return Math.min(100, Math.max(0, (elapsed / total) * 100));
    } catch {
      return null;
    }
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return '—';
    try {
      const date = parseISO(dateStr);
      return isValid(date) ? format(date, 'MMM d, yyyy') : dateStr;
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
  const toggleSelectItem = (itemId) => {
    setSelectedItems((prev) =>
      prev.includes(itemId) ? prev.filter((id) => id !== itemId) : [...prev, itemId]
    );
  };

  // Select/deselect all
  const toggleSelectAll = () => {
    if (selectedItems.length === items.length) {
      setSelectedItems([]);
    } else {
      setSelectedItems(items.map((item) => item.id));
    }
  };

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
              border-bottom: 3px solid #667eea; 
              padding-bottom: 15px; 
              margin-bottom: 20px;
              display: flex;
              justify-content: space-between;
              align-items: flex-start;
            }
            .header h1 { color: #667eea; margin: 0 0 3px 0; font-size: 20px; }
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
            .rx-symbol { font-size: 28px; color: #667eea; font-weight: bold; }
            .rx-number { 
              background: #667eea; 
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
              border-left: 3px solid #f59e0b;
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
            .footer-note { color: #94a3b8; font-size: 10px; max-width: 300px; }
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
              <span style="font-size: 10px; color: #666;">Date: ${format(new Date(), 'MMM d, yyyy')}</span>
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

  const handlePrint = (item) => {
    handlePrintMultiple([item]);
  };

  const handlePrintSelected = () => {
    const selectedPrescriptions = items.filter((item) => selectedItems.includes(item.id));
    if (selectedPrescriptions.length > 0) {
      handlePrintMultiple(selectedPrescriptions);
      setSelectedItems([]);
      setSelectMode(false);
    }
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
              border-bottom: 3px solid #667eea; 
              padding-bottom: 15px; 
              margin-bottom: 20px;
              display: flex;
              justify-content: space-between;
              align-items: flex-start;
            }
            .header h1 { color: #667eea; margin: 0 0 3px 0; font-size: 20px; }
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
            .rx-symbol { font-size: 28px; color: #667eea; font-weight: bold; }
            .rx-number { 
              background: #667eea; 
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
              border-left: 3px solid #f59e0b;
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
              <span style="font-size: 10px; color: #666;">Date: ${format(new Date(), 'MMM d, yyyy')}</span>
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
    const filename = `Prescription_${patientName?.replace(/\s+/g, '_') || 'Patient'}_${format(new Date(), 'yyyyMMdd')}.pdf`;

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
Date: ${format(new Date(), 'MMM d, yyyy')}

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
          background: 'linear-gradient(135deg, #8b5cf6 0%, #a855f7 100%)',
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
                  icon={<WarningIcon sx={{ color: '#fbbf24 !important' }} />}
                  label={`${expiringSoon.length} expiring soon`}
                  sx={{ bgcolor: 'rgba(251, 191, 36, 0.2)', color: 'white', fontWeight: 500 }}
                />
              )}
              {items.length > 0 && (
                <Button
                  variant={selectMode ? 'contained' : 'outlined'}
                  size="small"
                  onClick={() => {
                    setSelectMode(!selectMode);
                    if (selectMode) setSelectedItems([]);
                  }}
                  sx={{
                    borderColor: 'rgba(255,255,255,0.5)',
                    color: 'white',
                    bgcolor: selectMode ? 'rgba(255,255,255,0.2)' : 'transparent',
                    '&:hover': { bgcolor: 'rgba(255,255,255,0.2)', borderColor: 'white' },
                  }}
                >
                  {selectMode ? 'Cancel' : 'Select'}
                </Button>
              )}
              {selectMode && selectedItems.length > 0 && (
                <Button
                  startIcon={<PrintIcon />}
                  variant="contained"
                  onClick={handlePrintSelected}
                  sx={{
                    bgcolor: 'rgba(255,255,255,0.3)',
                    '&:hover': { bgcolor: 'rgba(255,255,255,0.4)' },
                  }}
                >
                  Print {selectedItems.length}
                </Button>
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
        {items.map((item) => {
          const active = isActive(item);
          const daysRemaining = getDaysRemaining(item);
          const progress = getProgress(item);
          const isExpanded = expandedId === item.id;
          const interactions = checkInteractions(item.medication);

          return (
            <Card
              key={item.id}
              sx={{
                borderRadius: 3,
                borderLeft: `4px solid ${active ? '#8b5cf6' : '#cbd5e1'}`,
                opacity: active ? 1 : 0.7,
                transition: 'all 0.2s',
                '&:hover': { boxShadow: 3, opacity: 1 },
              }}
            >
              <CardContent sx={{ pb: 1.5 }}>
                <Stack spacing={1.5}>
                  {/* Main Row */}
                  <Stack direction="row" spacing={2} alignItems="flex-start">
                    {/* Selection Checkbox */}
                    {selectMode && (
                      <Checkbox
                        checked={selectedItems.includes(item.id)}
                        onChange={() => toggleSelectItem(item.id)}
                        sx={{
                          p: 0,
                          color: '#8b5cf6',
                          '&.Mui-checked': { color: '#8b5cf6' },
                        }}
                      />
                    )}
                    <Box
                      sx={{
                        width: 48,
                        height: 48,
                        borderRadius: 2,
                        background: active
                          ? 'linear-gradient(135deg, #8b5cf6 0%, #a855f7 100%)'
                          : 'divider',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                        cursor: selectMode ? 'pointer' : 'default',
                      }}
                      {...clickable(selectMode ? () => toggleSelectItem(item.id) : undefined)}
                    >
                      <MedicationIcon
                        sx={{ color: active ? 'white' : 'text.disabled', fontSize: 24 }}
                      />
                    </Box>

                    <Box sx={{ flex: 1 }}>
                      <Stack
                        direction="row"
                        spacing={1}
                        alignItems="center"
                        flexWrap="wrap"
                        useFlexGap
                      >
                        <Typography variant="subtitle1" fontWeight={600}>
                          {item.medication}
                        </Typography>
                        {active ? (
                          <Chip
                            icon={<CheckCircleIcon sx={{ fontSize: 14 }} />}
                            label="Active"
                            size="small"
                            sx={{
                              bgcolor: '#dcfce7',
                              color: '#16a34a',
                              fontWeight: 500,
                              fontSize: 11,
                              height: 22,
                            }}
                          />
                        ) : (
                          <Chip
                            label="Completed"
                            size="small"
                            sx={{
                              bgcolor: 'action.hover',
                              color: 'text.secondary',
                              fontWeight: 500,
                              fontSize: 11,
                              height: 22,
                            }}
                          />
                        )}
                        {interactions.length > 0 && (
                          <Tooltip title={`Possible interaction with: ${interactions.join(', ')}`}>
                            <Chip
                              icon={
                                <WarningIcon sx={{ fontSize: 14, color: '#f59e0b !important' }} />
                              }
                              label="Interaction"
                              size="small"
                              sx={{
                                bgcolor: '#fef3c7',
                                color: '#b45309',
                                fontWeight: 500,
                                fontSize: 11,
                                height: 22,
                              }}
                            />
                          </Tooltip>
                        )}
                      </Stack>

                      <Stack
                        direction="row"
                        spacing={1.5}
                        sx={{ mt: 1 }}
                        flexWrap="wrap"
                        useFlexGap
                      >
                        <Chip
                          label={item.dosage}
                          size="small"
                          sx={{
                            bgcolor: '#f0fdf4',
                            color: '#16a34a',
                            fontWeight: 500,
                            fontSize: 11,
                          }}
                        />
                        <Chip
                          label={item.frequency}
                          size="small"
                          sx={{
                            bgcolor: '#eff6ff',
                            color: '#2563eb',
                            fontWeight: 500,
                            fontSize: 11,
                          }}
                        />
                        {daysRemaining !== null && daysRemaining >= 0 && (
                          <Chip
                            icon={<ScheduleIcon sx={{ fontSize: 14 }} />}
                            label={
                              daysRemaining === 0 ? 'Ends today' : `${daysRemaining} days left`
                            }
                            size="small"
                            sx={{
                              bgcolor: daysRemaining <= 3 ? '#fef2f2' : 'action.hover',
                              color: daysRemaining <= 3 ? '#dc2626' : 'text.secondary',
                              fontWeight: 500,
                              fontSize: 11,
                            }}
                          />
                        )}
                      </Stack>

                      {/* Progress Bar */}
                      {progress !== null && active && (
                        <Box sx={{ mt: 1.5 }}>
                          <Stack
                            direction="row"
                            justifyContent="space-between"
                            alignItems="center"
                            sx={{ mb: 0.5 }}
                          >
                            <Typography variant="caption" color="text.secondary">
                              {formatDate(item.start_date)} → {formatDate(item.end_date)}
                            </Typography>
                            <Typography variant="caption" color="text.secondary">
                              {Math.round(progress)}%
                            </Typography>
                          </Stack>
                          <LinearProgress
                            variant="determinate"
                            value={progress}
                            sx={{
                              height: 6,
                              borderRadius: 3,
                              bgcolor: 'divider',
                              '& .MuiLinearProgress-bar': {
                                bgcolor: progress > 80 ? '#f59e0b' : '#8b5cf6',
                                borderRadius: 3,
                              },
                            }}
                          />
                        </Box>
                      )}
                    </Box>

                    {/* Actions */}
                    <Stack direction="row" spacing={0.5} alignItems="center">
                      <Tooltip title="Print">
                        <IconButton size="small" onClick={() => handlePrint(item)}>
                          <PrintIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                      <Tooltip title="Save as PDF">
                        <IconButton size="small" onClick={() => handleDownloadPDF([item])}>
                          <PictureAsPdfIcon fontSize="small" sx={{ color: '#ef4444' }} />
                        </IconButton>
                      </Tooltip>
                      <Tooltip title="Share via WhatsApp">
                        <IconButton size="small" onClick={() => handleShareWhatsApp([item])}>
                          <WhatsAppIcon fontSize="small" sx={{ color: '#25d366' }} />
                        </IconButton>
                      </Tooltip>
                      <Tooltip title="Refill">
                        <IconButton
                          size="small"
                          color="secondary"
                          onClick={() => handleRefill(item)}
                        >
                          <RefreshIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                      <Tooltip title="Duplicate">
                        <IconButton size="small" onClick={() => handleDuplicate(item)}>
                          <ContentCopyIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                      <IconButton size="small" color="primary" onClick={() => handleEdit(item)}>
                        <EditIcon fontSize="small" />
                      </IconButton>
                      <IconButton
                        size="small"
                        color="error"
                        onClick={() => handleDeleteClick(item.id)}
                      >
                        <DeleteIcon fontSize="small" />
                      </IconButton>
                      <IconButton
                        size="small"
                        onClick={() => setExpandedId(isExpanded ? null : item.id)}
                      >
                        {isExpanded ? (
                          <ExpandLessIcon fontSize="small" />
                        ) : (
                          <ExpandMoreIcon fontSize="small" />
                        )}
                      </IconButton>
                    </Stack>
                  </Stack>

                  {/* Expanded Content */}
                  <Collapse in={isExpanded}>
                    <Divider sx={{ my: 1 }} />
                    <Grid container spacing={2}>
                      <Grid size={12}>
                        <Typography variant="caption" color="text.secondary">
                          Instructions
                        </Typography>
                        <Typography variant="body2">{item.instructions || '—'}</Typography>
                      </Grid>
                      <Grid size={{ xs: 6, sm: 3 }}>
                        <Typography variant="caption" color="text.secondary">
                          Start Date
                        </Typography>
                        <Typography variant="body2">{formatDate(item.start_date)}</Typography>
                      </Grid>
                      <Grid size={{ xs: 6, sm: 3 }}>
                        <Typography variant="caption" color="text.secondary">
                          End Date
                        </Typography>
                        <Typography variant="body2">{formatDate(item.end_date)}</Typography>
                      </Grid>
                      <Grid size={{ xs: 6, sm: 3 }}>
                        <Typography variant="caption" color="text.secondary">
                          Created
                        </Typography>
                        <Typography variant="body2">{formatDate(item.created_at)}</Typography>
                      </Grid>
                      <Grid size={{ xs: 6, sm: 3 }}>
                        <Typography variant="caption" color="text.secondary">
                          Prescription ID
                        </Typography>
                        <Typography variant="body2" sx={{ fontFamily: 'monospace' }}>
                          #{item.id}
                        </Typography>
                      </Grid>
                    </Grid>
                  </Collapse>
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
