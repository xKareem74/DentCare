import React, { useEffect, useState } from 'react';
import {
  Box,
  Button,
  Chip,
  Card,
  CardContent,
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
import UndoIcon from '@mui/icons-material/Undo';
import ScienceIcon from '@mui/icons-material/Science';
import BusinessIcon from '@mui/icons-material/Business';
import { useNavigate } from 'react-router-dom';
import { format, parseISO, isValid } from 'date-fns';
import { motion } from 'framer-motion';
import {
  getLabRequestsAsync,
  addLabRequest,
  updateLabRequest,
  setLabRequestStatusAsync,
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
import { animations } from '../../theme';
import { useClinicInfoContext } from '../../contexts/ClinicInfoContext';

/**
 * Four states, in the order they happen.
 *
 * There were six, offered as a dropdown on every row: any of them reachable
 * from any other, a mis-click was a silent data change, and "in progress" and
 * "ready" went unused because the lab is the only one who knows and they do not
 * use this app. What the clinic tracks is: has it gone, has it come back, has
 * the patient got it.
 */
const statusConfig = {
  pending: { label: 'Not sent', color: 'text.secondary', bg: 'action.hover' },
  // Palette entries rather than hexes: this was a sixth hand-written status
  // map, and like the others it stayed light-mode blue and green whatever
  // theme the screen was in.
  sent: { label: 'At the lab', color: 'info.dark', bg: 'info.soft' },
  received: { label: 'Received', color: 'success.main', bg: 'success.soft' },
  delivered: { label: 'Delivered', color: 'success.dark', bg: 'success.softBorder' },
};

// What to offer next, given where a request has got to. One button, the obvious
// one, rather than every state at once.
const NEXT_STEP = {
  pending: { status: 'sent', label: 'Mark sent' },
  sent: { status: 'received', label: 'Received' },
  received: { status: 'delivered', label: 'Delivered' },
};

// Stepping back, for a mis-click.
const PREVIOUS_STEP = { sent: 'pending', received: 'sent', delivered: 'received' };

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
    try {
      const [requestsData, labsData, patientsData] = await Promise.all([
        getLabRequestsAsync(),
        getLabsAsync(),
        getPatientsAsync(),
      ]);
      setRequests(requestsData);
      setLabs(labsData);
      setPatients(patientsData);
    } finally {
      // A spinner that never stops reports no error and never finishes.
      setLoading(false);
    }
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

  const handleSave = async (request) => {
    if (editingRequest) {
      await updateLabRequest(editingRequest.id, request);
    } else {
      await addLabRequest(request);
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

  const handlePrint = async (request) => {
    try {
      await printLabRequest(request, clinicInfo);
    } catch (error) {
      console.error('Failed to print lab request:', error);
    }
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

  // The database stamps the dates for each step, so the screen cannot record a
  // "delivered" with no date, which is what it used to do.
  const handleStatusChange = async (request, newStatus) => {
    try {
      await setLabRequestStatusAsync(request.id, newStatus);
    } finally {
      loadData();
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
            bgcolor: 'primary.main',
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
              bgcolor: 'primary.main',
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
              bgcolor: 'warning.dark',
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
              bgcolor: 'success.main',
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
              bgcolor: 'primary.main',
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
                      <Stack direction="row" spacing={0.75} alignItems="center">
                        <Chip
                          label={status.label}
                          size="small"
                          sx={{
                            bgcolor: status.bg,
                            color: status.color,
                            fontWeight: 700,
                            fontSize: 11,
                            height: 22,
                          }}
                        />
                        {NEXT_STEP[request.status || 'pending'] && (
                          <Button
                            size="small"
                            variant="outlined"
                            onClick={() =>
                              handleStatusChange(
                                request,
                                NEXT_STEP[request.status || 'pending'].status
                              )
                            }
                            sx={{
                              borderRadius: 5,
                              textTransform: 'none',
                              fontWeight: 700,
                              fontSize: 11,
                              py: 0.1,
                            }}
                          >
                            {NEXT_STEP[request.status || 'pending'].label}
                          </Button>
                        )}
                        {PREVIOUS_STEP[request.status] && (
                          <Tooltip
                            title={`Back to ${statusConfig[PREVIOUS_STEP[request.status]].label}`}
                          >
                            <IconButton
                              size="small"
                              onClick={() =>
                                handleStatusChange(request, PREVIOUS_STEP[request.status])
                              }
                            >
                              <UndoIcon sx={{ fontSize: 14 }} />
                            </IconButton>
                          </Tooltip>
                        )}
                      </Stack>
                    </TableCell>
                    <TableCell align="right">
                      <Tooltip title="Print">
                        <IconButton size="small" onClick={() => handlePrint(request)}>
                          <PrintIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                      <Tooltip title="Save as PDF">
                        <IconButton size="small" onClick={() => handleDownloadPDF(request)}>
                          <PictureAsPdfIcon fontSize="small" sx={{ color: 'error.main' }} />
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
                      <IconButton
                        size="small"
                        color="error"
                        onClick={() => handleDelete(request)}
                        aria-label="Delete request"
                      >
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
