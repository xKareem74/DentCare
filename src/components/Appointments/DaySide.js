import React from 'react';
import { Box, Button, ButtonBase, Paper, Stack, Typography } from '@mui/material';
import { freeSlots, fromMinutes, timeLabel } from '../../utils/clinicHours';

function SideCard({ title, action, children }) {
  return (
    <Paper
      component="section"
      elevation={0}
      sx={{ p: 2.25, border: '1px solid', borderColor: 'divider', borderRadius: 3 }}
    >
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
        <Typography component="h2" sx={{ fontSize: 17, fontWeight: 600 }}>
          {title}
        </Typography>
        {action}
      </Stack>
      {children}
    </Paper>
  );
}

const quiet = { fontSize: 14, color: 'text.secondary' };

/** Beside the day: who wants an earlier time, and what is still free. */
function DaySide({
  waiting,
  providers,
  appointments,
  hours,
  from,
  closed,
  onOpenWaitlist,
  onBook,
}) {
  const busy = appointments.filter((a) => a.status !== 'cancelled' && a.status !== 'no-show');
  const people = providers.length > 0 ? providers : [{ id: null, name: 'Free' }];
  const free = closed
    ? []
    : people.flatMap((p) =>
        freeSlots(
          hours,
          busy.filter((a) => String(a.provider_id ?? '') === String(p.id ?? '')),
          { from }
        )
          // Now is 3:07, but nobody books 3:07.
          .map((gap) => ({ ...gap, start: Math.ceil(gap.start / 15) * 15, provider: p }))
      );

  return (
    <Stack spacing={2.5} sx={{ width: { xs: '100%', lg: 270 }, flexShrink: 0 }}>
      <SideCard
        title="Waiting list"
        action={
          <Button size="small" onClick={onOpenWaitlist}>
            {waiting.length > 0 ? 'Open' : 'Add'}
          </Button>
        }
      >
        {waiting.length === 0 ? (
          <Typography sx={quiet}>Nobody is waiting for an earlier time.</Typography>
        ) : (
          <Stack spacing={1.25}>
            {waiting.slice(0, 4).map((w) => (
              <Box key={w.id}>
                <Typography dir="auto" sx={{ fontWeight: 600 }}>
                  {`${w.first_name || ''} ${w.last_name || ''}`.trim() || w.patient_name}
                </Typography>
                <Typography sx={quiet}>
                  {[w.reason, w.availability, `${w.duration || 30} minutes`]
                    .filter(Boolean)
                    .join(', ')}
                </Typography>
              </Box>
            ))}
            {waiting.length > 4 && (
              <Typography sx={quiet}>and {waiting.length - 4} more</Typography>
            )}
          </Stack>
        )}
      </SideCard>

      <SideCard title="Free times">
        {free.length === 0 ? (
          <Typography sx={quiet}>{closed ? 'The clinic is closed.' : 'Nothing free.'}</Typography>
        ) : (
          <Stack>
            {free.map((gap) => (
              <ButtonBase
                key={`${gap.provider.id}-${gap.start}`}
                onClick={() =>
                  onBook({
                    appointment_time: fromMinutes(gap.start),
                    provider_id: gap.provider.id || '',
                  })
                }
                sx={{
                  justifyContent: 'space-between',
                  gap: 1.5,
                  mx: -1,
                  px: 1,
                  py: 0.75,
                  borderRadius: 1.5,
                  fontSize: 14,
                  textAlign: 'left',
                  '&:hover': { bgcolor: 'action.hover' },
                }}
              >
                <span dir="auto">{gap.provider.name}</span>
                <Box component="span" sx={{ fontWeight: 600, whiteSpace: 'nowrap' }}>
                  {timeLabel(gap.start)} to {timeLabel(gap.end)}
                </Box>
              </ButtonBase>
            ))}
          </Stack>
        )}
      </SideCard>
    </Stack>
  );
}

export default DaySide;
