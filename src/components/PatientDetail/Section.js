import React from 'react';
import { Box, Paper, Stack, Typography } from '@mui/material';

/** A titled box on the patient's page. */
function Section({ title, hint, actions, children }) {
  return (
    <Paper
      component="section"
      elevation={0}
      sx={{ p: 2.5, border: '1px solid', borderColor: 'divider', borderRadius: 3 }}
    >
      <Stack
        direction="row"
        justifyContent="space-between"
        alignItems="flex-start"
        flexWrap="wrap"
        useFlexGap
        spacing={1.5}
        sx={{ mb: 1.5 }}
      >
        <Box>
          <Typography component="h2" sx={{ fontSize: 17, fontWeight: 600 }}>
            {title}
          </Typography>
          {hint && <Typography sx={{ fontSize: 14, color: 'text.secondary' }}>{hint}</Typography>}
        </Box>
        {actions && (
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
            {actions}
          </Stack>
        )}
      </Stack>
      {children}
    </Paper>
  );
}

export default Section;
