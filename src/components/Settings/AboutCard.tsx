import React, { useState, useEffect } from 'react';
import { Box, Card, CardContent, Stack, Tooltip, Typography } from '@mui/material';
import InfoIcon from '@mui/icons-material/Info';
import FolderIcon from '@mui/icons-material/Folder';
import { motion } from 'framer-motion';
import { getDatabasePathAsync, isDatabaseAvailable } from '../../services/database';
import { useThemeMode } from '../../contexts/ThemeContext';

const itemVariants = {
  hidden: { opacity: 0, y: 20 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.3 } },
};

export function AboutCard() {
  const { mode } = useThemeMode();
  const [appVersion, setAppVersion] = useState('1.0.0');
  const [dataPath, setDataPath] = useState('');

  useEffect(() => {
    // Get database path asynchronously
    const fetchDbPath = async () => {
      try {
        const path = await getDatabasePathAsync();
        setDataPath(path);
      } catch {
        setDataPath('Unknown');
      }
    };
    fetchDbPath();

    // Get app version from Electron API if available
    if (window.electronAPI?.getAppVersion) {
      window.electronAPI
        .getAppVersion()
        .then((version) => {
          if (version) setAppVersion(version);
        })
        .catch(() => {});
    }
  }, []);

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
                  bgcolor: 'action.hover',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <InfoIcon sx={{ color: 'text.secondary', fontSize: 18 }} />
              </Box>
              <Typography variant="subtitle1" fontWeight={700}>
                About DentCare
              </Typography>
            </Stack>
          </Box>

          <Box sx={{ p: 2.5 }}>
            <Stack spacing={2.5}>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={4}>
                <Box>
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{ textTransform: 'uppercase', letterSpacing: 0.5 }}
                  >
                    Version
                  </Typography>
                  <Typography variant="body1" fontWeight={600}>
                    {appVersion}
                  </Typography>
                </Box>
                <Box>
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{ textTransform: 'uppercase', letterSpacing: 0.5 }}
                  >
                    Built With
                  </Typography>
                  <Typography variant="body1" fontWeight={600}>
                    React, Material-UI, Electron
                  </Typography>
                </Box>
                <Box>
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{ textTransform: 'uppercase', letterSpacing: 0.5 }}
                  >
                    Data Storage
                  </Typography>
                  <Typography variant="body1" fontWeight={600}>
                    {isDatabaseAvailable() ? 'SQLite (Local)' : 'In-Memory (Temporary)'}
                  </Typography>
                </Box>
              </Stack>

              <Box
                sx={{
                  p: 1.5,
                  bgcolor: mode === 'dark' ? 'rgba(255,255,255,0.05)' : 'action.hover',
                  borderRadius: 2,
                  border: '1px solid',
                  borderColor: mode === 'dark' ? 'rgba(255,255,255,0.1)' : 'divider',
                }}
              >
                <Stack direction="row" spacing={1} alignItems="flex-start">
                  <FolderIcon sx={{ color: 'text.secondary', fontSize: 18, mt: 0.25 }} />
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      sx={{ textTransform: 'uppercase', letterSpacing: 0.5 }}
                    >
                      Data Location
                    </Typography>
                    <Tooltip title={dataPath} placement="bottom-start">
                      <Typography
                        variant="body2"
                        sx={{
                          fontFamily: 'monospace',
                          fontSize: 11,
                          wordBreak: 'break-all',
                          color: 'text.secondary',
                        }}
                      >
                        {dataPath}
                      </Typography>
                    </Tooltip>
                  </Box>
                </Stack>
              </Box>
            </Stack>
          </Box>
        </CardContent>
      </Card>
    </motion.div>
  );
}

export default AboutCard;
