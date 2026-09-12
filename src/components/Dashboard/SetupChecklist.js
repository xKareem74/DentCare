/**
 * What still needs setting up, on the Dashboard, until it is done.
 *
 * A fresh install signed you in, forced a password change, and dropped you on a
 * grid of zeros. Nothing said the clinic had no name, no currency, no
 * providers and no prices, or where any of that lived — so the one moment with
 * the owner's full attention was spent on an empty screen, and every invoice
 * printed before they found Settings said "DentCare Clinic, 123 Main Street",
 * which is a placeholder in the source code.
 *
 * Each step links to the exact Settings section it is about rather than to
 * Settings in general. A step that is done disappears; when they are all done
 * the card goes with them, so this costs an established clinic nothing.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { Box, Button, Card, CardContent, Chip, Stack, Typography } from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import RadioButtonUncheckedIcon from '@mui/icons-material/RadioButtonUnchecked';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  getProvidersAsync,
  getProcedureTemplateCountAsync,
  getPatientCountAsync,
  getSettingAsync,
  setSettingAsync,
} from '../../services/database';
import { useClinicInfoContext } from '../../contexts/ClinicInfoContext';

// The values that ship in the code. A clinic still carrying one of these has
// not been through Settings, whatever else is filled in.
const PLACEHOLDERS = ['DentCare Clinic', '123 Main Street', '555-0100', 'info@dentcare.com'];

const DISMISSED_KEY = 'setup_checklist_dismissed';

// Section indices in Settings, which reads these off the navigation state.
const SECTION = { GENERAL: 0, PROCEDURES: 1, PROVIDERS: 2 };

function SetupChecklist() {
  const navigate = useNavigate();
  const { clinicInfo } = useClinicInfoContext();
  const [counts, setCounts] = useState(null);
  const [dismissed, setDismissed] = useState(true); // until we know otherwise

  const load = useCallback(async () => {
    const [providers, procedures, patients, hidden] = await Promise.all([
      getProvidersAsync(),
      getProcedureTemplateCountAsync(),
      getPatientCountAsync(),
      getSettingAsync(DISMISSED_KEY),
    ]);
    setCounts({
      providers: (providers || []).length,
      procedures: procedures || 0,
      patients: patients || 0,
    });
    setDismissed(hidden === 'true');
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const hide = async () => {
    setDismissed(true);
    await setSettingAsync(DISMISSED_KEY, 'true');
  };

  if (!counts || dismissed) return null;

  const clinicNamed =
    Boolean(clinicInfo?.name) &&
    !PLACEHOLDERS.includes(clinicInfo.name) &&
    !PLACEHOLDERS.includes(clinicInfo.address);

  const steps = [
    {
      label: 'Name your clinic',
      detail: 'Your name, address and currency go on every invoice and receipt.',
      done: clinicNamed,
      action: () => navigate('/settings', { state: { section: SECTION.GENERAL } }),
    },
    {
      label: 'Add a dentist',
      detail: 'Bookings and treatments are recorded against whoever performed them.',
      done: counts.providers > 0,
      action: () => navigate('/settings', { state: { section: SECTION.PROVIDERS } }),
    },
    {
      label: 'Set your prices',
      detail: 'A price list means a charge is one click rather than a figure from memory.',
      done: counts.procedures > 0,
      action: () => navigate('/settings', { state: { section: SECTION.PROCEDURES } }),
    },
    {
      label: 'Add your first patient',
      detail: 'Everything else in DentCare hangs off a patient record.',
      done: counts.patients > 0,
      action: () => navigate('/patients'),
    },
  ];

  const outstanding = steps.filter((step) => !step.done);
  // Nothing left to prompt for. The card retires itself rather than becoming a
  // row of ticks nobody needs.
  if (outstanding.length === 0) return null;

  const nextUp = outstanding[0];

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
      <Card
        sx={{
          borderRadius: 3,
          mb: 3,
          border: '1px solid',
          borderColor: 'primary.softBorder',
          bgcolor: 'primary.soft',
        }}
      >
        <CardContent sx={{ p: 2.5 }}>
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            justifyContent="space-between"
            alignItems={{ xs: 'flex-start', sm: 'center' }}
            spacing={1}
            sx={{ mb: 1.5 }}
          >
            <Box>
              <Typography variant="subtitle1" fontWeight={700}>
                Finish setting up DentCare
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {steps.length - outstanding.length} of {steps.length} done — next up:{' '}
                {nextUp.label.toLowerCase()}
              </Typography>
            </Box>
            <Stack direction="row" spacing={1} alignItems="center">
              <Chip
                size="small"
                label={`${outstanding.length} left`}
                sx={{ height: 22, fontSize: 11, fontWeight: 700 }}
              />
              <Button size="small" color="inherit" onClick={hide} sx={{ color: 'text.secondary' }}>
                Hide
              </Button>
            </Stack>
          </Stack>

          <Stack spacing={0.5}>
            {steps.map((step) => (
              <Stack
                key={step.label}
                direction="row"
                alignItems="center"
                spacing={1.5}
                sx={{
                  py: 1,
                  px: 1.25,
                  borderRadius: 2,
                  bgcolor: step.done ? 'transparent' : 'background.paper',
                  opacity: step.done ? 0.6 : 1,
                }}
              >
                {step.done ? (
                  <CheckCircleIcon sx={{ fontSize: 20, color: 'success.main', flexShrink: 0 }} />
                ) : (
                  <RadioButtonUncheckedIcon
                    sx={{ fontSize: 20, color: 'text.disabled', flexShrink: 0 }}
                  />
                )}
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography
                    variant="body2"
                    fontWeight={600}
                    sx={{ textDecoration: step.done ? 'line-through' : 'none' }}
                  >
                    {step.label}
                  </Typography>
                  {!step.done && (
                    <Typography variant="caption" color="text.secondary">
                      {step.detail}
                    </Typography>
                  )}
                </Box>
                {!step.done && (
                  <Button
                    size="small"
                    variant="contained"
                    endIcon={<ArrowForwardIcon sx={{ fontSize: 14 }} />}
                    onClick={step.action}
                    sx={{ flexShrink: 0 }}
                  >
                    Set up
                  </Button>
                )}
              </Stack>
            ))}
          </Stack>
        </CardContent>
      </Card>
    </motion.div>
  );
}

export default SetupChecklist;
