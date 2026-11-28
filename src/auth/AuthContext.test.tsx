// @vitest-environment jsdom

import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  authListener: undefined as ((event: string, session: unknown) => void) | undefined,
  getSession: vi.fn(),
  signInWithPassword: vi.fn(),
  from: vi.fn(),
}));

vi.mock('./supabase', () => {
  const client = {
    auth: {
      onAuthStateChange: (listener: (event: string, session: unknown) => void) => {
        mocks.authListener = listener;
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      },
      getSession: mocks.getSession,
      signInWithPassword: mocks.signInWithPassword,
    },
    from: mocks.from,
  };
  return {
    supabaseClient: client,
    requireSupabaseClient: () => client,
  };
});

import { AuthProvider, useAuth } from './AuthContext';

const AuthProbe: React.FC = () => {
  const { user, profile, signIn } = useAuth();
  return (
    <div>
      <p>{user?.email ?? 'signed-out'}</p>
      <p>{profile?.full_name ?? 'profile-loading'}</p>
      <button type="button" onClick={() => void signIn('owner@example.com', 'correct horse battery')}>
        Sign in
      </button>
    </div>
  );
};

describe('Supabase authentication state', () => {
  beforeEach(() => {
    mocks.authListener = undefined;
    mocks.getSession.mockResolvedValue({ data: { session: null }, error: null });
    mocks.signInWithPassword.mockImplementation(async () => {
      mocks.authListener?.('SIGNED_IN', {
        user: { id: 'owner-id', email: 'owner@example.com', email_confirmed_at: '2026-01-01' },
        access_token: 'test-access-token',
        refresh_token: 'test-refresh-token',
        expires_in: 3600,
        token_type: 'bearer',
      });
      return { data: { user: null, session: null }, error: null };
    });
    mocks.from.mockReturnValue({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: {
              id: 'owner-id',
              full_name: 'Owner Name',
              age: null,
              affiliation: null,
              gender: null,
              gender_self_described: null,
              migration_completed: false,
            },
            error: null,
          }),
        }),
      }),
    });
  });

  afterEach(() => cleanup());

  it('moves from signed-out state to the authenticated user profile', async () => {
    render(
      <AuthProvider>
        <AuthProbe />
      </AuthProvider>
    );

    await waitFor(() => expect(mocks.authListener).toBeDefined());
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => expect(screen.getByText('owner@example.com')).toBeTruthy());
    await waitFor(() => expect(screen.getByText('Owner Name')).toBeTruthy());
  });
});
