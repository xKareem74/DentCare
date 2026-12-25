import React, { useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Box, Button, Stack, Typography } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import UndoIcon from '@mui/icons-material/Undo';

/**
 * Draw-with-the-mouse-or-finger signature capture.
 *
 * Pointer events rather than separate mouse and touch handlers, so a tablet at
 * the front desk and a mouse in the surgery behave identically.
 *
 * The canvas backing store is sized to the device pixel ratio and the context
 * scaled to match; without that a signature drawn on a high-DPI screen is
 * saved blurry, which rather defeats the point of keeping it.
 *
 * The ink is always dark on a white ground regardless of theme, because the
 * PNG this produces gets printed onto paper and stored as a record.
 */

const INK = '#1F2229';
const PAPER = '#ffffff';

const SignaturePad = React.forwardRef(function SignaturePad(
  { height = 160, onChange, disabled = false },
  ref
) {
  const theme = useTheme();
  const canvasRef = useRef(null);
  const drawing = useRef(false);
  // Every completed stroke, so Undo can repaint without the last one.
  const strokes = useRef([]);
  const current = useRef(null);
  const [hasInk, setHasInk] = useState(false);

  const repaint = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const ratio = window.devicePixelRatio || 1;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.scale(ratio, ratio);
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, canvas.width / ratio, canvas.height / ratio);

    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (const stroke of strokes.current) {
      if (stroke.length < 2) continue;
      ctx.beginPath();
      ctx.moveTo(stroke[0].x, stroke[0].y);
      for (let i = 1; i < stroke.length; i += 1) {
        ctx.lineTo(stroke[i].x, stroke[i].y);
      }
      ctx.stroke();
    }
  }, []);

  // Size the backing store to the element's real pixels, and redraw whatever
  // has been signed so far — a dialog that resizes must not wipe the ink.
  const resize = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width) return;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = rect.width * ratio;
    canvas.height = rect.height * ratio;
    repaint();
  }, [repaint]);

  useEffect(() => {
    resize();
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, [resize]);

  const pointFrom = (event) => {
    const rect = canvasRef.current.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const emit = useCallback(() => {
    const canvas = canvasRef.current;
    const any = strokes.current.some((s) => s.length > 1);
    setHasInk(any);
    onChange?.(any && canvas ? canvas.toDataURL('image/png') : null);
  }, [onChange]);

  const start = (event) => {
    if (disabled) return;
    drawing.current = true;
    current.current = [pointFrom(event)];
    strokes.current.push(current.current);
    // Keeps the stroke coming even if the pointer leaves the canvas mid-signature.
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const move = (event) => {
    if (!drawing.current || disabled) return;
    current.current.push(pointFrom(event));
    repaint();
  };

  const end = () => {
    if (!drawing.current) return;
    drawing.current = false;
    current.current = null;
    emit();
  };

  const clear = useCallback(() => {
    strokes.current = [];
    repaint();
    emit();
  }, [repaint, emit]);

  const undo = () => {
    strokes.current.pop();
    repaint();
    emit();
  };

  useImperativeHandle(ref, () => ({ clear, isEmpty: () => !hasInk }), [clear, hasInk]);

  return (
    <Box>
      <Box
        sx={{
          border: '2px dashed',
          borderColor: hasInk ? 'success.main' : 'divider',
          borderRadius: 2,
          overflow: 'hidden',
          bgcolor: PAPER,
          position: 'relative',
          opacity: disabled ? 0.6 : 1,
        }}
      >
        <canvas
          ref={canvasRef}
          onPointerDown={start}
          onPointerMove={move}
          onPointerUp={end}
          onPointerCancel={end}
          style={{
            display: 'block',
            width: '100%',
            height,
            touchAction: 'none',
            cursor: disabled ? 'not-allowed' : 'crosshair',
          }}
        />
        {!hasInk && (
          <Typography
            variant="body2"
            sx={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              pointerEvents: 'none',
              color: theme.palette.grey[500],
            }}
          >
            Sign here
          </Typography>
        )}
      </Box>
      <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
        <Button size="small" startIcon={<UndoIcon />} onClick={undo} disabled={disabled || !hasInk}>
          Undo stroke
        </Button>
        <Button size="small" onClick={clear} disabled={disabled || !hasInk}>
          Clear
        </Button>
      </Stack>
    </Box>
  );
});

export default SignaturePad;
