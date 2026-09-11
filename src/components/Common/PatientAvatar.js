import React from 'react';
import { Avatar } from '@mui/material';
import PersonIcon from '@mui/icons-material/Person';

/**
 * The mark that stands for a patient.
 *
 * A person mark, not a photograph and not initials. Patient photos were never
 * going to be taken here, so the camera and the stored file went; initials
 * went with them because a coloured disc per patient classified nothing and
 * made a long list noisy.
 *
 * It lives here, as one component, because the change to the person mark was
 * made screen by screen and the dashboard was missed — so the schedule kept
 * showing coloured initials next to every name while the patient list beside
 * it showed person marks. Anything that needs to stand in for a patient should
 * use this rather than building another Avatar by hand.
 *
 * @param {number} size   the disc, in pixels
 * @param {number} [iconSize]  the mark inside it; defaults to half the disc
 * @param {object} [sx]   overrides, for the few places that sit on a colour
 */
function PatientAvatar({ size = 40, iconSize, sx = {}, ...rest }) {
  return (
    <Avatar
      sx={{
        width: size,
        height: size,
        bgcolor: 'action.hover',
        color: 'text.secondary',
        ...sx,
      }}
      {...rest}
    >
      <PersonIcon sx={{ fontSize: iconSize || Math.round(size * 0.5) }} />
    </Avatar>
  );
}

export default PatientAvatar;
