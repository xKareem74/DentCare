import React, { useState, useEffect, useCallback } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  IconButton,
  Paper,
  Snackbar,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import PrintIcon from '@mui/icons-material/Print';
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdf';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import DeleteIcon from '@mui/icons-material/Delete';
import { format, parseISO, isValid } from 'date-fns';
import { motion, AnimatePresence } from 'framer-motion';
import { useClinicInfoContext } from '../../contexts/ClinicInfoContext';
import { useAuth } from '../../contexts/AuthContext';
import {
  getPatientInstructionsAsync,
  addPatientInstruction,
  deletePatientInstruction,
} from '../../services/database';
import ConfirmDialog from '../Common/ConfirmDialog';
import EmptyState from '../Common/EmptyState';
import InstructionIssueDialog from '../Instructions/InstructionIssueDialog';
import { getTemplateById, TEMPLATE_ICONS } from '../../data/instructionTemplates';
import {
  printInstruction,
  downloadInstructionPDF,
  shareInstructionViaWhatsApp,
} from '../Instructions/InstructionPrint';

const LANG_LABELS = { en: '🇬🇧 English', ar: '🇸🇦 Arabic', both: '📄 Bilingual' };

export default function PatientInstructions({ patientId, patient, suggestedTemplateId }) {
  const { clinicInfo } = useClinicInfoContext();
  const { user } = useAuth();
  const [records, setRecords] = useState([]);
  const [issueDialogOpen, setIssueDialogOpen] = useState(false);
  const [deleteDialog, setDeleteDialog] = useState({ open: false, id: null });
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' });
  const [pdfLoading, setPdfLoading] = useState(null); // id of record being processed

  const loadRecords = useCallback(async () => {
    const data = await getPatientInstructionsAsync(patientId);
    setRecords(data || []);
  }, [patientId]);

  useEffect(() => {
    loadRecords();
  }, [loadRecords]);

  const handleIssued = (payload) => {
    addPatientInstruction(patientId, {
      ...payload,
      issued_by: user?.id || null,
    });
    loadRecords();
    setSnackbar({
      open: true,
      message: 'Instructions recorded successfully.',
      severity: 'success',
    });
  };

  const handleDelete = async () => {
    if (deleteDialog.id) {
      await deletePatientInstruction(deleteDialog.id);
      loadRecords();
      setSnackbar({ open: true, message: 'Record deleted.', severity: 'info' });
    }
    setDeleteDialog({ open: false, id: null });
  };

  const handleReprint = (record) => {
    const tpl = getTemplateById(record.template_id);
    if (!tpl) return;
    printInstruction(patient, tpl, record.language, clinicInfo);
  };

  const handleRePDF = async (record) => {
    const tpl = getTemplateById(record.template_id);
    if (!tpl) return;
    setPdfLoading(record.id);
    try {
      await downloadInstructionPDF(patient, tpl, record.language, clinicInfo);
      setSnackbar({ open: true, message: 'PDF downloaded.', severity: 'success' });
    } catch {
      setSnackbar({ open: true, message: 'PDF generation failed.', severity: 'error' });
    } finally {
      setPdfLoading(null);
    }
  };

  const handleReWhatsApp = (record) => {
    const tpl = getTemplateById(record.template_id);
    if (!tpl) return;
    shareInstructionViaWhatsApp(patient, tpl, record.language, clinicInfo);
    setSnackbar({ open: true, message: 'WhatsApp opened.', severity: 'success' });
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return '';
    try {
      const d = parseISO(dateStr);
      return isValid(d) ? format(d, 'MMM d, yyyy h:mm a') : dateStr;
    } catch {
      return dateStr;
    }
  };

  return (
    <>
      <Card sx={{ borderRadius: 3 }}>
        <CardContent sx={{ p: 0 }}>
          {/* Header */}
          <Box sx={{ p: 2.5, borderBottom: '1px solid', borderColor: 'divider' }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Box>
                <Typography variant="h6" fontWeight={700}>
                  Patient Instructions
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Post-procedure care instructions issued to this patient
                </Typography>
              </Box>
              <Button
                variant="contained"
                startIcon={<AddIcon />}
                onClick={() => setIssueDialogOpen(true)}
                size="small"
              >
                Issue Instructions
              </Button>
            </Stack>
          </Box>

          {/* Records list */}
          <Box sx={{ p: 2 }}>
            {records.length === 0 ? (
              <EmptyState
                title="No instructions issued yet"
                subtitle="Issue post-procedure care instructions to be printed, downloaded as PDF, or sent via WhatsApp"
                actionLabel="Issue Instructions"
                onAction={() => setIssueDialogOpen(true)}
              />
            ) : (
              <Stack spacing={1.5}>
                <AnimatePresence>
                  {records.map((record, index) => {
                    const tpl = getTemplateById(record.template_id);
                    const color = tpl?.color || '#64748b';
                    return (
                      <motion.div
                        key={record.id}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, x: -20 }}
                        transition={{ delay: index * 0.03 }}
                      >
                        <Paper
                          elevation={0}
                          sx={{
                            p: 2,
                            borderRadius: 2,
                            border: '1px solid',
                            borderColor: 'divider',
                            transition: 'all 0.2s',
                            '&:hover': {
                              borderColor: color,
                              boxShadow: `0 2px 8px ${color}20`,
                            },
                          }}
                        >
                          <Stack direction="row" spacing={2} alignItems="flex-start">
                            {/* Template icon */}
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
                                fontSize: 18,
                              }}
                            >
                              {TEMPLATE_ICONS[record.template_id] || '📄'}
                            </Box>

                            <Box sx={{ flex: 1, minWidth: 0 }}>
                              <Stack
                                direction="row"
                                justifyContent="space-between"
                                alignItems="flex-start"
                              >
                                <Box sx={{ flex: 1, minWidth: 0 }}>
                                  <Stack
                                    direction="row"
                                    spacing={1}
                                    alignItems="center"
                                    flexWrap="wrap"
                                    useFlexGap
                                    sx={{ mb: 0.5 }}
                                  >
                                    <Typography variant="body2" fontWeight={700} noWrap>
                                      {record.template_name || tpl?.name || record.template_id}
                                    </Typography>
                                    {record.template_name_ar && (
                                      <Typography
                                        variant="caption"
                                        color="text.secondary"
                                        sx={{
                                          fontFamily: "'Tahoma','Arial Unicode MS',sans-serif",
                                        }}
                                        noWrap
                                      >
                                        {record.template_name_ar}
                                      </Typography>
                                    )}
                                  </Stack>
                                  <Stack
                                    direction="row"
                                    spacing={0.75}
                                    alignItems="center"
                                    flexWrap="wrap"
                                    useFlexGap
                                  >
                                    <Chip
                                      label={LANG_LABELS[record.language] || record.language}
                                      size="small"
                                      sx={{
                                        height: 18,
                                        fontSize: 10,
                                        fontWeight: 600,
                                        bgcolor: `${color}15`,
                                        color,
                                      }}
                                    />
                                    <Typography variant="caption" color="text.secondary">
                                      {formatDate(record.issued_at)}
                                    </Typography>
                                    {record.issued_by_name && (
                                      <Typography variant="caption" color="text.secondary">
                                        · {record.issued_by_name}
                                      </Typography>
                                    )}
                                  </Stack>
                                </Box>

                                {/* Quick re-distribute actions */}
                                <Stack direction="row" spacing={0.5} sx={{ flexShrink: 0, ml: 1 }}>
                                  <Tooltip title="Re-print">
                                    <IconButton
                                      size="small"
                                      onClick={() => handleReprint(record)}
                                      sx={{ opacity: 0.6, '&:hover': { opacity: 1 } }}
                                    >
                                      <PrintIcon fontSize="small" />
                                    </IconButton>
                                  </Tooltip>
                                  <Tooltip title="Re-download PDF">
                                    <IconButton
                                      size="small"
                                      onClick={() => handleRePDF(record)}
                                      disabled={pdfLoading === record.id}
                                      sx={{
                                        opacity: 0.6,
                                        '&:hover': { opacity: 1, color: 'error.main' },
                                      }}
                                    >
                                      <PictureAsPdfIcon fontSize="small" />
                                    </IconButton>
                                  </Tooltip>
                                  <Tooltip
                                    title={
                                      patient?.phone
                                        ? `Send to ${patient.phone}`
                                        : 'Send via WhatsApp'
                                    }
                                  >
                                    <IconButton
                                      size="small"
                                      onClick={() => handleReWhatsApp(record)}
                                      sx={{
                                        opacity: 0.6,
                                        '&:hover': { opacity: 1, color: '#25D366' },
                                      }}
                                    >
                                      <WhatsAppIcon fontSize="small" />
                                    </IconButton>
                                  </Tooltip>
                                  <Tooltip title="Delete record">
                                    <IconButton
                                      size="small"
                                      color="error"
                                      onClick={() => setDeleteDialog({ open: true, id: record.id })}
                                      sx={{ opacity: 0.6, '&:hover': { opacity: 1 } }}
                                    >
                                      <DeleteIcon fontSize="small" />
                                    </IconButton>
                                  </Tooltip>
                                </Stack>
                              </Stack>

                              {record.custom_note && (
                                <Typography
                                  variant="caption"
                                  color="text.secondary"
                                  sx={{ display: 'block', mt: 0.75, fontStyle: 'italic' }}
                                >
                                  Note: {record.custom_note}
                                </Typography>
                              )}
                            </Box>
                          </Stack>
                        </Paper>
                      </motion.div>
                    );
                  })}
                </AnimatePresence>
              </Stack>
            )}
          </Box>
        </CardContent>
      </Card>

      {/* Issue Dialog */}
      <InstructionIssueDialog
        open={issueDialogOpen}
        onClose={() => setIssueDialogOpen(false)}
        patient={patient}
        clinicInfo={clinicInfo}
        suggestedTemplateId={suggestedTemplateId}
        onIssued={handleIssued}
      />

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={deleteDialog.open}
        onClose={() => setDeleteDialog({ open: false, id: null })}
        onConfirm={handleDelete}
        title="Delete Instruction Record"
        message="Remove this record from the patient's history? This won't recall any PDFs already sent."
        confirmText="Delete"
        variant="danger"
      />

      <Snackbar
        open={snackbar.open}
        autoHideDuration={3000}
        onClose={() => setSnackbar((s) => ({ ...s, open: false }))}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert
          onClose={() => setSnackbar((s) => ({ ...s, open: false }))}
          severity={snackbar.severity}
          variant="filled"
          sx={{ borderRadius: 2 }}
        >
          {snackbar.message}
        </Alert>
      </Snackbar>
    </>
  );
}
