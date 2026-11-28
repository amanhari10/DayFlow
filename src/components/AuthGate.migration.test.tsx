// @vitest-environment jsdom

import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  auth: {} as Record<string, unknown>,
  collectLegacyRecords: vi.fn(),
  getMissingLegacyRecords: vi.fn(),
  importLegacyRecords: vi.fn(),
  updateProfile: vi.fn(),
}));

vi.mock('../auth/AuthContext', () => ({
  useAuth: () => mocks.auth,
}));

vi.mock('../auth/legacyMigration', () => ({
  collectLegacyRecords: mocks.collectLegacyRecords,
  getMissingLegacyRecords: mocks.getMissingLegacyRecords,
  importLegacyRecords: mocks.importLegacyRecords,
}));

import { AuthGate } from './AuthGate';

const localRecord = {
  store_name: 'tasks' as const,
  record_id: 'task-1',
  data: { id: 'task-1', title: 'Local task' },
};

describe('AuthGate migration status', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth = {
      configured: true,
      loading: false,
      user: { id: 'user-1', email_confirmed_at: '2026-01-01' },
      profile: { id: 'user-1', migration_completed: true },
      profileError: null,
      passwordRecovery: false,
      signOut: vi.fn(),
      updateProfile: mocks.updateProfile,
    };
    mocks.collectLegacyRecords.mockResolvedValue([localRecord]);
    mocks.getMissingLegacyRecords.mockResolvedValue([localRecord]);
    mocks.importLegacyRecords.mockResolvedValue(undefined);
    mocks.updateProfile.mockResolvedValue(undefined);
  });

  afterEach(() => cleanup());

  it('checks local records even when the profile already says migration completed', async () => {
    render(
      <AuthGate>
        <p>DayFlow home</p>
      </AuthGate>
    );

    expect(await screen.findByRole('heading', { name: 'Move your existing DayFlow data?' })).toBeTruthy();
    expect(mocks.collectLegacyRecords).toHaveBeenCalledOnce();
    expect(mocks.updateProfile).not.toHaveBeenCalled();
  });

  it('marks completion only after a verified import resolves successfully', async () => {
    render(
      <AuthGate>
        <p>DayFlow home</p>
      </AuthGate>
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Import 1 missing local records' }));
    await screen.findByText('DayFlow home');

    expect(mocks.importLegacyRecords).toHaveBeenCalledWith([localRecord]);
    expect(mocks.updateProfile).toHaveBeenCalledWith({ migration_completed: true });
  });

  it('does not set completion when the import fails', async () => {
    mocks.importLegacyRecords.mockRejectedValue(new Error('RPC failed'));
    render(
      <AuthGate>
        <p>DayFlow home</p>
      </AuthGate>
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Import 1 missing local records' }));
    expect((await screen.findByRole('alert')).textContent).toContain('RPC failed');
    expect(mocks.updateProfile).not.toHaveBeenCalled();
  });

  it('does not mark an empty current origin as a completed migration', async () => {
    mocks.collectLegacyRecords.mockResolvedValue([]);
    mocks.getMissingLegacyRecords.mockResolvedValue([]);
    render(
      <AuthGate>
        <p>DayFlow home</p>
      </AuthGate>
    );

    expect(await screen.findByRole('heading', { name: 'No local data found here' })).toBeTruthy();
    expect(document.body.textContent).toContain('localhost:3000');
    expect(document.body.textContent).toContain('192.168.1.8:3000');
    expect(mocks.updateProfile).not.toHaveBeenCalled();
  });
});
