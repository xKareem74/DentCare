import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import GumChart from '../GumChart';

let db;
beforeEach(() => {
  jest.useFakeTimers();
  db = window.electronAPI.database;
  db.getGumExams = jest.fn().mockResolvedValue([]);
  db.getDentalChart = jest
    .fn()
    .mockResolvedValue({ 18: { conditions: [{ id: 'missing', status: 'done' }] } });
  db.saveGumExam = jest.fn().mockResolvedValue(7);
});
afterEach(() => jest.useRealTimers());

const settle = (ms = 0) => act(async () => jest.advanceTimersByTimeAsync(ms));
const pocket = (tooth, side, n) => screen.getByLabelText(`Tooth ${tooth}, ${side}, pocket ${n}`);

const start = async () => {
  const view = render(<GumChart patientId={3} />);
  await settle();
  fireEvent.click(screen.getByRole('button', { name: 'New gum chart' }));
  await settle();
  return view;
};

it('moves to the next box by itself, past teeth that are gone', async () => {
  await start();
  expect(pocket(18, 'outside', 1)).toBeDisabled();
  pocket(17, 'outside', 3).focus();
  fireEvent.change(pocket(17, 'outside', 3), { target: { value: '4' } });
  expect(pocket(16, 'outside', 1)).toHaveFocus();
});

it('creates one chart and goes on saving to it', async () => {
  await start();
  fireEvent.change(pocket(16, 'outside', 1), { target: { value: '5' } });
  await settle(800);
  fireEvent.change(pocket(16, 'outside', 2), { target: { value: '6' } });
  await settle(800);
  expect(db.saveGumExam.mock.calls.map(([e]) => e.id)).toEqual([null, 7]);
  expect(db.saveGumExam.mock.calls[1][0].data[16].depth.slice(0, 2)).toEqual([5, 6]);
});

it('keeps what was typed just before the tab was left', async () => {
  const view = await start();
  fireEvent.change(pocket(16, 'outside', 1), { target: { value: '5' } });
  view.unmount();
  await settle();
  expect(db.saveGumExam).toHaveBeenCalledTimes(1);
});

it('says so when it could not save, and tries again with everything', async () => {
  db.saveGumExam.mockRejectedValueOnce(new Error('No connection.'));
  await start();
  fireEvent.change(pocket(16, 'outside', 1), { target: { value: '5' } });
  await settle(800);
  expect(screen.getByRole('alert')).toHaveTextContent('not saved yet');
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await settle();
  expect(db.saveGumExam).toHaveBeenCalledTimes(2);
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

it('marks the figure just typed as bleeding, though the cursor has moved on', async () => {
  await start();
  const bled = (tooth, n) => screen.getByLabelText(`Tooth ${tooth}, outside, bleeding ${n}`);
  pocket(17, 'outside', 3).focus();
  fireEvent.change(pocket(17, 'outside', 3), { target: { value: '4' } });
  fireEvent.keyDown(document.activeElement, { key: 'b' });
  expect(bled(17, 3)).toHaveAttribute('aria-pressed', 'true');
  expect(bled(16, 1)).toHaveAttribute('aria-pressed', 'false');
  // On a box that has a figure in it, it means that one.
  fireEvent.keyDown(pocket(17, 'outside', 3), { key: 'b' });
  expect(bled(17, 3)).toHaveAttribute('aria-pressed', 'false');
});
