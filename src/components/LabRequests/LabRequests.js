import React, { useEffect, useState, useCallback } from 'react';
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  FormControl,
  Grid,
  IconButton,
  InputAdornment,
  InputLabel,
  LinearProgress,
  MenuItem,
  Paper,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import SearchIcon from '@mui/icons-material/Search';
import EditIcon from '@mui/icons-material/Edit';
import DeleteIcon from '@mui/icons-material/Delete';
import PrintIcon from '@mui/icons-material/Print';
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdf';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import ScienceIcon from '@mui/icons-material/Science';
import BusinessIcon from '@mui/icons-material/Business';
import { useNavigate } from 'react-router-dom';
import { format, parseISO, isValid } from 'date-fns';
import { motion } from 'framer-motion';
import {
  getLabRequestsAsync,
  addLabRequest,
  updateLabRequest,
  deleteLabRequest,
  getLabsAsync,
  getPatientsAsync,
} from '../../services/database';
import LabRequestEditor from './LabRequestEditor';
import { useDataSync } from '../../hooks/useDataSync';
import LabDirectory from './LabDirectory';
import {
  printLabRequest,
  downloadLabRequestPDF,
  shareLabRequestToWhatsApp,
} from './LabRequestPrint';
import ConfirmDialog from '../Common/ConfirmDialog';
import EmptyState from '../Common/EmptyState';
import { gradients, colors, animations } from '../../theme';
import { useClinicInfoContext } from '../../contexts/ClinicInfoContext';

const statusConfig = {
  pending: { label: 'Pending', color: 'text.secondary', bg: 'action.hover' },
  sent: { label: 'Sent', color: '#3b82f6', bg: '#dbeafe' },
  in_progress: { label: 'In Progress', color: '#f59e0b', bg: '#fef3c7' },
  ready: { label: 'Ready', color: '#8b5cf6', bg: '#ede9fe' },
  received: { label: 'Received', color: '#10b981', bg: '#d1fae5' },
  delivered: { label: 'Delivered', color: '#059669', bg: '#a7f3d0' },
};

const requestTypes = [
  'Crown',
  'Bridge',
  'Denture',
  'Partial Denture',
  'Implant Crown',
  'Veneer',
  'Night Guard',
  'Retainer',
  'Other',
];

function LabRequests() {
  const navigate = useNavigate();
  const { clinicInfo } = useClinicInfoContext();
  const [requests, setRequests] = useState([]);
  const [labs, setLabs] = useState([]);
  const [patients, setPatients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingRequest, setEditingRequest] = useState(null);
  const [labDirectoryOpen, setLabDirectoryOpen] = useState(false);
  const [deleteDialog, setDeleteDialog] = useState({ open: false, request: null });

  const loadData = async () => {
    setLoading(true);
    const [requestsData, labsData, patientsData] = await Promise.all([
      getLabRequestsAsync(),
      getLabsAsync(),
      getPatientsAsync(),
    ]);
    setRequests(requestsData);
    setLabs(labsData);
    setPatients(patientsData);
    setLoading(false);
  };

  useEffect(() => {
    loadData();
  }, []);

  useDataSync(loadData);

  const handleAddNew = () => {
    setEditingRequest(null);
    setEditorOpen(true);
  };

  const handleEdit = (request) => {
    setEditingRequest(request);
    setEditorOpen(true);
  };

  const handleSave = (request) => {
    if (editingRequest) {
      updateLabRequest(editingRequest.id, request);
    } else {
      addLabRequest(request);
    }
    setEditorOpen(false);
    setEditingRequest(null);
    loadData();
  };

  const handleDelete = (request) => {
    setDeleteDialog({ open: true, request });
  };

  const confirmDelete = () => {
    if (deleteDialog.request) {
      deleteLabRequest(deleteDialog.request.id);
      loadData();
    }
    setDeleteDialog({ open: false, request: null });
  };

  const handlePrint = async (request) => {
    printLabRequest(request, clinicInfo);
  };

  const handleDownloadPDF = async (request) => {
    try {
      await downloadLabRequestPDF(request, clinicInfo);
    } catch (error) {
      console.error('Failed to download PDF:', error);
    }
  };

  const handleShareWhatsApp = async (request) => {
    try {
      await shareLabRequestToWhatsApp(request, clinicInfo);
    } catch (error) {
      console.error('Failed to share to WhatsApp:', error);
    }
  };

  const handleStatusChange = (request, newStatus) => {
    const updates = { ...request, status: newStatus };
    if (newStatus === 'sent' && !request.sent_date) {
      updates.sent_date = format(new Date(), 'yyyy-MM-dd');
    }
    if (newStatus === 'received' && !request.received_date) {
      updates.received_date = format(new Date(), 'yyyy-MM-dd');
    }
    updateLabRequest(request.id, updates);
    loadData();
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

  const getPatientName = (patientId) => {
    const patient = patients.find((p) => p.id === patientId);
    return patient ? `${patient.first_name} ${patient.last_name}` : `Patient #${patientId}`;
  };

  const filteredRequests = requests.filter((req) => {
    const matchesSearch =
      !search ||
      req.patient_name?.toLowerCase().includes(search.toLowerCase()) ||
      req.lab_name?.toLowerCase().includes(search.toLowerCase()) ||
      req.request_type?.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = statusFilter === 'all' || req.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const pendingCount = requests.filter((r) => !['received', 'delivered'].includes(r.status)).length;

  if (loading) {
    return (
      <Box sx={{ p: 3 }}>
        <LinearProgress />
      </Box>
    );
  }

  return (
    <motion.div
      initial="hidden"
      animate="visible"
      variants={animations.container}
      style={{ padding: 24 }}
    >
      {/* Enhanced Header */}
      <motion.div variants={animations.header}>
        <Paper
          elevation={0}
          sx={{
            p: 3,
            mb: 3,
            borderRadius: 4,
            background: 'linear-gradient(135deg, #6366F1 0%, #8B5CF6 50%, #A855F7 100%)',
            color: 'white',
            position: 'relative',
            overflow: 'hidden',
            '&::before': {
              content: '""',
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              background:
                'radial-gradient(circle at 30% 50%, rgba(255,255,255,0.15) 0%, transparent 50%)',
              pointerEvents: 'none',
            },
            '&::after': {
              content: '""',
              position: 'absolute',
              top: -50,
              right: -50,
              width: 150,
              height: 150,
              borderRadius: '50%',
              background: 'rgba(255,255,255,0.08)',
              pointerEvents: 'none',
            },
          }}
        >
          <Stack
            direction="row"
            justifyContent="space-between"
            alignItems="center"
            sx={{ position: 'relative', zIndex: 1 }}
          >
            <Stack direction="row" spacing={2} alignItems="center">
              <motion.div
                initial={{ scale: 0, rotate: -180 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ delay: 0, duration: 0.25, type: 'tween', ease: 'easeOut' }}
              >
                <Box
                  sx={{
                    width: 52,
                    height: 52,
                    borderRadius: 3,
                    background: 'rgba(255,255,255,0.2)',
                    backdropFilter: 'blur(10px)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    boxShadow: '0 4px 15px rgba(0,0,0,0.1)',
                  }}
                >
                  <ScienceIcon sx={{ fontSize: 28 }} />
                </Box>
              </motion.div>
              <Box>
                <motion.div
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0, duration: 0.2 }}
                >
                  <Typography variant="h4" fontWeight={800} sx={{ letterSpacing: '-0.02em' }}>
                    Lab Requests
                  </Typography>
                </motion.div>
                <motion.div
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.03, duration: 0.2 }}
                >
                  <Typography variant="body2" sx={{ opacity: 0.9 }}>
                    {requests.length} total requests
                  </Typography>
                </motion.div>
              </Box>
            </Stack>
            <motion.div
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: 0.4, duration: 0.3 }}
            >
              <Stack direction="row" spacing={1.5}>
                <Button
                  component={motion.button}
                  whileHover={{ scale: 1.03, y: -2 }}
                  whileTap={{ scale: 0.97 }}
                  variant="outlined"
                  startIcon={<BusinessIcon />}
                  onClick={() => setLabDirectoryOpen(true)}
                  sx={{
                    backgroundColor: 'transparent !important',
                    color: '#ffffff !important',
                    fontWeight: 600,
                    px: 2,
                    py: 1,
                    borderRadius: 2,
                    textTransform: 'none',
                    border: '1px solid rgba(255,255,255,0.5) !important',
                    '&:hover': {
                      backgroundColor: 'rgba(255,255,255,0.1) !important',
                      border: '1px solid rgba(255,255,255,0.8) !important',
                    },
                  }}
                >
                  Lab Directory
                </Button>
                <Button
                  component={motion.button}
                  whileHover={{ scale: 1.03, y: -2 }}
                  whileTap={{ scale: 0.97 }}
                  variant="contained"
                  startIcon={<AddIcon />}
                  onClick={handleAddNew}
                  sx={{
                    backgroundColor: 'rgba(255,255,255,0.2) !important',
                    backdropFilter: 'blur(10px)',
                    color: '#ffffff !important',
                    fontWeight: 600,
                    px: 2.5,
                    py: 1.2,
                    borderRadius: 2.5,
                    textTransform: 'none',
                    border: '1px solid rgba(255,255,255,0.3)',
                    boxShadow: '0 4px 15px rgba(0,0,0,0.2)',
                    transition: 'all 0.2s ease',
                    '&:hover': {
                      backgroundColor: 'rgba(255,255,255,0.3) !important',
                      boxShadow: '0 6px 20px rgba(0,0,0,0.25)',
                    },
                  }}
                >
                  New Request
                </Button>
              </Stack>
            </motion.div>
          </Stack>
        </Paper>
      </motion.div>

      {/* Summary Cards */}
      <Grid container spacing={2} sx={{ mb: 3 }}>
        <Grid size={{ xs: 6, sm: 3 }}>
          <Card
            sx={{
              borderRadius: 3,
              background: 'linear-gradient(135deg, #8b5cf6 0%, #7c3aed 100%)',
            }}
          >
            <CardContent sx={{ py: 2 }}>
              <Typography variant="body2" sx={{ color: 'rgba(255,255,255,0.8)' }}>
                Total Requests
              </Typography>
              <Typography variant="h4" fontWeight={700} sx={{ color: 'white' }}>
                {requests.length}
              </Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid size={{ xs: 6, sm: 3 }}>
          <Card
            sx={{
              borderRadius: 3,
              background: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)',
            }}
          >
            <CardContent sx={{ py: 2 }}>
              <Typography variant="body2" sx={{ color: 'rgba(255,255,255,0.8)' }}>
                Pending
              </Typography>
              <Typography variant="h4" fontWeight={700} sx={{ color: 'white' }}>
                {pendingCount}
              </Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid size={{ xs: 6, sm: 3 }}>
          <Card
            sx={{
              borderRadius: 3,
              background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
            }}
          >
            <CardContent sx={{ py: 2 }}>
              <Typography variant="body2" sx={{ color: 'rgba(255,255,255,0.8)' }}>
                Received
              </Typography>
              <Typography variant="h4" fontWeight={700} sx={{ color: 'white' }}>
                {requests.filter((r) => r.status === 'received').length}
              </Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid size={{ xs: 6, sm: 3 }}>
          <Card
            sx={{
              borderRadius: 3,
              background: 'linear-gradient(135deg, #3b82f6 0%, #2563eb 100%)',
            }}
          >
            <CardContent sx={{ py: 2 }}>
              <Typography variant="body2" sx={{ color: 'rgba(255,255,255,0.8)' }}>
                Labs
              </Typography>
              <Typography variant="h4" fontWeight={700} sx={{ color: 'white' }}>
                {labs.length}
              </Typography>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      {/* Filters */}
      <Card sx={{ mb: 3, borderRadius: 3 }}>
        <CardContent>
          <Grid container spacing={2} alignItems="center">
            <Grid size={{ xs: 12, sm: 4 }}>
              <TextField
                fullWidth
                size="small"
                placeholder="Search requests..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <SearchIcon sx={{ color: 'text.secondary' }} />
                    </InputAdornment>
                  ),
                }}
              />
            </Grid>
            <Grid size={{ xs: 6, sm: 3 }}>
              <FormControl fullWidth size="small">
                <InputLabel>Status</InputLabel>
                <Select
                  value={statusFilter}
                  label="Status"
                  onChange={(e) => setStatusFilter(e.target.value)}
                >
                  <MenuItem value="all">All Statuses</MenuItem>
                  {Object.entries(statusConfig).map(([key, config]) => (
                    <MenuItem key={key} value={key}>
                      {config.label}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>
            <Grid size={{ xs: 6, sm: 5 }}>
              <Typography variant="body2" color="text.secondary" textAlign="right">
                {filteredRequests.length} request{filteredRequests.length !== 1 ? 's' : ''}
              </Typography>
            </Grid>
          </Grid>
        </CardContent>
      </Card>

      {/* Requests Table */}
      {filteredRequests.length === 0 ? (
        <EmptyState
          icon={<ScienceIcon sx={{ fontSize: 64 }} />}
          title="No lab requests"
          description={
            search || statusFilter !== 'all'
              ? 'No requests match your filters'
              : 'Create your first lab request'
          }
          action={
            !search &&
            statusFilter === 'all' && (
              <Button variant="contained" startIcon={<AddIcon />} onClick={handleAddNew}>
                New Request
              </Button>
            )
          }
        />
      ) : (
        <TableContainer component={Paper} sx={{ borderRadius: 3 }}>
          <Table>
            <TableHead>
              <TableRow>
                <TableCell>Patient</TableCell>
                <TableCell>Type</TableCell>
                <TableCell>Lab</TableCell>
                <TableCell>Due Date</TableCell>
                <TableCell>Status</TableCell>
                <TableCell align="right">Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {filteredRequests.map((request) => {
                const status = statusConfig[request.status] || statusConfig.pending;
                return (
                  <TableRow key={request.id} hover>
                    <TableCell>
                      <Typography
                        variant="body2"
                        fontWeight={500}
                        sx={{ cursor: 'pointer', '&:hover': { color: 'primary.main' } }}
                        onClick={() => navigate(`/patients/${request.patient_id}`)}
                      >
                        {request.patient_name || getPatientName(request.patient_id)}
                      </Typography>
                      {request.teeth && (
                        <Typography variant="caption" color="text.secondary">
                          Teeth: {request.teeth}
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2">{request.request_type}</Typography>
                      {request.material && (
                        <Typography variant="caption" color="text.secondary">
                          {request.material}
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2">{request.lab_name || '—'}</Typography>
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2">{formatDate(request.due_date)}</Typography>
                    </TableCell>
                    <TableCell>
                      <FormControl size="small" sx={{ minWidth: 120 }}>
                        <Select
                          value={request.status || 'pending'}
                          onChange={(e) => handleStatusChange(request, e.target.value)}
                          sx={{
                            bgcolor: status.bg,
                            color: status.color,
                            fontWeight: 500,
                            fontSize: '0.875rem',
                            '& .MuiSelect-select': { py: 0.5 },
                          }}
                        >
                          {Object.entries(statusConfig).map(([key, config]) => (
                            <MenuItem key={key} value={key}>
                              {config.label}
                            </MenuItem>
                          ))}
                        </Select>
                      </FormControl>
                    </TableCell>
                    <TableCell align="right">
                      <Tooltip title="Print">
                        <IconButton size="small" onClick={() => handlePrint(request)}>
                          <PrintIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                      <Tooltip title="Save as PDF">
                        <IconButton size="small" onClick={() => handleDownloadPDF(request)}>
                          <PictureAsPdfIcon fontSize="small" sx={{ color: '#ef4444' }} />
                        </IconButton>
                      </Tooltip>
                      <Tooltip title="Share via WhatsApp">
                        <IconButton size="small" onClick={() => handleShareWhatsApp(request)}>
                          <WhatsAppIcon fontSize="small" sx={{ color: '#25d366' }} />
                        </IconButton>
                      </Tooltip>
                      <IconButton size="small" onClick={() => handleEdit(request)}>
                        <EditIcon fontSize="small" />
                      </IconButton>
                      <IconButton size="small" color="error" onClick={() => handleDelete(request)}>
                        <DeleteIcon fontSize="small" />
                      </IconButton>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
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

      {/* Lab Directory Dialog */}
      <LabDirectory
        open={labDirectoryOpen}
        onClose={() => setLabDirectoryOpen(false)}
        onLabsChange={loadData}
      />

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={deleteDialog.open}
        title="Delete Lab Request"
        message={`Are you sure you want to delete this lab request for ${deleteDialog.request?.patient_name}? This action cannot be undone.`}
        confirmText="Delete"
        confirmColor="error"
        onConfirm={confirmDelete}
        onCancel={() => setDeleteDialog({ open: false, request: null })}
      />
    </motion.div>
  );
}

export default LabRequests;
