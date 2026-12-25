import React, { useCallback, useEffect, useState } from 'react';
import { Box, Button, Collapse, Stack, Typography } from '@mui/material';
import { getVoidedBillingItemsAsync, unvoidBillingItemAsync } from '../../services/database';
import { useDataSync } from '../../hooks/useDataSync';
import { formatCurrency } from '../../utils/currency';
import { niceDate } from '../../utils/niceDate';

/** Charges that were cancelled, and why, with a way back from a mistake. */
function CancelledCharges({ patientId, canRestore }) {
  const [charges, setCharges] = useState([]);
  const [open, setOpen] = useState(false);
  const load = useCallback(
    async () => setCharges((await getVoidedBillingItemsAsync(patientId)) || []),
    [patientId]
  );
  useEffect(() => {
    load();
  }, [load]);
  useDataSync(load);

  if (charges.length === 0) return null;
  return (
    <Box sx={{ mt: 2 }}>
      <Button onClick={() => setOpen(!open)} aria-expanded={open}>
        {open ? 'Hide' : 'Show'} cancelled charges ({charges.length})
      </Button>
      <Collapse in={open} unmountOnExit>
        {charges.map((charge) => (
          <Stack
            key={charge.id}
            direction="row"
            alignItems="center"
            spacing={2}
            sx={{ py: 1.25, px: 1, borderTop: '1px solid', borderColor: 'divider' }}
          >
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography dir="auto" sx={{ fontWeight: 600 }}>
                {charge.description}
              </Typography>
              <Typography sx={{ fontSize: 14, color: 'text.secondary' }}>
                Cancelled {niceDate(charge.voided_at)}
                {charge.voided_by_name ? ` by ${charge.voided_by_name}` : ''}
                {charge.void_reason ? `: ${charge.void_reason}` : ''}
              </Typography>
            </Box>
            <Typography sx={{ color: 'text.secondary', textDecoration: 'line-through' }}>
              {formatCurrency(charge.amount)}
            </Typography>
            {canRestore && (
              <Button
                variant="outlined"
                onClick={() => unvoidBillingItemAsync(charge.id).catch(() => {})}
              >
                Bring back
              </Button>
            )}
          </Stack>
        ))}
        {canRestore && (
          <Typography sx={{ px: 1, pt: 1, fontSize: 14, color: 'text.secondary' }}>
            A charge you bring back is owed again. Money given back when it was cancelled stays
            given back.
          </Typography>
        )}
      </Collapse>
    </Box>
  );
}

export default CancelledCharges;
