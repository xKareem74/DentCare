import React, { useEffect, useState } from 'react';
import {
  Button,
  Chip,
  CircularProgress,
  FormControl,
  InputLabel,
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
  Typography,
} from '@mui/material';
import HistoryIcon from '@mui/icons-material/History';
import DownloadIcon from '@mui/icons-material/Download';
import { useAuth } from '../../contexts/AuthContext';
import { downloadCsv } from '../../utils/csv';

/**
 * Who did what, and when.
 *
 * Lifted out of Settings.js, which had grown to 2,600 lines holding seven
 * unrelated screens. This one owns six pieces of state, two functions and a
 * table that nothing else touches, so it had no business living in the same
 * file as the SMTP form and the backup schedule.
 *
 * It loads on mount rather than being driven by which tab is showing — the
 * parent no longer has to know this exists to make it work.
 */

const AUDIT_PAGE_SIZE = 50;

function AuditLogCard() {
  const { users } = useAuth();
  const [auditLogs, setAuditLogs] = useState([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditTotal, setAuditTotal] = useState(0);
  const [auditOffset, setAuditOffset] = useState(0);
  const [auditFilterAction, setAuditFilterAction] = useState('');
  const [auditFilterUserId, setAuditFilterUserId] = useState('');

  const loadAuditLog = async (reset = true) => {
    const ipc = window.electronAPI?.database;
    if (!ipc) return;
    setAuditLoading(true);
    const offset = reset ? 0 : auditOffset;
    try {
      const userId = auditFilterUserId ? Number(auditFilterUserId) : null;
      const action = auditFilterAction.trim() || null;
      const [logs, total] = await Promise.all([
        ipc.getActivityLog(AUDIT_PAGE_SIZE, userId, action, offset),
        ipc.countActivityLog(userId, action),
      ]);
      setAuditLogs(reset ? logs : (prev) => [...prev, ...logs]);
      setAuditTotal(total);
      setAuditOffset(offset + (logs?.length || 0));
    } catch {
      /* the table simply stays as it was */
    }
    setAuditLoading(false);
  };

  useEffect(() => {
    loadAuditLog(true);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleAuditExportCSV = () => {
    if (!auditLogs.length) return;
    const headers = ['Timestamp', 'User', 'Action', 'Description'];
    const rows = auditLogs.map((l) => [
      l.timestamp || '',
      l.username || '',
      l.action || '',
      l.description || '',
    ]);
    downloadCsv(`audit-log-${new Date().toISOString().split('T')[0]}.csv`, headers, rows);
  };

  return (
    <Paper sx={{ p: 3, borderRadius: 2 }}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
        <Stack direction="row" spacing={1.5} alignItems="center">
          <HistoryIcon sx={{ color: 'primary.main' }} />
          <Typography variant="h6" fontWeight={600}>
            Audit Log
          </Typography>
        </Stack>
        <Button
          size="small"
          startIcon={<DownloadIcon />}
          onClick={handleAuditExportCSV}
          disabled={!auditLogs.length}
        >
          Export CSV
        </Button>
      </Stack>

      {/* Filters */}
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ mb: 2 }}>
        <TextField
          size="small"
          label="Filter by action"
          value={auditFilterAction}
          onChange={(e) => setAuditFilterAction(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') loadAuditLog(true);
          }}
          sx={{ minWidth: 180 }}
        />
        <FormControl size="small" sx={{ minWidth: 160 }}>
          <InputLabel>User</InputLabel>
          <Select
            value={auditFilterUserId}
            label="User"
            onChange={(e) => setAuditFilterUserId(e.target.value)}
          >
            <MenuItem value="">All users</MenuItem>
            {users.map((u) => (
              <MenuItem key={u.id} value={String(u.id)}>
                {u.username}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
        <Button
          size="small"
          variant="contained"
          onClick={() => loadAuditLog(true)}
          disabled={auditLoading}
        >
          Search
        </Button>
      </Stack>

      {/* Table */}
      {auditLoading && auditLogs.length === 0 ? (
        <Stack alignItems="center" sx={{ py: 4 }}>
          <CircularProgress size={28} />
        </Stack>
      ) : auditLogs.length === 0 ? (
        <Typography variant="body2" color="text.secondary" sx={{ py: 2, textAlign: 'center' }}>
          No activity log entries found.
        </Typography>
      ) : (
        <>
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell sx={{ fontWeight: 600 }}>Timestamp</TableCell>
                  <TableCell sx={{ fontWeight: 600 }}>User</TableCell>
                  <TableCell sx={{ fontWeight: 600 }}>Action</TableCell>
                  <TableCell sx={{ fontWeight: 600 }}>Description</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {auditLogs.map((log) => (
                  <TableRow key={log.id} hover>
                    <TableCell
                      sx={{
                        whiteSpace: 'nowrap',
                        color: 'text.secondary',
                        fontSize: 12,
                      }}
                    >
                      {log.timestamp ? new Date(log.timestamp).toLocaleString() : '—'}
                    </TableCell>
                    <TableCell>
                      <Chip label={log.username || 'system'} size="small" variant="outlined" />
                    </TableCell>
                    <TableCell>
                      <Chip label={log.action} size="small" color="primary" variant="outlined" />
                    </TableCell>
                    <TableCell sx={{ color: 'text.secondary', fontSize: 13 }}>
                      {log.description || '—'}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
          <Stack
            direction="row"
            justifyContent="space-between"
            alignItems="center"
            sx={{ mt: 1.5 }}
          >
            <Typography variant="caption" color="text.secondary">
              Showing {auditLogs.length} of {auditTotal} entries
            </Typography>
            {auditLogs.length < auditTotal && (
              <Button size="small" onClick={() => loadAuditLog(false)} disabled={auditLoading}>
                {auditLoading ? 'Loading…' : 'Load More'}
              </Button>
            )}
          </Stack>
        </>
      )}
    </Paper>
  );
}

export default AuditLogCard;
