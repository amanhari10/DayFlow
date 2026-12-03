
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { requireSupabaseClient, supabaseClient } from './supabase';
import { unsubscribeFromTaskPushNotifications } from '../tasks/pushNotifications';

export type AccountGender = 'woman' | 'man' | 'non_binary' | 'self_describe' | 'prefer_not_to_say';

export interface AccountProfile {
  id: string;
  full_name: string;
  age: number | null;
  affiliation: string | null;
  gender: AccountGender | null;
  gender_self_described: string | null;
  migration_completed: boolean;
}

interface AccountProfileInput {
  full_name: string;
  age: number | null;
  affiliation: string | null;
  gender: AccountGender | null;
  gender_self_described: string | null;
  migration_completed?: boolean;
}

interface AuthContextValue {
  configured: boolean;
  loading: boolean;
  session: Session | null;
  user: User | null;
  profile: AccountProfile | null;
  profileError: string | null;
  authError: string | null;
  passwordRecovery: boolean;
  signUp: (input: AccountProfileInput & { email: string; password: string }) => Promise<boolean>;
  signIn: (email: string, password: string) => Promise<void>;
  resendVerification: (email: string) => Promise<void>;
  signOut: () => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  updatePassword: (password: string) => Promise<void>;
  updateProfile: (input: Partial<AccountProfileInput>) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<React.PropsWithChildren> = ({ children }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<AccountProfile | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [passwordRecovery, setPasswordRecovery] = useState(false);

  useEffect(() => {
    if (!supabaseClient) {
      setLoading(false);
      return;
    }

    let active = true;

    const { data: subscription } = supabaseClient.auth.onAuthStateChange((event, nextSession) => {
      if (!active) return;

      setSession(nextSession);
      setAuthError(null);

      if (event === 'PASSWORD_RECOVERY') setPasswordRecovery(true);

      if (!nextSession) {
        setProfile(null);
        setProfileError(null);
        setPasswordRecovery(false);
      }

      setLoading(false);
    });

    void supabaseClient.auth.getSession().then(({ data, error }) => {
      if (!active) return;

      if (error) setAuthError(`Unable to restore your session: ${error.message}`);
      else setAuthError(null);

      setSession(data.session);
      setLoading(false);
    });

    return () => {
      active = false;
      subscription.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!session?.user || !supabaseClient) return;

    let active = true;

    setProfile(null);
    setProfileError(null);

    void supabaseClient
      .from('dayflow_profiles')
      .select('id, full_name, age, affiliation, gender, gender_self_described, migration_completed')
      .eq('id', session.user.id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!active) return;

        if (error) {
          setProfileError(`Unable to load your account profile: ${error.message}`);
          return;
        }

        if (!data) {
          setProfileError('Your account profile is missing. Apply the DayFlow Supabase migration, then sign in again.');
          return;
        }

        setProfile(data as AccountProfile);
      });

    return () => {
      active = false;
    };
  }, [session?.user.id]);

  const signUp = useCallback(async (input: AccountProfileInput & { email: string; password: string }) => {
    const client = requireSupabaseClient();

    const { data, error } = await client.auth.signUp({
      email: input.email,
      password: input.password,
      options: {
        emailRedirectTo: window.location.origin,
        data: {
          full_name: input.full_name,
          age: input.age,
          affiliation: input.affiliation,
          gender: input.gender,
          gender_self_described: input.gender_self_described,
        },
      },
    });

    if (error) throw error;

    return Boolean(data.session);
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const { error } = await requireSupabaseClient().auth.signInWithPassword({
      email,
      password,
    });

    if (error) throw error;
  }, []);

  const resendVerification = useCallback(async (email: string) => {
    const { error } = await requireSupabaseClient().auth.resend({
      type: 'signup',
      email,
      options: {
        emailRedirectTo: window.location.origin,
      },
    });

    if (error) throw error;
  }, []);

  const signOut = useCallback(async () => {
    let pushCleanupError: unknown;
    try {
      await unsubscribeFromTaskPushNotifications();
    } catch (error) {
      pushCleanupError = error;
      console.error('Unable to fully remove this browser from DayFlow push notifications:', error);
    }

    const { error } = await requireSupabaseClient().auth.signOut();

    if (error) throw error;
    if (pushCleanupError) {
      throw new Error('You are signed out, but this browser’s push subscription could not be fully removed.');
    }
  }, []);

  const sendPasswordReset = useCallback(async (email: string) => {
    const { error } = await requireSupabaseClient().auth.resetPasswordForEmail(email, {
      redirectTo: window.location.origin,
    });

    if (error) throw error;
  }, []);

  const updatePassword = useCallback(async (password: string) => {
    const { error } = await requireSupabaseClient().auth.updateUser({
      password,
    });

    if (error) throw error;

    setPasswordRecovery(false);
  }, []);

  // Updated: restrict profile updates to the currently authenticated user.
  const updateProfile = useCallback(async (input: Partial<AccountProfileInput>) => {
    const client = requireSupabaseClient();

    if (!session?.user.id) {
      throw new Error('You must be signed in to update your profile.');
    }

    const { data, error } = await client
      .from('dayflow_profiles')
      .update(input)
      .eq('id', session.user.id)
      .select('id, full_name, age, affiliation, gender, gender_self_described, migration_completed')
      .single();

    if (error) throw error;

    setProfile(data as AccountProfile);
  }, [session?.user.id]);

  const value = useMemo<AuthContextValue>(
    () => ({
      configured: Boolean(supabaseClient),
      loading,
      session,
      user: session?.user ?? null,
      profile,
      profileError,
      authError,
      passwordRecovery,
      signUp,
      signIn,
      resendVerification,
      signOut,
      sendPasswordReset,
      updatePassword,
      updateProfile,
    }),
    [
      loading,
      session,
      profile,
      profileError,
      authError,
      passwordRecovery,
      signUp,
      signIn,
      resendVerification,
      signOut,
      sendPasswordReset,
      updatePassword,
      updateProfile,
    ]
  );

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error('useAuth must be used within AuthProvider.');
  }

  return context;
}
