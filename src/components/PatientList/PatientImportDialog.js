import React, { useState, useRef } from 'react';
import { clickable } from '../../utils/clickable';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  MenuItem,
  Paper,
  Select,
  Stack,
  Step,
  StepLabel,
  Stepper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import { addPatientAsync } from '../../services/database';

// ---- CSV helpers ----
function parseCSVLine(line) {
  const result = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function parseCSV(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return { headers: [], rows: [] };
  const headers = parseCSVLine(lines[0]);
  const rows = lines.slice(1).map(parseCSVLine);
  return { headers, rows };
}

// Patient field definitions
const PATIENT_FIELDS = [
  { key: '__skip__', label: '— Skip —' },
  { key: 'first_name', label: 'First Name' },
  { key: 'last_name', label: 'Last Name' },
  { key: 'dob', label: 'Date of Birth (YYYY-MM-DD)' },
  { key: 'phone', label: 'Phone' },
  { key: 'email', label: 'Email' },
  { key: 'address', label: 'Address' },
  { key: 'medical_history', label: 'Medical History' },
  { key: 'insurer_name', label: 'Insurer Name' },
  { key: 'policy_number', label: 'Policy Number' },
  { key: 'coverage_percent', label: 'Coverage %' },
  { key: 'tags', label: 'Tags (comma-separated)' },
];

// Auto-detect mapping based on CSV header name
function autoDetect(header) {
  const h = header.toLowerCase().replace(/[^a-z0-9]/g, '_');
  if (h.includes('first')) return 'first_name';
  if (h.includes('last')) return 'last_name';
  if (h.includes('dob') || h.includes('birth') || h.includes('born')) return 'dob';
  if (h.includes('phone') || h.includes('mobile') || h.includes('tel')) return 'phone';
  if (h.includes('email') || h.includes('mail')) return 'email';
  if (h.includes('address') || h.includes('street')) return 'address';
  if (h.includes('medical') || h.includes('history') || h.includes('allerg'))
    return 'medical_history';
  if (h.includes('insurer') || h.includes('insurance_name') || h.includes('carrier'))
    return 'insurer_name';
  if (h.includes('policy')) return 'policy_number';
  if (h.includes('coverage') || h.includes('percent') || h.includes('pct'))
    return 'coverage_percent';
  if (h.includes('tag')) return 'tags';
  return '__skip__';
}

const STEPS = ['Upload CSV', 'Map Fields', 'Preview & Import'];

export default function PatientImportDialog({ open, onClose, onImported }) {
  const [step, setStep] = useState(0);
  const [csvHeaders, setCsvHeaders] = useState([]);
  const [csvRows, setCsvRows] = useState([]);
  const [fieldMap, setFieldMap] = useState({}); // csvHeader → patient field key
  const [preview, setPreview] = useState([]); // [{row, mapped, isDuplicate}]
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState(null); // {imported, skipped}
  const [fileError, setFileError] = useState(null);
  const fileInputRef = useRef(null);

  const reset = () => {
    setStep(0);
    setCsvHeaders([]);
    setCsvRows([]);
    setFieldMap({});
    setPreview([]);
    setImporting(false);
    setImportResult(null);
    setFileError(null);
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  // Step 1 — file picked
  const handleFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileError(null);
    const reader = new FileReader();
    reader.onload = (ev) => {
      const { headers, rows } = parseCSV(ev.target.result);
      if (!headers.length) {
        setFileError('Could not parse CSV — ensure the file has a header row.');
        return;
      }
      setCsvHeaders(headers);
      setCsvRows(rows);
      // Auto-detect mapping
      const map = {};
      headers.forEach((h) => {
        map[h] = autoDetect(h);
      });
      setFieldMap(map);
      setStep(1);
    };
    reader.onerror = () => setFileError('Failed to read file.');
    reader.readAsText(file);
  };

  // Step 2 → Step 3: build preview with duplicate check
  const handleBuildPreview = async () => {
    const rows = csvRows.slice(0, 200); // cap at 200 for preview
    const mapped = rows
      .map((row) => {
        const obj = {};
        csvHeaders.forEach((h, i) => {
          const field = fieldMap[h];
          if (field && field !== '__skip__') obj[field] = row[i] || '';
        });
        return obj;
      })
      .filter((obj) => obj.first_name || obj.last_name); // need at least a name

    // Check duplicates via IPC
    const withDups = await Promise.all(
      mapped.map(async (obj) => {
        let isDuplicate = false;
        try {
          const dups = await window.electronAPI?.database?.findDuplicatePatients?.(
            obj.first_name || '',
            obj.last_name || '',
            obj.phone || ''
          );
          isDuplicate = (dups?.length || 0) > 0;
        } catch {
          /* ignore */
        }
        return { mapped: obj, isDuplicate };
      })
    );

    setPreview(withDups);
    setStep(2);
  };

  // Step 3 — import
  const handleImport = async (skipDuplicates) => {
    setImporting(true);
    let imported = 0;
    let skipped = 0;
    const toImport = skipDuplicates ? preview.filter((r) => !r.isDuplicate) : preview;

    for (const { mapped } of toImport) {
      try {
        const patient = {
          first_name: mapped.first_name || '',
          last_name: mapped.last_name || '',
          dob: mapped.dob || null,
          phone: mapped.phone || '',
          email: mapped.email || '',
          address: mapped.address || '',
          medical_history: mapped.medical_history || '',
          insurer_name: mapped.insurer_name || null,
          policy_number: mapped.policy_number || null,
          coverage_percent: parseFloat(mapped.coverage_percent) || 0,
          tags: mapped.tags
            ? JSON.stringify(
                mapped.tags
                  .split(',')
                  .map((t) => t.trim())
                  .filter(Boolean)
              )
            : '[]',
          balance: 0,
        };
        await addPatientAsync(patient);
        imported++;
      } catch {
        skipped++;
      }
    }
    if (skipDuplicates) skipped += preview.filter((r) => r.isDuplicate).length;

    setImportResult({ imported, skipped });
    setImporting(false);
    if (imported > 0) onImported?.();
  };

  const duplicateCount = preview.filter((r) => r.isDuplicate).length;
  const validCount = preview.filter((r) => !r.isDuplicate).length;

  return (
    <Dialog
      open={open}
      onClose={handleClose}
      fullWidth
      maxWidth="md"
      PaperProps={{ sx: { borderRadius: 3 } }}
    >
      {/* Header */}
      <Box
        sx={{
          p: 2.5,
          background: 'linear-gradient(135deg, #4F46E5 0%, #7C3AED 100%)',
          color: 'white',
        }}
      >
        <Stack direction="row" spacing={1.5} alignItems="center">
          <UploadFileIcon />
          <Typography variant="h6" fontWeight={700}>
            Import Patients from CSV
          </Typography>
        </Stack>
        <Stepper
          activeStep={step}
          sx={{
            mt: 2,
            '& .MuiStepLabel-label': { color: 'rgba(255,255,255,0.7)' },
            '& .MuiStepLabel-label.Mui-active': { color: 'white', fontWeight: 700 },
            '& .MuiStepIcon-root': { color: 'rgba(255,255,255,0.3)' },
            '& .MuiStepIcon-root.Mui-active': { color: 'white' },
            '& .MuiStepIcon-root.Mui-completed': { color: '#86efac' },
            '& .MuiStepConnector-line': { borderColor: 'rgba(255,255,255,0.3)' },
          }}
        >
          {STEPS.map((label) => (
            <Step key={label}>
              <StepLabel>{label}</StepLabel>
            </Step>
          ))}
        </Stepper>
      </Box>

      <DialogContent sx={{ p: 3 }}>
        {/* ── Step 0: Upload ── */}
        {step === 0 && (
          <Stack spacing={2} alignItems="center" sx={{ py: 4 }}>
            <Box
              {...clickable(() => fileInputRef.current?.click(), 'Choose a CSV file')}
              sx={{
                width: 120,
                height: 120,
                borderRadius: 3,
                border: '2px dashed #c7d2fe',
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                bgcolor: 'primary.soft',
                '&:hover': { bgcolor: 'primary.soft', borderColor: 'primary.light' },
                transition: 'all 0.15s',
              }}
            >
              <UploadFileIcon sx={{ fontSize: 40, color: 'primary.main', mb: 1 }} />
              <Typography variant="caption" color="primary" fontWeight={600}>
                Click to select
              </Typography>
            </Box>
            <Typography variant="body2" color="text.secondary">
              Select a <strong>.csv</strong> file with a header row. First row must be column names.
            </Typography>
            {fileError && <Alert severity="error">{fileError}</Alert>}
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              style={{ display: 'none' }}
              onChange={handleFile}
            />
          </Stack>
        )}

        {/* ── Step 1: Map Fields ── */}
        {step === 1 && (
          <Stack spacing={2}>
            <Alert severity="info" sx={{ borderRadius: 2 }}>
              Map each CSV column to a patient field. Unmapped columns are skipped. We detected{' '}
              {csvRows.length} rows.
            </Alert>
            <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 2 }}>
              <Table size="small">
                <TableHead>
                  <TableRow sx={{ bgcolor: 'background.default' }}>
                    <TableCell sx={{ fontWeight: 700 }}>CSV Column</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Sample Value</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Maps To</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {csvHeaders.map((header, i) => (
                    <TableRow key={header} hover>
                      <TableCell sx={{ fontWeight: 600 }}>{header}</TableCell>
                      <TableCell sx={{ color: 'text.secondary', fontSize: 12 }}>
                        {csvRows[0]?.[i] || <em>empty</em>}
                      </TableCell>
                      <TableCell>
                        <Select
                          size="small"
                          value={fieldMap[header] || '__skip__'}
                          onChange={(e) =>
                            setFieldMap((prev) => ({ ...prev, [header]: e.target.value }))
                          }
                          sx={{ minWidth: 200, fontSize: 13 }}
                        >
                          {PATIENT_FIELDS.map((f) => (
                            <MenuItem key={f.key} value={f.key} sx={{ fontSize: 13 }}>
                              {f.label}
                            </MenuItem>
                          ))}
                        </Select>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </Stack>
        )}

        {/* ── Step 2: Preview ── */}
        {step === 2 && !importResult && (
          <Stack spacing={2}>
            <Stack direction="row" spacing={2}>
              <Chip
                icon={<CheckCircleOutlineIcon />}
                label={`${validCount} new patients`}
                color="success"
                size="small"
              />
              {duplicateCount > 0 && (
                <Chip
                  icon={<WarningAmberIcon />}
                  label={`${duplicateCount} possible duplicates`}
                  color="warning"
                  size="small"
                />
              )}
            </Stack>
            <TableContainer
              component={Paper}
              variant="outlined"
              sx={{ borderRadius: 2, maxHeight: 340 }}
            >
              <Table size="small" stickyHeader>
                <TableHead>
                  <TableRow sx={{ bgcolor: 'background.default' }}>
                    <TableCell sx={{ fontWeight: 700 }}>Name</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>DOB</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Phone</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Email</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Status</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {preview.slice(0, 100).map(({ mapped, isDuplicate }, idx) => (
                    <TableRow key={idx} sx={{ bgcolor: isDuplicate ? '#fffbeb' : 'inherit' }}>
                      <TableCell sx={{ fontWeight: 600 }}>
                        {mapped.first_name || ''} {mapped.last_name || ''}
                      </TableCell>
                      <TableCell>{mapped.dob || '—'}</TableCell>
                      <TableCell>{mapped.phone || '—'}</TableCell>
                      <TableCell>{mapped.email || '—'}</TableCell>
                      <TableCell>
                        {isDuplicate ? (
                          <Chip
                            icon={<WarningAmberIcon sx={{ fontSize: '14px !important' }} />}
                            label="Duplicate"
                            size="small"
                            color="warning"
                          />
                        ) : (
                          <Chip
                            icon={<CheckCircleOutlineIcon sx={{ fontSize: '14px !important' }} />}
                            label="New"
                            size="small"
                            color="success"
                          />
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
            {preview.length > 100 && (
              <Typography variant="caption" color="text.secondary">
                Showing first 100 of {preview.length} rows.
              </Typography>
            )}
          </Stack>
        )}

        {/* ── Import Result ── */}
        {importResult && (
          <Stack spacing={2} alignItems="center" sx={{ py: 4 }}>
            <CheckCircleOutlineIcon sx={{ fontSize: 64, color: 'success.main' }} />
            <Typography variant="h6" fontWeight={700}>
              Import Complete
            </Typography>
            <Stack direction="row" spacing={2}>
              <Chip label={`${importResult.imported} imported`} color="success" />
              {importResult.skipped > 0 && (
                <Chip label={`${importResult.skipped} skipped`} color="default" />
              )}
            </Stack>
          </Stack>
        )}
      </DialogContent>

      <DialogActions sx={{ px: 3, pb: 3, gap: 1 }}>
        {!importResult && (
          <Button onClick={handleClose} sx={{ textTransform: 'none', fontWeight: 600 }}>
            Cancel
          </Button>
        )}

        {step === 0 && (
          <Button
            onClick={() => fileInputRef.current?.click()}
            variant="outlined"
            startIcon={<UploadFileIcon />}
            sx={{ textTransform: 'none', fontWeight: 600 }}
          >
            Choose File
          </Button>
        )}

        {step === 1 && (
          <>
            <Button onClick={() => setStep(0)} sx={{ textTransform: 'none', fontWeight: 600 }}>
              Back
            </Button>
            <Button
              variant="contained"
              onClick={handleBuildPreview}
              sx={{
                textTransform: 'none',
                fontWeight: 700,
                background: 'linear-gradient(135deg, #4F46E5 0%, #7C3AED 100%)',
              }}
            >
              Preview →
            </Button>
          </>
        )}

        {step === 2 && !importResult && (
          <>
            <Button
              onClick={() => setStep(1)}
              disabled={importing}
              sx={{ textTransform: 'none', fontWeight: 600 }}
            >
              Back
            </Button>
            {duplicateCount > 0 && (
              <Button
                variant="outlined"
                color="warning"
                disabled={importing || validCount === 0}
                onClick={() => handleImport(true)}
                sx={{ textTransform: 'none', fontWeight: 600 }}
              >
                {importing ? <CircularProgress size={16} /> : `Import ${validCount} new only`}
              </Button>
            )}
            <Button
              variant="contained"
              color="primary"
              disabled={importing || preview.length === 0}
              onClick={() => handleImport(false)}
              sx={{
                textTransform: 'none',
                fontWeight: 700,
                background: 'linear-gradient(135deg, #4F46E5 0%, #7C3AED 100%)',
              }}
            >
              {importing ? (
                <CircularProgress size={16} sx={{ color: 'white' }} />
              ) : (
                `Import all ${preview.length}`
              )}
            </Button>
          </>
        )}

        {importResult && (
          <Button
            variant="contained"
            onClick={handleClose}
            sx={{
              textTransform: 'none',
              fontWeight: 700,
              background: 'linear-gradient(135deg, #4F46E5 0%, #7C3AED 100%)',
            }}
          >
            Done
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}
