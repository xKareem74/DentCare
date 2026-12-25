import React, { createContext, useContext, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Box, Stack, Typography } from '@mui/material';

/**
 * One slim bar per page.
 *
 * Every screen used to open with its own coloured banner repeating the title
 * the top bar was already showing, with the page's main button inside it. Ten
 * hand-copied versions of the same slab, each a slightly different colour.
 *
 * A page now says what it is and what its main button does, and both land in
 * the one bar the layout draws:
 *
 *   <PageBar title="Patients" subtitle="120 patients">
 *     <Button variant="contained">Add patient</Button>
 *   </PageBar>
 *
 * Rendered outside the layout (in a test, say) there is no bar to land in, so
 * it draws itself in place and nothing goes missing.
 */
const PageBarContext = createContext(null);

export function PageBarProvider({ children }) {
  const [titleSlot, setTitleSlot] = useState(null);
  const [actionSlot, setActionSlot] = useState(null);
  const value = useMemo(
    () => ({ titleSlot, setTitleSlot, actionSlot, setActionSlot }),
    [titleSlot, actionSlot]
  );
  return <PageBarContext.Provider value={value}>{children}</PageBarContext.Provider>;
}

/** The two places in the top bar a page can fill. */
export const usePageBarSlots = () => useContext(PageBarContext);

function PageBar({ title, subtitle, before, children }) {
  const slots = useContext(PageBarContext);

  const heading = (
    <Stack direction="row" alignItems="center" spacing={1} sx={{ minWidth: 0 }}>
      {before}
      <Box
        sx={{
          minWidth: 0,
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'baseline',
          columnGap: 1.5,
        }}
      >
        <Typography
          component="h1"
          dir="auto"
          sx={{ fontSize: 22, fontWeight: 700, lineHeight: 1.2 }}
        >
          {title}
        </Typography>
        {subtitle && (
          <Typography component="div" sx={{ fontSize: 14, color: 'text.secondary' }}>
            {subtitle}
          </Typography>
        )}
      </Box>
    </Stack>
  );
  const actions = children ? (
    <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
      {children}
    </Stack>
  ) : null;

  if (!slots) {
    return (
      <Stack direction="row" justifyContent="space-between" sx={{ mb: 3 }}>
        {heading}
        {actions}
      </Stack>
    );
  }

  return (
    <>
      {slots.titleSlot && createPortal(heading, slots.titleSlot)}
      {slots.actionSlot && createPortal(actions, slots.actionSlot)}
    </>
  );
}

export default PageBar;
