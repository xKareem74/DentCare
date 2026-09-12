/**
 * Geometry checks for the money trend.
 *
 * A chart fails silently: nothing throws when a label lands outside the
 * viewBox or a point is plotted off the top of the plot area, it just looks
 * wrong. These assert the things that would otherwise only be caught by
 * someone noticing.
 */

import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import TrendChart from '../TrendChart';

// The drawing space the component lays out in.
const W = 800;
const H = 260;
const PAD = { top: 18, right: 16, bottom: 34, left: 56 };

const ROWS = [
  { month: '2026-01', collected: 4200, expenses: 1800, labCosts: 400, net: 2000 },
  { month: '2026-02', collected: 5100, expenses: 1750, labCosts: 620, net: 2730 },
  { month: '2026-03', collected: 3800, expenses: 2400, labCosts: 310, net: 1090 },
  { month: '2026-04', collected: 6250, expenses: 1900, labCosts: 700, net: 3650 },
];

const svg = (container) => container.querySelector('svg');
const circles = (container) => Array.from(container.querySelectorAll('circle'));
const texts = (container) => Array.from(container.querySelectorAll('text'));

describe('the plot', () => {
  it('keeps every plotted point inside the drawing area', () => {
    const { container } = render(<TrendChart rows={ROWS} />);
    const marks = circles(container);
    expect(marks.length).toBe(ROWS.length * 2); // two series

    marks.forEach((mark) => {
      const cx = Number(mark.getAttribute('cx'));
      const cy = Number(mark.getAttribute('cy'));
      expect(cx).toBeGreaterThanOrEqual(PAD.left);
      expect(cx).toBeLessThanOrEqual(W - PAD.right);
      expect(cy).toBeGreaterThanOrEqual(PAD.top);
      expect(cy).toBeLessThanOrEqual(H - PAD.bottom);
    });
  });

  it('keeps every label inside the viewBox', () => {
    const { container } = render(<TrendChart rows={ROWS} />);
    texts(container).forEach((label) => {
      const x = Number(label.getAttribute('x'));
      const y = Number(label.getAttribute('y'));
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(W);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(H);
    });
  });

  it('gives every drawn shape an explicit fill', () => {
    const { container } = render(<TrendChart rows={ROWS} />);
    container.querySelectorAll('polyline, line').forEach((shape) => {
      expect(shape.getAttribute('fill')).toBe('none');
    });
    circles(container).forEach((mark) => {
      expect(mark.getAttribute('fill')).toBeTruthy();
    });
  });

  it('scales to a round top value rather than the raw peak', () => {
    const { container } = render(<TrendChart rows={ROWS} />);
    // Peak is 6,250, so the axis tops out above it on a round step.
    const axisLabels = texts(container)
      .map((t) => t.textContent)
      .filter((t) => /^[\d.]+k?$/.test(t));
    expect(axisLabels).toContain('0');
    expect(axisLabels.some((t) => t.endsWith('k'))).toBe(true);
  });

  it('plots a single month without collapsing the scale', () => {
    const { container } = render(<TrendChart rows={[ROWS[0]]} />);
    const marks = circles(container);
    expect(marks.length).toBe(2);
    // Centred rather than pinned to the left edge, where it would sit on the
    // value axis.
    marks.forEach((mark) => {
      expect(Number(mark.getAttribute('cx'))).toBeGreaterThan(PAD.left);
    });
  });
});

describe('reading it', () => {
  it('names both series, so colour is never the only cue', () => {
    render(<TrendChart rows={ROWS} />);
    expect(screen.getByText('Money in')).toBeInTheDocument();
    expect(screen.getByText('Money out')).toBeInTheDocument();
  });

  it('describes itself for a screen reader', () => {
    render(<TrendChart rows={ROWS} />);
    expect(screen.getByRole('img')).toHaveAttribute(
      'aria-label',
      expect.stringContaining('Jan 26')
    );
  });

  it('labels the latest figures directly rather than every point', () => {
    const { container } = render(<TrendChart rows={ROWS} />);
    // Four months x two series = eight points, but only the last of each is
    // labelled — plus the axis ticks, which are not point labels.
    const bold = texts(container).filter((t) => t.getAttribute('font-weight') === '700');
    expect(bold.length).toBe(2);
  });

  it('reads out the month under the pointer', () => {
    const { container } = render(<TrendChart rows={ROWS} />);
    const plot = svg(container);
    // jsdom lays nothing out, so the element reports a zero-width box and the
    // component correctly refuses to guess a position from it. Give it a real
    // one so the nearest-point maths is what is under test.
    plot.getBoundingClientRect = () => ({ left: 0, width: W, top: 0, height: H });

    // Each month already appears once as an axis label, so the readout is the
    // second occurrence.
    expect(screen.getAllByText('Apr 26')).toHaveLength(1);

    // Far right of the plot: the last month.
    fireEvent.mouseMove(plot, { clientX: W - 1, clientY: 100 });
    expect(screen.getAllByText('Apr 26')).toHaveLength(2);
    expect(screen.getByText('Left over')).toBeInTheDocument();

    // Far left: the first.
    fireEvent.mouseMove(plot, { clientX: 1, clientY: 100 });
    expect(screen.getAllByText('Jan 26')).toHaveLength(2);
    expect(screen.getAllByText('Apr 26')).toHaveLength(1);
  });

  it('shows both series and the difference in the readout', () => {
    const { container } = render(<TrendChart rows={ROWS} />);
    const plot = svg(container);
    plot.getBoundingClientRect = () => ({ left: 0, width: W, top: 0, height: H });
    fireEvent.mouseMove(plot, { clientX: W - 1, clientY: 100 });

    // April: 6,250 in; 1,900 + 700 out; 3,650 left.
    expect(screen.getByText('£6250.00')).toBeInTheDocument();
    expect(screen.getByText('£2600.00')).toBeInTheDocument();
    expect(screen.getByText('£3650.00')).toBeInTheDocument();
  });

  it('lets go of the readout when the pointer leaves', () => {
    const { container } = render(<TrendChart rows={ROWS} />);
    const plot = svg(container);
    plot.getBoundingClientRect = () => ({ left: 0, width: W, top: 0, height: H });
    fireEvent.mouseMove(plot, { clientX: W - 1, clientY: 100 });
    expect(screen.getByText('Left over')).toBeInTheDocument();

    fireEvent.mouseLeave(plot);
    expect(screen.queryByText('Left over')).not.toBeInTheDocument();
  });

  it('says so plainly when there is nothing to plot', () => {
    const { container } = render(<TrendChart rows={[]} />);
    expect(screen.getByText(/no money has moved/i)).toBeInTheDocument();
    expect(svg(container)).toBeNull();
  });
});
