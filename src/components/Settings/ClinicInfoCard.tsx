import React from 'react';
import { Box, Button, Card, CardContent, Stack, TextField, Typography } from '@mui/material';
import BusinessIcon from '@mui/icons-material/Business';
import SaveIcon from '@mui/icons-material/Save';
import { motion } from 'framer-motion';
import { gradients } from '../../theme';
import { useClinicInfoContext } from '../../contexts/ClinicInfoContext';
import type { ClinicInfo } from '../../types';

interface ClinicInfoCardProps {
  onMessage?: (message: { type: 'success' | 'error'; text: string }) => void;
}

const itemVariants = {
  hidden: { opacity: 0, y: 20 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.3 } },
};

export function ClinicInfoCard({ onMessage }: ClinicInfoCardProps) {
  const { clinicInfo, setClinicInfo, saveClinicInfo } = useClinicInfoContext() as any;

  const handleSave = async () => {
    try {
      await saveClinicInfo(clinicInfo);
      onMessage?.({ type: 'success', text: 'Clinic information saved!' });
    } catch {
      onMessage?.({ type: 'error', text: 'Failed to save clinic information' });
    }
  };

  const handleChange = (field: keyof ClinicInfo) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setClinicInfo((prev: ClinicInfo) => ({ ...prev, [field]: e.target.value }));
  };

  return (
    <motion.div variants={itemVariants}>
      <Card sx={{ borderRadius: 3, height: '100%' }}>
        <CardContent sx={{ p: 0 }}>
          <Box sx={{ p: 2.5, borderBottom: '1px solid', borderColor: 'divider' }}>
            <Stack direction="row" spacing={1.5} alignItems="center">
              <Box
                sx={{
                  width: 36,
                  height: 36,
                  borderRadius: 2,
                  background: gradients.primary,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <BusinessIcon sx={{ color: 'white', fontSize: 18 }} />
              </Box>
              <Box>
                <Typography variant="subtitle1" fontWeight={700}>
                  Clinic Information
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  Appears on invoices and prescriptions
                </Typography>
              </Box>
            </Stack>
          </Box>

          <Box sx={{ p: 2.5 }}>
            <Stack spacing={2}>
              <TextField
                label="Clinic Name"
                value={clinicInfo.name || ''}
                onChange={handleChange('name')}
                fullWidth
                size="small"
              />
              <TextField
                label="Doctor Name"
                value={clinicInfo.doctorName || ''}
                onChange={handleChange('doctorName')}
                fullWidth
                size="small"
                placeholder="Dr. John Smith"
                helperText="Shown on prescriptions and appointments"
              />
              <TextField
                label="Address"
                value={clinicInfo.address || ''}
                onChange={handleChange('address')}
                fullWidth
                size="small"
              />
              <Stack direction="row" spacing={2}>
                <TextField
                  label="Phone"
                  value={clinicInfo.phone || ''}
                  onChange={handleChange('phone')}
                  fullWidth
                  size="small"
                />
                <TextField
                  label="Email"
                  value={clinicInfo.email || ''}
                  onChange={handleChange('email')}
                  fullWidth
                  size="small"
                />
              </Stack>
              <Button
                variant="contained"
                startIcon={<SaveIcon />}
                onClick={handleSave}
                sx={{ mt: 1 }}
              >
                Save Changes
              </Button>
            </Stack>
          </Box>
        </CardContent>
      </Card>
    </motion.div>
  );
}

export default ClinicInfoCard;
