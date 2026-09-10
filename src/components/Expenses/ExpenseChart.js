import React from 'react';
import { currencySymbol } from '../../utils/currency';
import { Box, Card, CardContent, Stack, Typography } from '@mui/material';

const defaultColors = [
  '#4F46E5',
  '#059669',
  '#B45309',
  '#DC2626',
  '#4F46E5',
  '#4F46E5',
  '#ec4899',
  '#64748b',
];

function ExpenseChart({ data = [] }) {
  const total = data.reduce((sum, item) => sum + (item.total || 0), 0);

  if (!data.length || total === 0) {
    return (
      <Card sx={{ borderRadius: 3, height: '100%' }}>
        <CardContent>
          <Typography variant="subtitle2" color="text.secondary" sx={{ mb: 2 }}>
            Expense Breakdown
          </Typography>
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              height: 100,
              color: 'text.secondary',
            }}
          >
            No expense data
          </Box>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card sx={{ borderRadius: 3, height: '100%' }}>
      <CardContent>
        <Typography variant="subtitle2" color="text.secondary" sx={{ mb: 2 }}>
          Expense Breakdown
        </Typography>

        {/* Simple bar chart */}
        <Stack spacing={1.5}>
          {data.slice(0, 5).map((item, index) => {
            const percentage = total > 0 ? (item.total / total) * 100 : 0;
            const color = defaultColors[index % defaultColors.length];

            return (
              <Box key={item.category}>
                <Stack direction="row" justifyContent="space-between" sx={{ mb: 0.5 }}>
                  <Typography variant="body2" fontWeight={500} noWrap sx={{ maxWidth: '60%' }}>
                    {item.category}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {currencySymbol()}
                    {item.total?.toLocaleString(undefined, {
                      minimumFractionDigits: 0,
                      maximumFractionDigits: 0,
                    })}
                  </Typography>
                </Stack>
                <Box
                  sx={{ position: 'relative', height: 8, bgcolor: 'action.hover', borderRadius: 1 }}
                >
                  <Box
                    sx={{
                      position: 'absolute',
                      left: 0,
                      top: 0,
                      height: '100%',
                      width: `${percentage}%`,
                      bgcolor: color,
                      borderRadius: 1,
                      transition: 'width 0.5s ease-out',
                    }}
                  />
                </Box>
              </Box>
            );
          })}
        </Stack>

        {data.length > 5 && (
          <Typography variant="caption" color="text.secondary" sx={{ mt: 1, display: 'block' }}>
            +{data.length - 5} more categories
          </Typography>
        )}
      </CardContent>
    </Card>
  );
}

export default ExpenseChart;
