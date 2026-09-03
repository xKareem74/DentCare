/**
 * Make a non-button element behave like one for keyboard users.
 *
 * A `<Box onClick={...}>` looks clickable and works with a mouse, but it
 * cannot be reached with Tab and does not respond to Enter or Space — so a
 * receptionist working by keyboard simply cannot use it. Spreading this onto
 * the element fixes all three: it becomes focusable, announces itself as a
 * button to a screen reader, and activates the same way a real button does.
 *
 *   <Box {...clickable(() => openPatient(id), 'Open Amira Hassan')} sx={...}>
 *
 * The visible focus ring comes from the theme's :focus-visible rule, so it
 * matches every other control and only appears for keyboard navigation.
 *
 * Where a real <Button>, <IconButton> or <ListItemButton> will do, use one of
 * those instead — they carry all of this already.
 */
export function clickable(onClick, label) {
  return {
    role: 'button',
    tabIndex: 0,
    onClick,
    onKeyDown: (event) => {
      // Space scrolls the page by default and Enter may submit a form, so both
      // are intercepted — the same thing a real button does.
      if (event.key === 'Enter' || event.key === ' ' || event.key === 'Spacebar') {
        event.preventDefault();
        onClick(event);
      }
    },
    ...(label ? { 'aria-label': label } : {}),
  };
}

export default clickable;
