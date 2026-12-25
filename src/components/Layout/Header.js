import React from 'react';
import { Box, ButtonBase, IconButton, Tooltip, Typography } from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';
import MenuIcon from '@mui/icons-material/Menu';
import { usePageBarSlots } from './PageBar';

/**
 * The one bar at the top of every page.
 *
 * The page itself supplies the title and its buttons through PageBar; this
 * draws the bar, the menu button on small screens and the search box. The
 * notification bell that never had anything behind it is gone, and so is the
 * second copy of the user's initials — both are in the side menu's footer or
 * were decoration.
 */
function Header({ isMobile = false, onMenuClick, onSearchClick }) {
  const slots = usePageBarSlots();

  return (
    <Box
      component="header"
      className="no-print"
      sx={{
        display: 'flex',
        // The page below scrolls; the bar must never be squeezed to fit it.
        flexShrink: 0,
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 1.5,
        px: { xs: 2, sm: 4 },
        py: 1.5,
        minHeight: 68,
        bgcolor: 'background.paper',
        borderBottom: '1px solid',
        borderColor: 'divider',
      }}
    >
      {isMobile && (
        <IconButton aria-label="Open menu" edge="start" onClick={onMenuClick}>
          <MenuIcon />
        </IconButton>
      )}

      <Box ref={slots?.setTitleSlot} sx={{ minWidth: 0, flex: { xs: '1 1 0', sm: '1 1 auto' } }} />

      <ButtonBase
        onClick={onSearchClick}
        aria-label="Search"
        sx={{
          display: { xs: 'none', lg: 'flex' },
          justifyContent: 'flex-start',
          gap: 1,
          width: 260,
          height: 44,
          px: 1.5,
          borderRadius: 2,
          border: '1px solid',
          borderColor: 'border.control',
          color: 'text.secondary',
          '&:hover': { borderColor: 'text.secondary' },
        }}
      >
        <SearchIcon sx={{ fontSize: 20 }} />
        <Typography sx={{ flex: 1, textAlign: 'left', fontSize: 15 }}>Find a patient</Typography>
        <Typography sx={{ fontSize: 12 }}>Ctrl+K</Typography>
      </ButtonBase>
      <Tooltip title="Search (Ctrl+K)">
        <IconButton
          onClick={onSearchClick}
          aria-label="Search"
          sx={{ display: { xs: 'inline-flex', lg: 'none' } }}
        >
          <SearchIcon />
        </IconButton>
      </Tooltip>

      <Box
        ref={slots?.setActionSlot}
        sx={{ width: { xs: '100%', sm: 'auto' }, '&:empty': { display: 'none' } }}
      />
    </Box>
  );
}

export default Header;
