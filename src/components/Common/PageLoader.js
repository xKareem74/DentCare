import React from 'react';
import { Box, CircularProgress, Typography } from '@mui/material';

/**
 * PageLoader - A centered loading spinner for Suspense fallback
 * Used when lazy-loaded route components are being fetched
 */
function PageLoader() {
  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: '60vh',
        gap: 2,
      }}
    >
      <CircularProgress size={48} thickness={4} />
      <Typography variant="body2" color="text.secondary">
        Loading...
      </Typography>
    </Box>
  );
}

export default PageLoader;
