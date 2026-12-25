import React from 'react';
import {
  Box,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import { clickable } from '../../utils/clickable';

/**
 * The few figures that answer the question, in one row.
 *
 * Plain text, with colour only where something is wrong. When every figure has
 * its own box, colour and icon, none of them stands out.
 */
export function Figures({ items }) {
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(125px, 1fr))',
        gap: 2.5,
      }}
    >
      {items.filter(Boolean).map(({ label, value, note, bad }) => (
        <Box key={label}>
          <Typography sx={{ fontSize: 14, color: 'text.secondary' }}>{label}</Typography>
          <Typography
            sx={{
              fontSize: 24,
              fontWeight: 700,
              fontVariantNumeric: 'tabular-nums',
              color: bad ? 'error.main' : 'text.primary',
            }}
          >
            {value}
          </Typography>
          {note && <Typography sx={{ fontSize: 13, color: 'text.secondary' }}>{note}</Typography>}
        </Box>
      ))}
    </Box>
  );
}

/**
 * columns: { label, value(row), number, bad(row) }. The first names the row;
 * `total` is a row of its own at the bottom.
 */
export function ReportTable({ columns, rows, rowKey, total, onRow }) {
  const cells = (row, strong) =>
    columns.map((column, i) => (
      <TableCell
        key={column.label}
        align={column.number ? 'right' : 'left'}
        sx={{
          px: 1,
          py: 1.25,
          whiteSpace: column.number ? 'nowrap' : 'normal',
          fontVariantNumeric: 'tabular-nums',
          fontWeight: strong ? 700 : i === 0 ? 600 : 400,
          color: column.bad?.(row) ? 'error.main' : 'text.primary',
          ...(strong && { borderBottom: 0 }),
        }}
      >
        <bdi>{column.value(row)}</bdi>
      </TableCell>
    ));
  return (
    <TableContainer>
      <Table size="small">
        <TableHead>
          <TableRow>
            {columns.map((column) => (
              <TableCell
                key={column.label}
                align={column.number ? 'right' : 'left'}
                sx={{ px: 1, bgcolor: 'transparent', whiteSpace: 'nowrap' }}
              >
                {column.label}
              </TableCell>
            ))}
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((row) => (
            <TableRow
              key={rowKey(row)}
              {...(onRow && { hover: true, ...clickable(() => onRow(row)) })}
              sx={onRow ? { cursor: 'pointer' } : undefined}
            >
              {cells(row)}
            </TableRow>
          ))}
          {total && <TableRow>{cells(total, true)}</TableRow>}
        </TableBody>
      </Table>
    </TableContainer>
  );
}

/** Amounts side by side, longest first. rows: { label, value, text } */
export function Bars({ rows, empty }) {
  const most = Math.max(1, ...rows.map((row) => row.value));
  if (rows.length === 0) return <Typography color="text.secondary">{empty}</Typography>;
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: 'minmax(90px, auto) 1fr auto',
        alignItems: 'center',
        columnGap: 1.5,
        rowGap: 1.25,
      }}
    >
      {rows.map((row) => (
        <React.Fragment key={row.label}>
          <Typography sx={{ fontSize: 14, maxWidth: 180, overflowWrap: 'anywhere' }}>
            <bdi>{row.label}</bdi>
          </Typography>
          <Box sx={{ height: 10, borderRadius: 1, bgcolor: 'action.hover' }}>
            <Box
              sx={{
                height: '100%',
                width: `${(row.value / most) * 100}%`,
                borderRadius: 1,
                bgcolor: 'primary.main',
              }}
            />
          </Box>
          <Typography sx={{ fontSize: 14, fontWeight: 600, textAlign: 'right' }}>
            {row.text ?? row.value}
          </Typography>
        </React.Fragment>
      ))}
    </Box>
  );
}
