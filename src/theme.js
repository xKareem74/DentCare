import { createTheme, alpha } from '@mui/material/styles';

// Modern Indigo/Purple color palette - Fresh & Professional
const colors = {
  // The one accent. Buttons, selection and links - nothing else.
  primary: {
    main: '#4338CA',
    light: '#818CF8',
    dark: '#3730A3',
    50: '#EEECFB',
    100: '#DEDAF7',
    200: '#C7D2FE',
    300: '#A5B4FC',
    400: '#818CF8',
    500: '#6366F1',
    600: '#4338CA',
    700: '#4338CA',
    800: '#3730A3',
    900: '#312E81',
  },
  // Secondary and accent were a cyan and a purple competing with the indigo
  // for attention. They keep their names so nothing has to be rewritten, and
  // resolve to the one accent - a component that asks for "secondary" now
  // gets the same quiet indigo instead of introducing a third hue.
  secondary: {
    main: '#4338CA',
    light: '#818CF8',
    dark: '#3730A3',
    50: '#EEECFB',
    100: '#DEDAF7',
    200: '#C7D2FE',
    300: '#A5B4FC',
    400: '#818CF8',
    500: '#6366F1',
    600: '#4338CA',
    700: '#4338CA',
    800: '#3730A3',
    900: '#312E81',
  },
  accent: {
    main: '#4338CA',
    light: '#818CF8',
    dark: '#3730A3',
    50: '#EEECFB',
    100: '#DEDAF7',
    200: '#C7D2FE',
    // Chart series keep distinct hues on purpose: categorical data is the one
    // place several colours carry meaning rather than decoration.
    pink: '#DB2777',
    orange: '#EA580C',
    lime: '#65A30D',
  },
  // Status colours, and only status. Deeper than before so they read as a
  // signal on a white ground and stay legible at caption size.
  success: {
    main: '#059669',
    light: '#10B981',
    dark: '#047857',
    50: '#ECFDF5',
    100: '#D1FAE5',
  },
  // Warning - Amber
  warning: {
    main: '#B45309',
    light: '#D97706',
    dark: '#92400E',
    50: '#FFFBEB',
    100: '#FEF3C7',
  },
  // Error - Red
  error: {
    main: '#DC2626',
    light: '#EF4444',
    dark: '#B91C1C',
    50: '#FEF2F2',
    100: '#FEE2E2',
  },
  // Info - Blue
  info: {
    main: '#4338CA',
    light: '#818CF8',
    dark: '#3730A3',
    50: '#EEECFB',
    100: '#DEDAF7',
  },
  // Neutral - plain grey, so the one accent is the only colour on the page
  neutral: {
    50: '#F6F6F8',
    100: '#ECEDF0',
    200: '#E4E5E9',
    300: '#CDD0D8',
    400: '#8A909C',
    500: '#5B616E',
    600: '#454A55',
    700: '#343842',
    800: '#1F2229',
    900: '#16181D',
  },
};

// Modern gradients
// Flat colours behind gradient names.
//
// Eleven gradients were spread over headers, stat cards, buttons and the
// sidebar. Keeping the keys and returning solid colours retires all of them
// at once, without touching the components that ask for them.
const gradients = {
  primary: '#4338CA',
  primaryHover: '#3730A3',
  primarySoft: '#EEF2FF',

  secondary: '#4338CA',
  secondaryHover: '#3730A3',

  accent: '#4338CA',
  accentWarm: '#B45309',

  success: '#059669',
  warning: '#B45309',
  error: '#DC2626',
  info: '#4338CA',

  dark: '#1E293B',
  sidebar: '#111827',
  sidebarActive: 'rgba(255, 255, 255, 0.08)',

  cardPrimary: '#4338CA',
  cardSecondary: '#4338CA',
  cardAccent: '#4338CA',
  cardSuccess: '#059669',
  cardWarning: '#B45309',
  cardError: '#DC2626',
  cardInfo: '#4338CA',

  subtle: '#F8FAFC',
  subtlePrimary: '#EEF2FF',
  subtleSecondary: '#F8FAFC',

  glass: '#FFFFFF',
  glassDark: '#1E293B',
};

// Shadows for different elevation levels
// A hairline separates a card from the page more quietly than a drop shadow,
// and does not stack into visual noise when cards sit next to each other.
// The keys stay so existing references keep working.
const shadows = {
  sm: 'none',
  DEFAULT: 'none',
  md: '0 1px 2px 0 rgb(15 23 42 / 0.04)',
  lg: '0 2px 8px -2px rgb(15 23 42 / 0.08)',
  xl: '0 8px 24px -8px rgb(15 23 42 / 0.12)',
  '2xl': '0 16px 40px -12px rgb(15 23 42 / 0.16)',
  primary: 'none',
  primaryHover: 'none',
  secondary: 'none',
  card: 'none',
  cardHover: 'none',
  elevated: '0 1px 2px 0 rgb(15 23 42 / 0.04)',
};

/**
 * The sizes this app actually sets by hand.
 *
 * There are 444 inline `fontSize` values across the components — about 150 of
 * them sizing icons, which is how MUI icons work and is fine, and the rest
 * choosing a text size per call site. So there is a type scale, and the app
 * does not use it: two screens showing the same kind of thing end up a pixel
 * apart because each picked its own number.
 *
 * These are the sizes in use, named. New code should reach for one of these
 * rather than inventing a figure, and a value that is not on this list is
 * worth a second look. Sizes in px because that is how every existing call
 * site writes them; the Typography variants above stay in rem.
 */
const typeScale = {
  /** 10px — chip text, badge counts. The smallest thing that stays legible. */
  micro: 10,
  /** 11px — uppercase section labels, dense table captions. */
  tiny: 11,
  /** 12px — captions, helper text. */
  small: 12,
  /** 13px — dense body text, list rows. */
  compact: 13,
  /** 14px — default body. */
  base: 14,
  /** 16px — emphasised body, dialog labels. */
  medium: 16,
  /** 18px — card titles set inline rather than as a variant. */
  large: 18,
  /** 20px — the largest inline size; anything bigger belongs to a variant. */
  xlarge: 20,
};

/**
 * One palette, generated for both modes.
 *
 * The two palettes were written out separately — the light one here, a second
 * literal copy 700 lines below for dark. Nothing kept them in step, so
 * adjusting the warning amber in one mode and forgetting the other was a
 * single edit away, and the two modes would then disagree about what "warning"
 * means. That is exactly the drift statusTokens.js was written to end, and it
 * had been reintroduced one level up.
 *
 * A dark palette is not an inverted light one. Each role names which step of
 * its ramp to use in each mode: on a dark ground the saturated mid-tones go
 * muddy, so dark mode steps one lighter and derives its soft fills from alpha
 * rather than from the 50/100 tints, which would glow.
 */
const SEMANTIC_ROLES = ['primary', 'secondary', 'success', 'warning', 'error', 'info'];

// Where dark mode has no ramp step light enough, it names one. These are the
// only per-mode literals left, and they sit together rather than scattered.
const DARK_HIGHLIGHT = {
  primary: colors.primary[300],
  secondary: colors.secondary[300],
  success: '#6EE7B7',
  warning: '#FCD34D',
  error: '#FCA5A5',
  info: '#93C5FD',
};

function semanticColor(role, mode) {
  const ramp = colors[role];
  if (mode === 'dark') {
    return {
      main: ramp.light,
      light: DARK_HIGHLIGHT[role],
      dark: ramp.main,
      contrastText: '#ffffff',
      // Derived from the accent at low opacity so a soft fill sits *on* the
      // dark ground rather than punching a pale hole in it.
      soft: alpha(ramp.light, 0.16),
      softBorder: alpha(ramp.light, 0.32),
    };
  }
  return {
    main: ramp.main,
    light: ramp.light,
    dark: ramp.dark,
    contrastText: '#ffffff',
    soft: ramp[50],
    softBorder: ramp[100],
  };
}

/** The whole palette for a mode, semantic roles and surfaces alike. */
function buildPalette(mode) {
  const isDark = mode === 'dark';
  const accent = isDark ? colors.primary.light : colors.primary.main;

  const palette = { mode };
  SEMANTIC_ROLES.forEach((role) => {
    palette[role] = semanticColor(role, mode);
  });

  palette.background = {
    default: isDark ? colors.neutral[900] : colors.neutral[50],
    paper: isDark ? colors.neutral[800] : '#ffffff',
  };
  palette.text = {
    primary: isDark ? colors.neutral[100] : colors.neutral[900],
    secondary: isDark ? '#A3A9B5' : colors.neutral[500],
  };
  // Text and icons sitting on a soft fill of the accent.
  palette.primary.onSoft = isDark ? colors.primary[200] : colors.primary.main;
  // The outline of something you can press or type in: darker than a divider.
  palette.border = { control: isDark ? '#4A505C' : colors.neutral[300] };
  palette.divider = isDark ? colors.neutral[700] : colors.neutral[200];
  palette.action = {
    // A touch stronger in dark mode: the same 4% over a dark ground is
    // invisible, so a row would give no sign it was hoverable.
    hover: alpha(accent, isDark ? 0.08 : 0.04),
    selected: alpha(accent, isDark ? 0.16 : 0.08),
    focus: alpha(accent, isDark ? 0.16 : 0.12),
  };

  return palette;
}

const theme = createTheme({
  palette: buildPalette('light'),
  spacing: 8,
  // One radius for the whole app. Eight different values were in use, which
  // is why nothing looked like it belonged to the same family.
  //
  // The unit is 4, because that is what sx multiplies: `borderRadius: 2` is 8px
  // for a button and `3` is 12px for a card. At 8 the same numbers in the
  // components came out as 16 and 24, which is why every box looked inflated.
  shape: {
    borderRadius: 4,
  },
  shadows: [
    'none',
    shadows.sm,
    shadows.DEFAULT,
    shadows.md,
    shadows.lg,
    shadows.xl,
    shadows['2xl'],
    ...Array(18).fill(shadows['2xl']),
  ],
  typography: {
    htmlFontSize: 16,
    fontSize: 14,
    fontFamily: [
      'Inter',
      '-apple-system',
      'BlinkMacSystemFont',
      'Segoe UI',
      'Roboto',
      'Helvetica Neue',
      'Arial',
      'sans-serif',
    ].join(','),
    // The top of the scale was MUI's web defaults — h1 at 6rem, h2 at 3.75rem,
    // h3 at 3rem. Poster sizes, in a desktop clinic app that renders none of
    // them: h1, h2 and h3 have zero uses across the whole codebase, while h4,
    // h5 and h6 carry every real heading. Left as they were, the scale was a
    // ladder with nothing on the top three rungs and no step small enough for
    // the labels the app actually writes, which is why four hundred call sites
    // type a number instead.
    //
    // Re-pitched for this app: h3 is now the largest figure anyone would put on
    // a dashboard tile, and the sizes below it are unchanged, because those are
    // in use and look right.
    h1: { fontSize: '2.75rem', fontWeight: 800, letterSpacing: '-0.02em', lineHeight: 1.15 },
    h2: { fontSize: '2.25rem', fontWeight: 700, letterSpacing: '-0.02em', lineHeight: 1.2 },
    h3: { fontSize: '1.875rem', fontWeight: 700, letterSpacing: '-0.01em', lineHeight: 1.25 },
    h4: { fontSize: '2.125rem', fontWeight: 700, letterSpacing: '-0.01em', lineHeight: 1.235 },
    h5: { fontSize: '1.5rem', fontWeight: 600, lineHeight: 1.334 },
    h6: { fontSize: '1.25rem', fontWeight: 600, lineHeight: 1.6 },
    subtitle1: { fontSize: '1rem', fontWeight: 500, lineHeight: 1.75 },
    subtitle2: { fontSize: '0.875rem', fontWeight: 600, lineHeight: 1.57 },
    body1: { fontSize: '1rem', lineHeight: 1.6 },
    body2: { fontSize: '0.875rem', lineHeight: 1.5 },
    button: { fontSize: '0.875rem', fontWeight: 600, letterSpacing: '0.01em', lineHeight: 1.75 },
    caption: { fontSize: '0.75rem', lineHeight: 1.66 },
    overline: { fontSize: '0.75rem', lineHeight: 2.66 },
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        // Keyboard focus was invisible everywhere: the theme set no focus
        // style at all, and index.css had a .focus-ring class nothing used.
        // :focus-visible only fires for keyboard navigation, so this costs
        // mouse users nothing.
        ':focus-visible': {
          outline: `2px solid ${colors.primary.main}`,
          outlineOffset: '2px',
          borderRadius: '4px',
        },
        body: {
          scrollbarWidth: 'thin',
          '&::-webkit-scrollbar': {
            width: '8px',
            height: '8px',
          },
          '&::-webkit-scrollbar-thumb': {
            backgroundColor: colors.neutral[300],
            borderRadius: '4px',
            '&:hover': {
              backgroundColor: colors.neutral[400],
            },
          },
          '&::-webkit-scrollbar-track': {
            backgroundColor: 'transparent',
          },
        },
      },
    },
    MuiCard: {
      styleOverrides: {
        root: {
          borderRadius: 12,
          boxShadow: 'none',
          border: `1px solid ${colors.neutral[200]}`,
          // The lift-on-hover fired on every card on the page as the pointer
          // crossed it. On a dashboard of a dozen cards that reads as the
          // screen twitching, so cards now sit still.
          transition: 'border-color 0.15s ease',
          '&:hover': {
            borderColor: colors.neutral[300],
          },
        },
      },
    },
    // Room, added where it is felt: inside cards rather than by widening every
    // gap in the app, which would push fixed-width layouts around.
    MuiCardContent: {
      styleOverrides: {
        root: {
          padding: 24,
          '&:last-child': { paddingBottom: 24 },
        },
      },
    },
    MuiPaper: {
      styleOverrides: {
        root: {
          backgroundImage: 'none',
        },
        rounded: { borderRadius: 12 },
        elevation1: {
          boxShadow: shadows.DEFAULT,
        },
        elevation2: {
          boxShadow: shadows.md,
        },
        elevation3: {
          boxShadow: shadows.lg,
        },
      },
    },
    MuiButton: {
      styleOverrides: {
        root: {
          textTransform: 'none',
          fontWeight: 600,
          borderRadius: 8,
          minHeight: 40,
          padding: '6px 16px',
          fontSize: '0.9375rem',
          lineHeight: 1.5,
          '@media (pointer: coarse)': { minHeight: 44 },
          minWidth: 64,
          transition: 'all 0.12s ease',
        },
        sizeSmall: {
          minHeight: 34,
          padding: '4px 12px',
          fontSize: '0.8125rem',
        },
        sizeLarge: {
          padding: '8px 22px',
          fontSize: '0.9375rem',
        },
        contained: {
          boxShadow: 'none',
          '&:hover': {
            boxShadow: 'none',
          },
        },
        containedPrimary: {
          backgroundColor: colors.primary.main,
          '&:hover': {
            backgroundColor: colors.primary.dark,
          },
        },
        containedSecondary: {
          backgroundColor: colors.secondary.main,
          '&:hover': {
            backgroundColor: colors.secondary.dark,
            boxShadow: shadows.secondary,
          },
        },
        outlined: {
          borderWidth: 1,
        },
        // Quiet by default: ink on white with a grey edge. The one filled button
        // on a page is the one to press; the rest should not compete with it.
        outlinedPrimary: ({ theme: t }) => ({
          color: t.palette.text.primary,
          borderColor: t.palette.border?.control || t.palette.divider,
          backgroundColor: t.palette.background.paper,
          '&:hover': {
            borderColor: t.palette.text.secondary,
            backgroundColor: t.palette.background.default,
          },
        }),
        text: {
          '&:hover': {
            backgroundColor: alpha(colors.primary.main, 0.08),
          },
        },
      },
      variants: [
        {
          props: { variant: 'gradient' },
          style: {
            background: gradients.primary,
            color: '#ffffff',
            boxShadow: shadows.primary,
            '&:hover': {
              background: gradients.primaryHover,
              boxShadow: shadows.primaryHover,
              transform: 'translateY(-2px)',
            },
          },
        },
        {
          props: { variant: 'soft' },
          style: {
            backgroundColor: colors.primary[50],
            color: colors.primary.main,
            '&:hover': {
              backgroundColor: colors.primary[100],
            },
          },
        },
      ],
    },
    MuiIconButton: {
      styleOverrides: {
        root: {
          padding: 8,
          borderRadius: 8,
          transition: 'all 0.12s ease',
          '&:hover': {
            backgroundColor: alpha(colors.primary.main, 0.08),
          },
          // Fingers are not mouse pointers, and much of this app is small icon
          // buttons at 34px. `pointer: coarse` picks out touch specifically, so
          // nothing changes for someone at the desk with a mouse.
          '@media (pointer: coarse)': { minWidth: 44, minHeight: 44 },
        },
        sizeSmall: {
          padding: 5,
        },
        sizeLarge: {
          padding: 12,
        },
      },
    },
    /**
     * Dialogs fill the screen on a phone.
     *
     * There are 201 dialogs in the app and not one handled a small screen: each
     * stayed a floating box with the page dimmed behind it, so a form squeezed
     * into a narrow column with its buttons somewhere below the fold. Done here
     * rather than as a prop in 201 places, so a dialog written tomorrow behaves
     * too.
     */
    MuiDialog: {
      styleOverrides: {
        paper: ({ theme: t }) => ({
          borderRadius: 16,
          boxShadow: shadows['2xl'],
          [t.breakpoints.down('sm')]: {
            margin: 0,
            width: '100%',
            maxWidth: '100%',
            height: '100%',
            maxHeight: '100%',
            borderRadius: 0,
          },
        }),
      },
    },
    MuiDialogTitle: {
      styleOverrides: {
        root: {
          fontSize: '1.25rem',
          fontWeight: 600,
          padding: '16px 24px',
        },
      },
    },
    MuiDialogContent: {
      styleOverrides: {
        root: ({ theme: t }) => ({
          padding: '20px 24px',
          [t.breakpoints.down('sm')]: { padding: '16px' },
        }),
      },
    },
    MuiDialogActions: {
      styleOverrides: {
        root: ({ theme: t }) => ({
          padding: '8px 24px 16px',
          [t.breakpoints.down('sm')]: {
            // Thumbs reach the bottom of a phone, not the middle, and a row of
            // small buttons is the easiest thing to mis-tap.
            padding: 16,
            gap: 8,
            '& .MuiButton-root': { flex: 1, minHeight: 44 },
          },
        }),
      },
    },
    MuiChip: {
      styleOverrides: {
        root: {
          fontSize: '0.8125rem',
          height: 32,
          fontWeight: 500,
          borderRadius: 6,
          // Status chips carry their colour in the text now rather than in a
          // filled block, so they need an outline to still read as a chip.
          // A chip that sets its own background keeps it and gains the
          // hairline, which is what the rest of the app already looks like.
          border: '1px solid',
          borderColor: 'currentColor',
          opacity: 1,
          // A plain count or label carries no status, so it gets no black box.
          '&.MuiChip-colorDefault': { borderColor: colors.neutral[300] },
        },
        sizeSmall: {
          fontSize: '0.75rem',
          height: 24,
        },
        filled: {
          '&.MuiChip-colorPrimary': {
            background: colors.primary[100],
            color: colors.primary[700],
          },
          '&.MuiChip-colorSecondary': {
            background: colors.secondary[100],
            color: colors.secondary[700],
          },
          '&.MuiChip-colorSuccess': {
            background: colors.success[50],
            color: colors.success.dark,
          },
          '&.MuiChip-colorWarning': {
            background: colors.warning[50],
            color: colors.warning.dark,
          },
          '&.MuiChip-colorError': {
            background: colors.error[50],
            color: colors.error.dark,
          },
          '&.MuiChip-colorInfo': {
            background: colors.info[50],
            color: colors.info.dark,
          },
        },
      },
    },
    MuiTableContainer: {
      styleOverrides: {
        // Ten screens show tables of five or six columns. On a phone they were
        // cut off at the edge with nothing to say more existed; the table now
        // scrolls sideways inside its card while the page itself does not.
        root: {
          overflowX: 'auto',
          WebkitOverflowScrolling: 'touch',
        },
      },
    },
    MuiTextField: {
      defaultProps: {
        size: 'medium',
      },
      styleOverrides: {
        root: {
          '& .MuiOutlinedInput-root': {
            borderRadius: 8,
            transition: 'all 0.2s ease',
            '&:hover .MuiOutlinedInput-notchedOutline': {
              borderColor: colors.primary.main,
            },
            '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
              borderWidth: '2px',
              borderColor: colors.primary.main,
            },
          },
          '& .MuiInputLabel-root.Mui-focused': {
            color: colors.primary.main,
          },
        },
      },
    },
    MuiInputBase: {
      styleOverrides: {
        root: {
          fontSize: '1rem',
          '&.MuiOutlinedInput-root': {
            backgroundColor: 'background.paper',
          },
        },
        input: {
          padding: '16.5px 14px',
        },
        inputSizeSmall: {
          padding: '8.5px 14px',
        },
      },
    },
    MuiInputLabel: {
      styleOverrides: {
        root: {
          fontSize: '1rem',
        },
      },
    },
    MuiMenuItem: {
      styleOverrides: {
        root: {
          fontSize: '1rem',
          minHeight: 48,
          padding: '6px 16px',
        },
      },
    },
    MuiTableCell: {
      styleOverrides: {
        root: {
          fontSize: '0.875rem',
          padding: '16px',
        },
        head: {
          fontSize: '0.875rem',
          fontWeight: 600,
          backgroundColor: colors.neutral[50],
          color: colors.neutral[600],
          borderBottom: `2px solid ${colors.neutral[200]}`,
        },
        body: {
          borderColor: colors.neutral[100],
        },
        sizeSmall: {
          padding: '6px 16px',
        },
      },
    },
    MuiTableRow: {
      styleOverrides: {
        root: {
          transition: 'background-color 0.15s ease',
          '&:hover': {
            backgroundColor: alpha(colors.primary.main, 0.04),
          },
        },
      },
    },
    MuiTab: {
      styleOverrides: {
        root: {
          textTransform: 'none',
          fontWeight: 500,
          fontSize: '0.875rem',
          minWidth: 90,
          minHeight: 48,
          padding: '12px 16px',
          transition: 'all 0.12s ease',
          '&.Mui-selected': { fontWeight: 600 },
        },
      },
    },
    MuiToggleButton: {
      styleOverrides: {
        root: ({ theme: t }) => ({
          textTransform: 'none',
          fontWeight: 600,
          fontSize: '0.875rem',
          minHeight: 40,
          borderRadius: 8,
          color: t.palette.text.secondary,
          borderColor: t.palette.border?.control || t.palette.divider,
          '&.Mui-selected, &.Mui-selected:hover': {
            color: t.palette.primary.onSoft,
            backgroundColor: t.palette.primary.soft,
          },
        }),
      },
    },
    MuiTabs: {
      styleOverrides: {
        // A tab row wider than the screen was cropped, so the last tabs could
        // not be reached at all on a phone.
        root: { '& .MuiTabs-scroller': { overflowX: 'auto !important' } },
        indicator: {
          height: 3,
          borderRadius: '3px 3px 0 0',
          // A two-stop gradient across a 3px line is invisible; it was only
          // ever costing a repaint.
          backgroundColor: colors.primary.main,
        },
      },
    },
    MuiAlert: {
      styleOverrides: {
        root: {
          borderRadius: 12,
        },
        standardInfo: {
          backgroundColor: colors.info[50],
          color: colors.info.dark,
          '& .MuiAlert-icon': {
            color: colors.info.main,
          },
        },
        standardSuccess: {
          backgroundColor: colors.success[50],
          color: colors.success.dark,
          '& .MuiAlert-icon': {
            color: colors.success.main,
          },
        },
        standardWarning: {
          backgroundColor: colors.warning[50],
          color: colors.warning.dark,
          '& .MuiAlert-icon': {
            color: colors.warning.main,
          },
        },
        standardError: {
          backgroundColor: colors.error[50],
          color: colors.error.dark,
          '& .MuiAlert-icon': {
            color: colors.error.main,
          },
        },
      },
    },
    MuiTooltip: {
      styleOverrides: {
        tooltip: {
          backgroundColor: colors.neutral[800],
          borderRadius: 8,
          fontSize: '0.75rem',
          fontWeight: 500,
          padding: '8px 12px',
          boxShadow: shadows.lg,
        },
        arrow: {
          color: colors.neutral[800],
        },
      },
    },
    MuiAvatar: {
      styleOverrides: {
        root: {
          fontWeight: 600,
        },
        colorDefault: {
          background: gradients.primary,
          color: '#ffffff',
        },
      },
    },
    MuiLinearProgress: {
      styleOverrides: {
        root: {
          borderRadius: 4,
          backgroundColor: colors.neutral[200],
        },
        bar: {
          borderRadius: 4,
          background: gradients.primary,
        },
      },
    },
    MuiCircularProgress: {
      styleOverrides: {
        root: {
          color: colors.primary.main,
        },
      },
    },
    MuiStepper: {
      styleOverrides: {
        root: {
          '& .MuiStepIcon-root': {
            color: colors.neutral[300],
            '&.Mui-active': {
              color: colors.primary.main,
            },
            '&.Mui-completed': {
              color: colors.success.main,
            },
          },
        },
      },
    },
    MuiDrawer: {
      styleOverrides: {
        paper: {
          borderRight: 'none',
        },
      },
    },
    MuiFab: {
      styleOverrides: {
        root: {
          boxShadow: shadows.lg,
          '&:hover': {
            boxShadow: shadows.xl,
          },
        },
        primary: {
          background: gradients.primary,
          '&:hover': {
            background: gradients.primaryHover,
          },
        },
      },
    },
    MuiListItemButton: {
      styleOverrides: {
        root: {
          borderRadius: 10,
          transition: 'all 0.12s ease',
          '&.Mui-selected': {
            background: gradients.sidebarActive,
            '&:hover': {
              background: gradients.sidebarActive,
            },
          },
        },
      },
    },
    MuiBadge: {
      styleOverrides: {
        colorPrimary: {
          background: gradients.primary,
        },
      },
    },
    MuiSwitch: {
      styleOverrides: {
        root: {
          '& .MuiSwitch-switchBase.Mui-checked': {
            color: colors.primary.main,
            '& + .MuiSwitch-track': {
              backgroundColor: colors.primary.main,
            },
          },
        },
      },
    },
    MuiSlider: {
      styleOverrides: {
        root: {
          color: colors.primary.main,
        },
        thumb: {
          '&:hover, &.Mui-focusVisible': {
            boxShadow: `0 0 0 8px ${alpha(colors.primary.main, 0.16)}`,
          },
        },
      },
    },
  },
});

// Create dark theme variant
const darkTheme = createTheme({
  ...theme,
  palette: buildPalette('dark'),
  components: {
    ...theme.components,
    MuiCssBaseline: {
      styleOverrides: {
        // Keyboard focus was invisible everywhere: the theme set no focus
        // style at all, and index.css had a .focus-ring class nothing used.
        // :focus-visible only fires for keyboard navigation, so this costs
        // mouse users nothing.
        ':focus-visible': {
          outline: `2px solid ${colors.primary.light}`,
          outlineOffset: '2px',
          borderRadius: '4px',
        },
        body: {
          scrollbarWidth: 'thin',
          '&::-webkit-scrollbar': {
            width: '8px',
            height: '8px',
          },
          '&::-webkit-scrollbar-thumb': {
            backgroundColor: colors.neutral[600],
            borderRadius: '4px',
            '&:hover': {
              backgroundColor: colors.neutral[500],
            },
          },
          '&::-webkit-scrollbar-track': {
            backgroundColor: 'transparent',
          },
        },
      },
    },
    MuiCard: {
      styleOverrides: {
        root: {
          borderRadius: 12,
          boxShadow: 'none',
          border: `1px solid ${colors.neutral[700]}`,
          backgroundColor: colors.neutral[800],
        },
      },
    },
    MuiPaper: {
      styleOverrides: {
        root: {
          backgroundImage: 'none',
          backgroundColor: colors.neutral[800],
        },
        rounded: { borderRadius: 12 },
      },
    },
    MuiTableCell: {
      styleOverrides: {
        head: {
          fontWeight: 600,
          backgroundColor: colors.neutral[700],
          color: colors.neutral[200],
          borderBottom: `2px solid ${colors.neutral[600]}`,
        },
        body: {
          borderColor: colors.neutral[700],
        },
      },
    },
    MuiTableRow: {
      styleOverrides: {
        root: {
          '&:hover': {
            backgroundColor: alpha(colors.primary.light, 0.08),
          },
        },
      },
    },
    MuiInputBase: {
      styleOverrides: {
        root: {
          '&.MuiOutlinedInput-root': {
            backgroundColor: colors.neutral[900],
          },
        },
      },
    },
    MuiTextField: {
      styleOverrides: {
        root: {
          '& .MuiOutlinedInput-root': {
            '&:hover .MuiOutlinedInput-notchedOutline': {
              borderColor: colors.primary.light,
            },
            '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
              borderColor: colors.primary.light,
            },
          },
          '& .MuiInputLabel-root.Mui-focused': {
            color: colors.primary.light,
          },
        },
      },
    },
    MuiChip: {
      styleOverrides: {
        filled: {
          '&.MuiChip-colorPrimary': {
            background: alpha(colors.primary.light, 0.2),
            color: colors.primary[300],
          },
          '&.MuiChip-colorSecondary': {
            background: alpha(colors.secondary.light, 0.2),
            color: colors.secondary[300],
          },
          '&.MuiChip-colorSuccess': {
            background: alpha(colors.success.light, 0.2),
            color: colors.success.light,
          },
          '&.MuiChip-colorWarning': {
            background: alpha(colors.warning.light, 0.2),
            color: colors.warning.light,
          },
          '&.MuiChip-colorError': {
            background: alpha(colors.error.light, 0.2),
            color: colors.error.light,
          },
          '&.MuiChip-colorInfo': {
            background: alpha(colors.info.light, 0.2),
            color: colors.info.light,
          },
        },
      },
    },
    MuiAlert: {
      styleOverrides: {
        standardInfo: {
          backgroundColor: alpha(colors.info.main, 0.15),
          color: colors.info.light,
          '& .MuiAlert-icon': {
            color: colors.info.light,
          },
        },
        standardSuccess: {
          backgroundColor: alpha(colors.success.main, 0.15),
          color: colors.success.light,
          '& .MuiAlert-icon': {
            color: colors.success.light,
          },
        },
        standardWarning: {
          backgroundColor: alpha(colors.warning.main, 0.15),
          color: colors.warning.light,
          '& .MuiAlert-icon': {
            color: colors.warning.light,
          },
        },
        standardError: {
          backgroundColor: alpha(colors.error.main, 0.15),
          color: colors.error.light,
          '& .MuiAlert-icon': {
            color: colors.error.light,
          },
        },
      },
    },
    MuiTooltip: {
      styleOverrides: {
        tooltip: {
          backgroundColor: colors.neutral[700],
          boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.3)',
        },
        arrow: {
          color: colors.neutral[700],
        },
      },
    },
    MuiAvatar: {
      styleOverrides: {
        colorDefault: {
          background: gradients.primary,
          color: '#ffffff',
        },
      },
    },
    MuiLinearProgress: {
      styleOverrides: {
        root: {
          backgroundColor: colors.neutral[700],
        },
      },
    },
    MuiDrawer: {
      styleOverrides: {
        paper: {
          backgroundColor: colors.neutral[900],
          borderRight: `1px solid ${colors.neutral[700]}`,
        },
      },
    },
    MuiListItemButton: {
      styleOverrides: {
        root: {
          '&.Mui-selected': {
            background:
              'linear-gradient(90deg, rgba(129, 140, 248, 0.2) 0%, rgba(129, 140, 248, 0.05) 100%)',
            '&:hover': {
              background:
                'linear-gradient(90deg, rgba(129, 140, 248, 0.25) 0%, rgba(129, 140, 248, 0.08) 100%)',
            },
          },
        },
      },
    },
  },
});

// Helper to get theme based on mode
const getTheme = (mode) => (mode === 'dark' ? darkTheme : theme);

// ============================================
// Enhanced Animation Variants (Framer Motion)
// ============================================

// Optimized easing curves
const easings = {
  smooth: [0.25, 0.1, 0.25, 1],
  snappy: [0.4, 0, 0.2, 1],
  bounce: [0.68, -0.55, 0.265, 1.55],
  elastic: [0.175, 0.885, 0.32, 1.275],
};

// Page/Container animations
const pageVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      duration: 0.2,
      ease: easings.smooth,
      staggerChildren: 0.02,
      delayChildren: 0,
    },
  },
  exit: {
    opacity: 0,
    transition: { duration: 0.2 },
  },
};

// Fast container for lists
const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.015,
      delayChildren: 0,
    },
  },
};

// Individual item animations
const itemVariants = {
  hidden: { opacity: 0, y: 20 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.15,
      ease: easings.snappy,
    },
  },
};

// For blocks that appear only after data loads.
//
// A child using `variants` inherits its animation from the parent container.
// That works when it is present for the parent's hidden -> visible run, but a
// block rendered later — an alert that appears once a query comes back — mounts
// after that run has finished, so nothing drives it out of `hidden`. It stays
// at opacity 0 while still taking up space: an empty band on the page.
//
// These are self-contained initial/animate props, so a block animates itself in
// whenever it happens to mount.
const itemOnMountProps = {
  initial: { opacity: 0, y: 20 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.15, ease: easings.snappy },
};

// Slide animations
const slideVariants = {
  left: {
    hidden: { opacity: 0, x: -20 },
    visible: { opacity: 1, x: 0, transition: { duration: 0.15, ease: easings.snappy } },
  },
  right: {
    hidden: { opacity: 0, x: 20 },
    visible: { opacity: 1, x: 0, transition: { duration: 0.15, ease: easings.snappy } },
  },
  up: {
    hidden: { opacity: 0, y: 20 },
    visible: { opacity: 1, y: 0, transition: { duration: 0.15, ease: easings.snappy } },
  },
  down: {
    hidden: { opacity: 0, y: -20 },
    visible: { opacity: 1, y: 0, transition: { duration: 0.15, ease: easings.snappy } },
  },
};

// Scale animations for cards/buttons
const scaleVariants = {
  hidden: { opacity: 0, scale: 0.95 },
  visible: {
    opacity: 1,
    scale: 1,
    transition: { duration: 0.15, ease: easings.snappy },
  },
  hover: {
    scale: 1.02,
    transition: { duration: 0.12 },
  },
  tap: { scale: 0.98 },
};

// Stat card animations with counting effect support
const statCardVariants = {
  hidden: { opacity: 0, y: 30, scale: 0.95 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: {
      duration: 0.15,
      ease: easings.elastic,
    },
  },
  hover: {
    y: -4,
    boxShadow: '0 20px 40px rgba(0,0,0,0.12)',
    transition: { duration: 0.25 },
  },
};

// Header/Banner animations
const headerVariants = {
  hidden: { opacity: 0, y: -20 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.2,
      ease: easings.smooth,
    },
  },
};

// Table row animations
const tableRowVariants = {
  hidden: { opacity: 0, x: -8 },
  visible: (i) => ({
    opacity: 1,
    x: 0,
    transition: {
      delay: i * 0.015,
      duration: 0.12,
    },
  }),
  hover: {
    backgroundColor: 'rgba(99, 102, 241, 0.04)',
    transition: { duration: 0.1 },
  },
};

// Modal/Dialog animations
const modalVariants = {
  hidden: { opacity: 0, scale: 0.97, y: 8 },
  visible: {
    opacity: 1,
    scale: 1,
    y: 0,
    transition: {
      duration: 0.15,
      ease: easings.snappy,
    },
  },
  exit: {
    opacity: 0,
    scale: 0.97,
    transition: { duration: 0.1 },
  },
};

// Floating action button
const fabVariants = {
  hidden: { opacity: 0, scale: 0, rotate: 0 },
  visible: {
    opacity: 1,
    scale: 1,
    rotate: 0,
    transition: {
      delay: 0,
      duration: 0.2,
      ease: easings.bounce,
    },
  },
  hover: {
    scale: 1.1,
    rotate: 0,
    transition: { duration: 0.2 },
  },
  tap: { scale: 0.9 },
};

// Notification/Toast animations
const toastVariants = {
  hidden: { opacity: 0, y: -30, scale: 0.95 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: {
      duration: 0.15,
      ease: easings.snappy,
    },
  },
  exit: {
    opacity: 0,
    x: 80,
    transition: { duration: 0.12 },
  },
};

// Shimmer/Skeleton loading
const shimmerVariants = {
  animate: {
    backgroundPosition: ['200% 0', '-200% 0'],
    transition: {
      duration: 1.2,
      repeat: Infinity,
      ease: 'linear',
    },
  },
};

// Pulse animation for status indicators
const pulseVariants = {
  animate: {
    scale: [1, 1.05, 1],
    opacity: [1, 0.8, 1],
    transition: {
      duration: 2,
      repeat: Infinity,
      ease: 'easeInOut',
    },
  },
};

// Export animation variants
const animations = {
  easings,
  page: pageVariants,
  container: containerVariants,
  item: itemVariants,
  slide: slideVariants,
  scale: scaleVariants,
  statCard: statCardVariants,
  header: headerVariants,
  itemOnMount: itemOnMountProps,
  tableRow: tableRowVariants,
  modal: modalVariants,
  fab: fabVariants,
  toast: toastVariants,
  shimmer: shimmerVariants,
  pulse: pulseVariants,
};

// Export for use in components
export { gradients, colors, shadows, typeScale, darkTheme, getTheme, animations };
export default theme;
