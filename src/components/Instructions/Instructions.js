import React, { useMemo, useState } from 'react';
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  List,
  ListItemButton,
  ListItemText,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import PrintIcon from '@mui/icons-material/Print';
import DownloadIcon from '@mui/icons-material/Download';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import SearchIcon from '@mui/icons-material/Search';
import { motion } from 'framer-motion';
import { INSTRUCTION_TEMPLATES } from '../../data/instructionTemplates';
import { printInstruction, downloadInstructionPDF, buildWhatsAppMessage } from './InstructionPrint';
import { shareToWhatsApp } from '../../utils/pdfUtils';
import { useClinicInfoContext } from '../../contexts/ClinicInfoContext';
import PageBar from '../Layout/PageBar';

/**
 * Aftercare instruction sheets.
 *
 * These used to live inside a patient's record, on a tab of their own, which
 * implied each sheet was written for that person. It is not: the advice after
 * an extraction is the same advice for everyone who has had an extraction. All
 * anyone needs to do is pick the right sheet and hand it over - printed, or
 * sent to a phone.
 *
 * So the sheets get a page. Naming a patient is optional and only affects the
 * greeting; leave it blank and the sheet prints as a general handout.
 */

const LANGUAGES = [
  { value: 'both', label: 'English + Arabic' },
  { value: 'en', label: 'English' },
  { value: 'ar', label: 'Arabic' },
];

function Instructions({ embedded = false }) {
  const { clinicInfo } = useClinicInfoContext();
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState(INSTRUCTION_TEMPLATES[0]?.id || null);
  const [language, setLanguage] = useState('both');
  const [customNote, setCustomNote] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [phone, setPhone] = useState('');

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return INSTRUCTION_TEMPLATES;
    return INSTRUCTION_TEMPLATES.filter(
      (t) =>
        t.name.toLowerCase().includes(term) ||
        (t.category || '').toLowerCase().includes(term) ||
        (t.nameAr || '').includes(search.trim())
    );
  }, [search]);

  const selected = INSTRUCTION_TEMPLATES.find((t) => t.id === selectedId) || null;

  // The print and WhatsApp helpers were written to take a patient record. A
  // name typed here stands in for one; nothing else about a patient is used.
  const recipient = useMemo(() => {
    const trimmed = recipientName.trim();
    if (!trimmed && !phone.trim()) return null;
    const [first, ...rest] = trimmed.split(/\s+/);
    return { first_name: first || '', last_name: rest.join(' '), phone: phone.trim() };
  }, [recipientName, phone]);

  const options = { customNote: customNote.trim() };

  const handlePrint = () => {
    if (selected) printInstruction(recipient, selected, language, clinicInfo, options);
  };

  const handleDownload = () => {
    if (selected) downloadInstructionPDF(recipient, selected, language, clinicInfo, options);
  };

  const handleWhatsApp = () => {
    if (!selected) return;
    const message = buildWhatsAppMessage(recipient, selected, language, clinicInfo);
    shareToWhatsApp(message, phone.replace(/\D/g, ''));
  };

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
      {/* Opened from Settings it is one section of that page, not a page itself. */}
      {!embedded && <PageBar title="Instructions" />}
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        Aftercare sheets to print or send. The same sheet suits anyone who had that procedure.
      </Typography>

      <Box sx={{ display: 'flex', gap: 2.5, alignItems: 'flex-start', flexWrap: 'wrap' }}>
        {/* The sheets */}
        <Card sx={{ width: 300, flexShrink: 0 }}>
          <Box sx={{ p: 2, pb: 1 }}>
            <TextField
              size="small"
              fullWidth
              placeholder="Search sheets"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              InputProps={{
                startAdornment: <SearchIcon sx={{ fontSize: 18, mr: 1, color: 'text.disabled' }} />,
              }}
            />
          </Box>
          <Divider />
          <List sx={{ maxHeight: 520, overflow: 'auto', py: 0 }}>
            {filtered.map((template) => (
              <ListItemButton
                key={template.id}
                selected={template.id === selectedId}
                onClick={() => setSelectedId(template.id)}
                sx={{ py: 1.25 }}
              >
                <ListItemText
                  primary={template.name}
                  secondary={template.category}
                  primaryTypographyProps={{ fontWeight: 600, fontSize: 14 }}
                  secondaryTypographyProps={{ fontSize: 12 }}
                />
              </ListItemButton>
            ))}
            {filtered.length === 0 && (
              <Box sx={{ p: 3, textAlign: 'center' }}>
                <Typography variant="body2" color="text.secondary">
                  No sheet matches that.
                </Typography>
              </Box>
            )}
          </List>
        </Card>

        {/* What gets handed over */}
        <Card sx={{ flex: 1, minWidth: 340 }}>
          <CardContent sx={{ p: 3 }}>
            {!selected ? (
              <Typography variant="body2" color="text.secondary">
                Choose a sheet on the left.
              </Typography>
            ) : (
              <Stack spacing={3}>
                <Box>
                  <Typography variant="h6" fontWeight={700}>
                    {selected.name}
                  </Typography>
                  <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>
                    {selected.nameAr}
                  </Typography>
                  <Chip
                    label={selected.category}
                    size="small"
                    variant="outlined"
                    sx={{ mt: 1.5 }}
                  />
                </Box>

                <TextField
                  select
                  label="Language"
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  SelectProps={{ native: true }}
                  size="small"
                  sx={{ maxWidth: 220 }}
                >
                  {LANGUAGES.map((l) => (
                    <option key={l.value} value={l.value}>
                      {l.label}
                    </option>
                  ))}
                </TextField>

                <TextField
                  label="Extra note (optional)"
                  value={customNote}
                  onChange={(e) => setCustomNote(e.target.value)}
                  multiline
                  rows={2}
                  fullWidth
                  helperText="Anything specific to add at the bottom of the sheet"
                />

                <Divider />

                <Box>
                  <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 0.5 }}>
                    Sending it to someone
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    Optional. A name only changes the greeting; leave both blank for a general
                    handout.
                  </Typography>
                  <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ mt: 2 }}>
                    <TextField
                      label="Name"
                      value={recipientName}
                      onChange={(e) => setRecipientName(e.target.value)}
                      size="small"
                      fullWidth
                    />
                    <TextField
                      label="WhatsApp number"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      size="small"
                      fullWidth
                    />
                  </Stack>
                </Box>

                <Stack direction="row" spacing={1.5} flexWrap="wrap" useFlexGap>
                  <Button variant="contained" startIcon={<PrintIcon />} onClick={handlePrint}>
                    Print
                  </Button>
                  <Button variant="outlined" startIcon={<DownloadIcon />} onClick={handleDownload}>
                    Save as PDF
                  </Button>
                  <Button
                    variant="outlined"
                    startIcon={<WhatsAppIcon />}
                    onClick={handleWhatsApp}
                    disabled={!phone.trim()}
                  >
                    Send on WhatsApp
                  </Button>
                </Stack>
              </Stack>
            )}
          </CardContent>
        </Card>
      </Box>
    </motion.div>
  );
}

export default Instructions;
