import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DndContext } from '@dnd-kit/core';
import { SortableContext } from '@dnd-kit/sortable';
import PlanStep, { teethText } from '../PlanStep';

const actions = () => ({
  onStart: jest.fn(),
  onComplete: jest.fn(),
  onEdit: jest.fn(),
  onCancel: jest.fn(),
  onDelete: jest.fn(),
});

const show = (step, handlers) =>
  render(
    <DndContext>
      <SortableContext items={[1]}>
        <PlanStep
          step={{ id: 1, procedure_name: 'Crown', ...step }}
          number={1}
          status={{ label: 'Started' }}
          {...handlers}
        />
      </SortableContext>
    </DndContext>
  );

test('one button does the next thing', async () => {
  const handlers = actions();
  show({ status: 'in_progress' }, handlers);
  await userEvent.click(screen.getByRole('button', { name: 'Finish' }));
  expect(handlers.onComplete).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
});

test('a treatment not started can still be marked finished in one go', async () => {
  const handlers = actions();
  show({ status: 'pending' }, handlers);
  await userEvent.click(screen.getByRole('button', { name: 'More for Crown' }));
  await userEvent.click(screen.getByRole('menuitem', { name: 'Mark as finished' }));
  expect(handlers.onComplete).toHaveBeenCalledTimes(1);
});

test('finished work cannot be cancelled', async () => {
  show({ status: 'completed' }, actions());
  await userEvent.click(screen.getByRole('button', { name: 'More for Crown' }));
  expect(screen.queryByRole('menuitem', { name: /cancel/i })).not.toBeInTheDocument();
});

test.each([
  [{ teeth: '26' }, 'Tooth 26'],
  [{ teeth: '14, 15', teeth_status: '{"14":"completed"}' }, 'Teeth 14, 15 (1 of 2 done)'],
  [{ teeth: '14,15', teeth_status: 'not json' }, 'Teeth 14, 15'],
  [{}, ''],
])('teeth in words: %p', (step, text) => expect(teethText(step)).toBe(text));
