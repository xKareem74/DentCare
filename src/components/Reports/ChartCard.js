import React from 'react';
import { Box, Card, CardContent, Stack, Typography } from '@mui/material';
import { motion } from 'framer-motion';

function BarChart({ data, maxValue }) {
  const max = maxValue || Math.max(...data.map((d) => d.value), 1);

  return (
    <Stack spacing={2}>
      {data.map((item, index) => (
        <motion.div
          key={index}
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: index * 0.1, duration: 0.3 }}
        >
          <Box>
            <Stack
              direction="row"
              justifyContent="space-between"
              alignItems="center"
              sx={{ mb: 0.75 }}
            >
              <Stack direction="row" spacing={1} alignItems="center">
                <Box
                  sx={{
                    width: 10,
                    height: 10,
                    borderRadius: 1,
                    bgcolor: item.color || 'primary.main',
                  }}
                />
                <Typography variant="body2" fontWeight={500} noWrap sx={{ maxWidth: 160 }}>
                  {item.label}
                </Typography>
              </Stack>
              <Typography variant="body2" fontWeight={700} color="text.primary">
                {item.value}
              </Typography>
            </Stack>
            <Box
              sx={{
                height: 10,
                backgroundColor: 'action.hover',
                borderRadius: 5,
                overflow: 'hidden',
              }}
            >
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${(item.value / max) * 100}%` }}
                transition={{ delay: index * 0.1 + 0.2, duration: 0.5, ease: 'easeOut' }}
                style={{
                  height: '100%',
                  backgroundColor: item.color || '#0ea5e9',
                  borderRadius: 5,
                }}
              />
            </Box>
          </Box>
        </motion.div>
      ))}
    </Stack>
  );
}

function ChartCard({ title, subtitle, children, data, type = 'bar' }) {
  return (
    <Card sx={{ height: '100%', borderRadius: 3 }}>
      <CardContent sx={{ p: 0 }}>
        <Box sx={{ p: 2.5, borderBottom: '1px solid', borderColor: 'divider' }}>
          <Typography variant="subtitle1" fontWeight={700}>
            {title}
          </Typography>
          {subtitle && (
            <Typography variant="caption" color="text.secondary">
              {subtitle}
            </Typography>
          )}
        </Box>
        <Box sx={{ p: 2.5 }}>
          {type === 'bar' && data && data.length > 0 && <BarChart data={data} />}
          {type === 'bar' && data && data.length === 0 && (
            <Box sx={{ py: 4, textAlign: 'center' }}>
              <Typography color="text.secondary" sx={{ fontSize: 13 }}>
                No data available
              </Typography>
            </Box>
          )}
          {children}
        </Box>
      </CardContent>
    </Card>
  );
}

export default ChartCard;
