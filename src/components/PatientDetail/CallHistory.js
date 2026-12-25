import React, { useCallback, useEffect, useState } from 'react';
import { Box, Stack, Typography } from '@mui/material';
import { format, parseISO } from 'date-fns';
import { getContactLogByPatientAsync } from '../../services/database';
import { useDataSync } from '../../hooks/useDataSync';
import { CHANNEL_LABELS, OUTCOME_LABELS } from '../../data/callOutcomes';
import Section from './Section';

/** Every time the clinic tried to reach this patient, newest first. */
function CallHistory({ patientId }) {
  const [calls, setCalls] = useState(null);
  const load = useCallback(async () => {
    setCalls(await getContactLogByPatientAsync(patientId, 200));
  }, [patientId]);
  useEffect(() => {
    load();
  }, [load]);
  useDataSync(load);

  return (
    <Section title="Calls and messages" hint="Logged from the Dashboard and the To confirm list.">
      {calls?.length === 0 && (
        <Typography color="text.secondary">
          Nobody has logged a call to this patient yet.
        </Typography>
      )}
      {(calls || []).map((call, i) => (
        <Stack
          key={call.id}
          direction="row"
          spacing={2}
          alignItems="baseline"
          sx={{ py: 1.25, borderTop: i ? '1px solid' : 0, borderColor: 'divider' }}
        >
          <Typography sx={{ width: 170, flexShrink: 0, fontSize: 14, color: 'text.secondary' }}>
            {format(parseISO(call.created_at), 'd MMM yyyy, h:mm a')}
          </Typography>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography sx={{ fontWeight: 600 }}>
              {OUTCOME_LABELS[call.outcome] || call.outcome}
            </Typography>
            {call.notes && (
              <Typography dir="auto" sx={{ fontSize: 14 }}>
                {call.notes}
              </Typography>
            )}
          </Box>
          <Typography sx={{ fontSize: 14, color: 'text.secondary', textAlign: 'right' }}>
            {[CHANNEL_LABELS[call.channel], call.logged_by && `by ${call.logged_by}`]
              .filter(Boolean)
              .join(' ')}
          </Typography>
        </Stack>
      ))}
    </Section>
  );
}

export default CallHistory;
