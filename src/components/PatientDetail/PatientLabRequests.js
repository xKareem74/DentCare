import React, { useEffect, useState, useCallback } from 'react';
import {
  Box,
  Button,
  Card,
  CardContent,
  FormControl,
  IconButton,
  MenuItem,
  Select,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import EditIcon from '@mui/icons-material/Edit';
import DeleteIcon from '@mui/icons-material/Delete';
import PrintIcon from '@mui/icons-material/Print';
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdf';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import ScienceIcon from '@mui/icons-material/Science';
import { format, parseISO, isValid } from 'date-fns';
import { motion, AnimatePresence } from 'framer-motion';
import {
  getLabRequestsAsync,
  addLabRequest,
  updateLabRequest,
  deleteLabRequest,
  getLabsAsync,
} from '../../services/database';
import LabRequestEditor from '../LabRequests/LabRequestEditor';
import {
  printLabRequest,
  downloadLabRequestPDF,
  shareLabRequestToWhatsApp,
} from '../LabRequests/LabRequestPrint';
import ConfirmDialog from '../Common/ConfirmDialog';
import EmptyState from '../Common/EmptyState';
import { useClinicInfoContext } from '../../contexts/ClinicInfoContext';
import { bidiTextSx } from '../../utils/bidi';

const statusConfig = {
  pending: { label: 'Pending', color: 'text.secondary', bg: 'action.hover' },
  sent: { label: 'Sent', color: '#3b82f6', bg: '#dbeafe' },
  in_progress: { label: 'In Progress', color: '#f59e0b', bg: '#fef3c7' },
  ready: { label: 'Ready', color: '#8b5cf6', bg: '#ede9fe' },
  received: { label: 'Received', color: '#10b981', bg: '#d1fae5' },
  delivered: { label: 'Delivered', color: '#059669', bg: '#a7f3d0' },
};

function PatientLabRequests({ patientId, patientName }) {
  const { clinicInfo } = useClinicInfoContext();
  const [requests, setRequests] = useState([]);
  const [labs, setLabs] = useState([]);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingRequest, setEditingRequest] = useState(null);
  const [deleteDialog, setDeleteDialog] = useState({ open: false, request: null });

  const loadData = useCallback(async () => {
    const [requestsData, labsData] = await Promise.all([
      getLabRequestsAsync(patientId),
      getLabsAsync(),
    ]);
    setRequests(requestsData);
    setLabs(labsData);
  }, [patientId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleAddNew = () => {
    setEditingRequest(null);
    setEditorOpen(true);
  };

  const handleEdit = (request) => {
    setEditingRequest(request);
    setEditorOpen(true);
  };

  const handleSave = async (request) => {
    const requestWithPatient = { ...request, patient_id: patientId };
    if (editingRequest) {
      await updateLabRequest(editingRequest.id, requestWithPatient);
    } else {
      await addLabRequest(requestWithPatient);
    }
    setEditorOpen(false);
    setEditingRequest(null);
    loadData();
  };

  const handleDelete = (request) => {
    setDeleteDialog({ open: true, request });
  };

  const confirmDelete = async () => {
    if (deleteDialog.request) {
      await deleteLabRequest(deleteDialog.request.id);
      loadData();
    }
    setDeleteDialog({ open: false, request: null });
  };

  // The PDF and WhatsApp routines already existed and were reachable from the
  // clinic-wide Lab Requests page; this tab only ever offered Print, so from a
  // patient's record the same work order could not be sent to the lab at all.
  const withPatient = (request) => ({ ...request, patient_name: patientName });

  const handlePrint = (request) =>
    printLabRequest(withPatient(request), clinicInfo).catch((error) => {
      console.error('Failed to print lab request:', error);
    });
  const handleDownloadPDF = (request) => downloadLabRequestPDF(withPatient(request), clinicInfo);
  const handleWhatsApp = (request) => shareLabRequestToWhatsApp(withPatient(request), clinicInfo);

  const handleStatusChange = async (request, newStatus) => {
    const updates = { ...request, status: newStatus };
    if (newStatus === 'sent' && !request.sent_date) {
      updates.sent_date = format(new Date(), 'yyyy-MM-dd');
    }
    if (newStatus === 'received' && !request.received_date) {
      updates.received_date = format(new Date(), 'yyyy-MM-dd');
    }
    await updateLabRequest(request.id, updates);
    loadData();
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

  // Create a fake patients array with just this patient for the editor
  const patients = [
    {
      id: patientId,
      first_name: patientName?.split(' ')[0] || '',
      last_name: patientName?.split(' ').slice(1).join(' ') || '',
    },
  ];

  return (
    <Box>
      {/* Header */}
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 3 }}>
        <Typography variant="h6" fontWeight={600}>
          Lab Requests
        </Typography>
        <Button
          variant="contained"
          startIcon={<AddIcon />}
          onClick={handleAddNew}
          size="small"
          sx={{ borderRadius: 2 }}
        >
          New Request
        </Button>
      </Stack>

      {/* Requests List */}
      {requests.length === 0 ? (
        <EmptyState
          icon={<ScienceIcon sx={{ fontSize: 48 }} />}
          title="No lab requests"
          description="Create a lab request for crowns, bridges, dentures, etc."
          action={
            <Button variant="contained" startIcon={<AddIcon />} onClick={handleAddNew}>
              New Request
            </Button>
          }
        />
      ) : (
        <Stack spacing={2}>
          <AnimatePresence>
            {requests.map((request) => {
              const status = statusConfig[request.status] || statusConfig.pending;
              return (
                <motion.div
                  key={request.id}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -20 }}
                >
                  <Card sx={{ borderRadius: 2 }}>
                    <CardContent>
                      <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
                        <Box sx={{ flex: 1 }}>
                          <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 1 }}>
                            <Typography variant="subtitle1" fontWeight={600}>
                              {request.request_type}
                            </Typography>
                            <FormControl size="small" sx={{ minWidth: 110 }}>
                              <Select
                                value={request.status || 'pending'}
                                onChange={(e) => handleStatusChange(request, e.target.value)}
                                sx={{
                                  bgcolor: status.bg,
                                  color: status.color,
                                  fontWeight: 500,
                                  fontSize: '0.75rem',
                                  '& .MuiSelect-select': { py: 0.25, px: 1 },
                                }}
                              >
                                {Object.entries(statusConfig).map(([key, config]) => (
                                  <MenuItem key={key} value={key}>
                                    {config.label}
                                  </MenuItem>
                                ))}
                              </Select>
                            </FormControl>
                          </Stack>

                          <Stack direction="row" spacing={3} sx={{ mb: 1 }}>
                            {request.teeth && (
                              <Typography variant="body2" color="text.secondary">
                                <strong>Teeth:</strong> {request.teeth}
                              </Typography>
                            )}
                            {request.shade && (
                              <Typography variant="body2" color="text.secondary">
                                <strong>Shade:</strong> {request.shade}
                              </Typography>
                            )}
                            {request.material && (
                              <Typography variant="body2" color="text.secondary">
                                <strong>Material:</strong> {request.material}
                              </Typography>
                            )}
                          </Stack>

                          <Stack direction="row" spacing={3}>
                            <Typography variant="body2" color="text.secondary">
                              <strong>Lab:</strong> {request.lab_name || '—'}
                            </Typography>
                            <Typography variant="body2" color="text.secondary">
                              <strong>Due:</strong> {formatDate(request.due_date)}
                            </Typography>
                            {request.cost && (
                              <Typography variant="body2" color="text.secondary">
                                <strong>Cost:</strong> ${request.cost}
                              </Typography>
                            )}
                          </Stack>

                          {request.special_instructions && (
                            <Typography
                              variant="body2"
                              sx={{
                                mt: 1,
                                fontStyle: 'italic',
                                color: 'text.secondary',
                                ...bidiTextSx,
                              }}
                            >
                              {request.special_instructions}
                            </Typography>
                          )}
                        </Box>

                        <Stack direction="row" spacing={0.5}>
                          <Tooltip title="Print">
                            <IconButton size="small" onClick={() => handlePrint(request)}>
                              <PrintIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title="Save as PDF">
                            <IconButton size="small" onClick={() => handleDownloadPDF(request)}>
                              <PictureAsPdfIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title="Send to lab on WhatsApp">
                            <IconButton size="small" onClick={() => handleWhatsApp(request)}>
                              <WhatsAppIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                          <IconButton size="small" onClick={() => handleEdit(request)}>
                            <EditIcon fontSize="small" />
                          </IconButton>
                          <IconButton
                            aria-label="Delete request"
                            size="small"
                            color="error"
                            onClick={() => handleDelete(request)}
                          >
                            <DeleteIcon fontSize="small" />
                          </IconButton>
                        </Stack>
                      </Stack>
                    </CardContent>
                  </Card>
                </motion.div>
              );
            })}
          </AnimatePresence>
        </Stack>
      )}

      {/* Editor Dialog */}
      <LabRequestEditor
        open={editorOpen}
        onClose={() => {
          setEditorOpen(false);
          setEditingRequest(null);
        }}
        onSave={handleSave}
        request={editingRequest}
        labs={labs}
        patients={patients}
      />

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={deleteDialog.open}
        title="Delete Lab Request"
        message="Are you sure you want to delete this lab request? This action cannot be undone."
        confirmText="Delete"
        confirmColor="error"
        onConfirm={confirmDelete}
        onCancel={() => setDeleteDialog({ open: false, request: null })}
      />
    </Box>
  );
}

export default PatientLabRequests;
