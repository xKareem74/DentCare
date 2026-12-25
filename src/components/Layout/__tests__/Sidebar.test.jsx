/**
 * Instructions moved into Settings, which only an administrator can open. The
 * front desk hands those sheets out, so they must keep a way in.
 */

import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Sidebar from '../Sidebar';

let mockRole = 'admin';
jest.mock('../../../contexts/AuthContext', () => ({
  ...jest.requireActual('../../../contexts/AuthContext'),
  useAuth: () => ({ user: { name: 'Test', role: mockRole }, logout: jest.fn() }),
}));
jest.mock('../../../contexts/ThemeContext', () => ({
  useThemeMode: () => ({ toggleTheme: jest.fn() }),
}));
jest.mock('../../../services/database', () => ({
  getWaitingRoomAsync: jest.fn().mockResolvedValue([]),
  reportReadFailure: jest.fn(),
}));

const open = (role) => {
  mockRole = role;
  render(
    <MemoryRouter>
      <Sidebar />
    </MemoryRouter>
  );
};

it('gives an administrator Settings, with Instructions inside it', () => {
  open('admin');
  expect(screen.getByText('Settings')).toBeInTheDocument();
  expect(screen.queryByText('Instructions')).not.toBeInTheDocument();
});

it.each(['receptionist', 'provider'])('keeps Instructions in the menu for a %s', (role) => {
  open(role);
  expect(screen.queryByText('Settings')).not.toBeInTheDocument();
  expect(screen.getByText('Instructions')).toBeInTheDocument();
});
