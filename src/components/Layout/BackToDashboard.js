import React from 'react';
import { IconButton, Tooltip } from '@mui/material';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import { useNavigate } from 'react-router-dom';

/** For the full lists the Dashboard opens, which have no menu entry of their own. */
function BackToDashboard() {
  const navigate = useNavigate();
  return (
    <Tooltip title="Back to Dashboard">
      <IconButton aria-label="Back to Dashboard" edge="start" onClick={() => navigate('/')}>
        <ChevronLeftIcon />
      </IconButton>
    </Tooltip>
  );
}

export default BackToDashboard;
