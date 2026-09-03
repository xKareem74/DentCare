import React from 'react';
import { Box, Card, CardContent, Skeleton as MuiSkeleton, Stack } from '@mui/material';

// Stat Card Skeleton
export function StatCardSkeleton() {
  return (
    <Card sx={{ height: '100%', borderRadius: 3 }}>
      <CardContent>
        <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' }}>
          <Box sx={{ flex: 1 }}>
            <MuiSkeleton variant="text" width={80} height={20} sx={{ mb: 1 }} />
            <MuiSkeleton variant="text" width={60} height={40} />
          </Box>
          <MuiSkeleton variant="rounded" width={48} height={48} sx={{ borderRadius: 2 }} />
        </Box>
      </CardContent>
    </Card>
  );
}

// Patient Card Skeleton
export function PatientCardSkeleton() {
  return (
    <Card sx={{ height: '100%', borderRadius: 3 }}>
      <CardContent>
        <Stack spacing={2}>
          <Stack direction="row" spacing={2} alignItems="center">
            <MuiSkeleton variant="circular" width={52} height={52} />
            <Box sx={{ flex: 1 }}>
              <MuiSkeleton variant="text" width="70%" height={24} />
              <MuiSkeleton variant="text" width="50%" height={18} />
            </Box>
          </Stack>
          <Stack direction="row" spacing={1}>
            <MuiSkeleton variant="rounded" width={60} height={24} sx={{ borderRadius: 2 }} />
            <MuiSkeleton variant="rounded" width={100} height={24} sx={{ borderRadius: 2 }} />
          </Stack>
        </Stack>
      </CardContent>
    </Card>
  );
}

// List Item Skeleton
export function ListItemSkeleton({ count = 3 }) {
  return (
    <Stack spacing={2}>
      {Array.from({ length: count }).map((_, index) => (
        <Box
          key={index}
          sx={{
            p: 2,
            borderRadius: 2,
            bgcolor: 'background.paper',
          }}
        >
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Box sx={{ flex: 1 }}>
              <MuiSkeleton variant="text" width="60%" height={22} />
              <MuiSkeleton variant="text" width="40%" height={18} />
            </Box>
            <Box sx={{ textAlign: 'right' }}>
              <MuiSkeleton variant="text" width={60} height={22} />
              <MuiSkeleton variant="text" width={80} height={16} />
            </Box>
          </Stack>
        </Box>
      ))}
    </Stack>
  );
}

// Table Skeleton
export function TableSkeleton({ rows = 5, columns = 4 }) {
  return (
    <Box>
      <Stack
        direction="row"
        spacing={2}
        sx={{ mb: 2, p: 2, bgcolor: 'background.default', borderRadius: 2 }}
      >
        {Array.from({ length: columns }).map((_, index) => (
          <MuiSkeleton key={index} variant="text" width={`${100 / columns}%`} height={24} />
        ))}
      </Stack>
      {Array.from({ length: rows }).map((_, rowIndex) => (
        <Stack
          key={rowIndex}
          direction="row"
          spacing={2}
          sx={{ p: 2, borderBottom: '1px solid', borderColor: 'divider' }}
        >
          {Array.from({ length: columns }).map((_, colIndex) => (
            <MuiSkeleton key={colIndex} variant="text" width={`${100 / columns}%`} height={20} />
          ))}
        </Stack>
      ))}
    </Box>
  );
}

// Card Grid Skeleton
export function CardGridSkeleton({ count = 6 }) {
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
        gap: 3,
      }}
    >
      {Array.from({ length: count }).map((_, index) => (
        <PatientCardSkeleton key={index} />
      ))}
    </Box>
  );
}

// Page Loading Skeleton
export function PageSkeleton() {
  return (
    <Box sx={{ p: 3 }}>
      <MuiSkeleton variant="text" width={200} height={40} sx={{ mb: 1 }} />
      <MuiSkeleton variant="text" width={300} height={20} sx={{ mb: 4 }} />
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: 'repeat(4, 1fr)',
          gap: 3,
          mb: 4,
        }}
      >
        <StatCardSkeleton />
        <StatCardSkeleton />
        <StatCardSkeleton />
        <StatCardSkeleton />
      </Box>
      <CardGridSkeleton count={4} />
    </Box>
  );
}

// Form Skeleton
export function FormSkeleton({ fields = 4 }) {
  return (
    <Stack spacing={2}>
      {Array.from({ length: fields }).map((_, index) => (
        <Box key={index}>
          <MuiSkeleton variant="text" width={100} height={20} sx={{ mb: 0.5 }} />
          <MuiSkeleton variant="rounded" width="100%" height={40} sx={{ borderRadius: 2 }} />
        </Box>
      ))}
    </Stack>
  );
}

// Appointment Card Skeleton
export function AppointmentSkeleton({ count = 3 }) {
  return (
    <Stack spacing={1.5}>
      {Array.from({ length: count }).map((_, index) => (
        <Box
          key={index}
          sx={{
            p: 2,
            borderRadius: 2,
            border: '1px solid',
            borderColor: 'divider',
            bgcolor: 'background.paper',
          }}
        >
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Stack direction="row" spacing={2} alignItems="center">
              <MuiSkeleton variant="circular" width={40} height={40} />
              <Box>
                <MuiSkeleton variant="text" width={140} height={22} />
                <MuiSkeleton variant="text" width={100} height={16} />
              </Box>
            </Stack>
            <Stack direction="row" spacing={1} alignItems="center">
              <MuiSkeleton variant="rounded" width={60} height={24} sx={{ borderRadius: 2 }} />
              <MuiSkeleton variant="rounded" width={80} height={24} sx={{ borderRadius: 2 }} />
            </Stack>
          </Stack>
        </Box>
      ))}
    </Stack>
  );
}

// Calendar Skeleton
export function CalendarSkeleton() {
  return (
    <Box>
      {/* Header */}
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
        <MuiSkeleton variant="circular" width={36} height={36} />
        <MuiSkeleton variant="text" width={150} height={32} />
        <MuiSkeleton variant="circular" width={36} height={36} />
      </Stack>

      {/* Day headers */}
      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 0.5, mb: 1 }}>
        {Array.from({ length: 7 }).map((_, i) => (
          <MuiSkeleton key={i} variant="text" width="100%" height={20} />
        ))}
      </Box>

      {/* Calendar cells */}
      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 0.5 }}>
        {Array.from({ length: 35 }).map((_, i) => (
          <MuiSkeleton key={i} variant="rounded" sx={{ aspectRatio: '1', borderRadius: 2 }} />
        ))}
      </Box>
    </Box>
  );
}

// Timeline Skeleton
export function TimelineSkeleton({ count = 4 }) {
  return (
    <Stack spacing={2}>
      {Array.from({ length: count }).map((_, index) => (
        <Box
          key={index}
          sx={{
            display: 'flex',
            gap: 2,
            position: 'relative',
            pl: 4,
          }}
        >
          {/* Timeline connector */}
          <Box
            sx={{
              position: 'absolute',
              left: 10,
              top: 0,
              bottom: 0,
              width: 2,
              bgcolor: 'divider',
              ...(index === 0 && { top: 20 }),
              ...(index === count - 1 && { bottom: '50%' }),
            }}
          />
          {/* Dot */}
          <MuiSkeleton
            variant="circular"
            width={20}
            height={20}
            sx={{ position: 'absolute', left: 0, top: 10 }}
          />
          {/* Content */}
          <Box sx={{ flex: 1, bgcolor: 'background.default', borderRadius: 2, p: 2 }}>
            <MuiSkeleton variant="text" width={80} height={16} sx={{ mb: 1 }} />
            <MuiSkeleton variant="text" width="80%" height={20} sx={{ mb: 0.5 }} />
            <MuiSkeleton variant="text" width="60%" height={16} />
          </Box>
        </Box>
      ))}
    </Stack>
  );
}

// Dental Chart Skeleton
export function DentalChartSkeleton() {
  return (
    <Box>
      <Stack direction="row" spacing={1} justifyContent="center" sx={{ mb: 2 }}>
        {Array.from({ length: 16 }).map((_, i) => (
          <MuiSkeleton
            key={i}
            variant="rounded"
            width={35}
            height={50}
            sx={{ borderRadius: 1.5 }}
          />
        ))}
      </Stack>
      <Stack direction="row" spacing={1} justifyContent="center">
        {Array.from({ length: 16 }).map((_, i) => (
          <MuiSkeleton
            key={i}
            variant="rounded"
            width={35}
            height={50}
            sx={{ borderRadius: 1.5 }}
          />
        ))}
      </Stack>
    </Box>
  );
}

export default {
  StatCard: StatCardSkeleton,
  PatientCard: PatientCardSkeleton,
  ListItem: ListItemSkeleton,
  Table: TableSkeleton,
  CardGrid: CardGridSkeleton,
  Page: PageSkeleton,
  Form: FormSkeleton,
  Appointment: AppointmentSkeleton,
  Calendar: CalendarSkeleton,
  Timeline: TimelineSkeleton,
  DentalChart: DentalChartSkeleton,
};
