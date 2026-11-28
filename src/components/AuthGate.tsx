import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, LoaderCircle, LockKeyhole, Sparkles } from 'lucide-react';
import { useAuth, type AccountGender } from '../auth/AuthContext';
import { collectLegacyRecords, getMissingLegacyRecords, importLegacyRecords, type LegacyRecord } from '../auth/legacyMigration';

type AuthMode = 'login' | 'signup' | 'forgot' | 'verify';

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error !== 'object' || error === null || !('message' in error)) {
    return 'Something went wrong. Please try again.';
  }

  const details = 'details' in error && typeof error.details === 'string' ? error.details : '';
  const hint = 'hint' in error && typeof error.hint === 'string' ? error.hint : '';
  const code = 'code' in error && typeof error.code === 'string' ? `Code: ${error.code}` : '';
  const message = typeof error.message === 'string' ? error.message : 'Something went wrong.';
  return [message, details, hint, code].filter(Boolean).join(' ');
}

export function validateAccountInput(input: {
  fullName: string;
  email: string;
  password: string;
  age: string;
  gender: AccountGender | '';
  genderDescription: string;
}): string | null {
  if (!input.fullName.trim()) return 'Enter your name.';
  if (input.age && (!Number.isInteger(Number(input.age)) || Number(input.age) < 1 || Number(input.age) > 120)) {
    return 'Age must be a whole number between 1 and 120.';
  }
  if (input.password.length < 12) return 'Use a password with at least 12 characters.';
  if (input.gender === 'self_describe' && !input.genderDescription.trim()) {
    return 'Describe your gender or choose “Prefer not to say.”';
  }
  return null;
}

const AuthPage: React.FC = () => {
  const {
    signIn,
    signUp,
    sendPasswordReset,
    resendVerification,
    updatePassword,
    signOut,
    passwordRecovery,
    authError,
  } = useAuth();
  const [mode, setMode] = useState<AuthMode>(passwordRecovery ? 'forgot' : 'login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [age, setAge] = useState('');
  const [affiliation, setAffiliation] = useState('');
  const [gender, setGender] = useState<AccountGender | ''>('');
  const [genderDescription, setGenderDescription] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (passwordRecovery) setMode('forgot');
  }, [passwordRecovery]);
  useEffect(() => {
    if (authError) setError(authError);
  }, [authError]);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (mode === 'signup') {
      const validationError = validateAccountInput({
        fullName,
        email,
        password,
        age,
        gender,
        genderDescription,
      });
      if (validationError) {
        setError(validationError);
        return;
      }
      void run(async () => {
        const hasSession = await signUp({
          email: email.trim(),
          password,
          full_name: fullName.trim(),
          age: age ? Number(age) : null,
          affiliation: affiliation.trim() || null,
          gender: gender || null,
          gender_self_described: gender === 'self_describe' ? genderDescription.trim() : null,
        });
        if (hasSession) {
          setNotice('Your account is ready.');
        } else {
          setMode('verify');
          setNotice('Check your email for a verification link before signing in.');
        }
      });
      return;
    }

    if (mode === 'login') {
      void run(() => signIn(email.trim(), password));
      return;
    }

    if (passwordRecovery) {
      if (password.length < 12) {
        setError('Use a password with at least 12 characters.');
        return;
      }
      void run(async () => {
        await updatePassword(password);
        setPassword('');
        setMode('login');
        setNotice('Password updated. You can continue using DayFlow.');
      });
      return;
    }

    void run(async () => {
      await sendPasswordReset(email.trim());
      setNotice('If an account exists for that email, a password-reset link has been sent.');
    });
  };

  const title =
    mode === 'signup' ? 'Create your account' :
    mode === 'forgot' ? (passwordRecovery ? 'Choose a new password' : 'Reset your password') :
    mode === 'verify' ? 'Verify your email' : 'Welcome back';

  return (
    <main className="min-h-screen bg-app text-primary-theme flex items-center justify-center p-4">
      <section className="w-full max-w-lg rounded-3xl border border-theme bg-card-theme p-6 shadow-xl sm:p-9">
        <div className="mb-7 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-theme text-white">
            <Sparkles className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight">{title}</h1>
          <p className="mt-2 text-sm text-secondary-theme">
            {mode === 'signup'
              ? 'Create a Supabase account with per-account data access controls.'
              : mode === 'verify'
                ? `A verification email may take a few minutes to arrive at ${email}.`
                : 'Sign in to access your DayFlow workspace.'}
          </p>
        </div>

        {error && (
          <p role="alert" className="mb-4 flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-500">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className="mb-4 flex items-start gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-600">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            {notice}
          </p>
        )}

        {mode === 'verify' ? (
          <div className="space-y-3">
            <button
              type="button"
              disabled={busy}
              onClick={() => void run(async () => {
                await resendVerification(email.trim());
                setNotice('If verification is still pending, a new link has been sent.');
              })}
              className="w-full rounded-xl bg-accent-theme px-4 py-3 text-sm font-bold text-white disabled:opacity-60"
            >
              Resend verification email
            </button>
            <button type="button" onClick={() => { setMode('login'); setError(''); setNotice(''); }} className="w-full py-2 text-sm text-accent-theme">
              Back to sign in
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'signup' && (
              <>
                <Field label="Name" required>
                  <input autoComplete="name" required maxLength={120} value={fullName} onChange={(event) => setFullName(event.target.value)} className={inputClass} />
                </Field>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Age (optional)">
                    <input type="number" min="1" max="120" step="1" inputMode="numeric" value={age} onChange={(event) => setAge(event.target.value)} className={inputClass} />
                  </Field>
                  <Field label="Company or college (optional)">
                    <input autoComplete="organization" maxLength={160} value={affiliation} onChange={(event) => setAffiliation(event.target.value)} className={inputClass} />
                  </Field>
                </div>
                <Field label="Gender (optional)">
                  <select value={gender} onChange={(event) => setGender(event.target.value as AccountGender | '')} className={inputClass}>
                    <option value="">Not provided</option>
                    <option value="woman">Woman</option>
                    <option value="man">Man</option>
                    <option value="non_binary">Non-binary</option>
                    <option value="self_describe">Self-describe</option>
                    <option value="prefer_not_to_say">Prefer not to say</option>
                  </select>
                </Field>
                {gender === 'self_describe' && (
                  <Field label="Describe your gender">
                    <input maxLength={80} value={genderDescription} onChange={(event) => setGenderDescription(event.target.value)} className={inputClass} />
                  </Field>
                )}
              </>
            )}

            {mode !== 'forgot' || !passwordRecovery ? (
              <Field label="Email address" required>
                <input type="email" autoComplete="email" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} className={inputClass} />
              </Field>
            ) : null}

            {(mode === 'login' || mode === 'signup' || passwordRecovery) && (
              <Field label={passwordRecovery ? 'New password' : 'Password'} required>
                <input
                  type="password"
                  autoComplete={mode === 'signup' ? 'new-password' : passwordRecovery ? 'new-password' : 'current-password'}
                  required
                  minLength={mode === 'signup' || passwordRecovery ? 12 : undefined}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  className={inputClass}
                />
                <span className="mt-1 block text-xs text-secondary-theme">Use at least 12 characters.</span>
              </Field>
            )}

            <button type="submit" disabled={busy} className="flex w-full items-center justify-center gap-2 rounded-xl bg-accent-theme px-4 py-3 text-sm font-bold text-white disabled:opacity-60">
              {busy && <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {mode === 'signup' ? 'Create account' : passwordRecovery ? 'Update password' : mode === 'forgot' ? 'Send reset link' : 'Sign in'}
            </button>
          </form>
        )}

        <div className="mt-5 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-sm">
          {mode === 'login' && (
            <>
              <button type="button" onClick={() => { setMode('signup'); setError(''); setNotice(''); }} className="text-accent-theme">Create account</button>
              <button type="button" onClick={() => { setMode('forgot'); setError(''); setNotice(''); }} className="text-secondary-theme hover:text-primary-theme">Forgot password?</button>
            </>
          )}
          {mode === 'signup' && (
            <button type="button" onClick={() => { setMode('login'); setError(''); setNotice(''); }} className="text-accent-theme">Already have an account? Sign in</button>
          )}
          {mode === 'forgot' && !passwordRecovery && (
            <button type="button" onClick={() => { setMode('login'); setError(''); setNotice(''); }} className="text-accent-theme">Back to sign in</button>
          )}
          {passwordRecovery && (
            <button type="button" onClick={() => void run(signOut)} className="text-secondary-theme hover:text-primary-theme">Cancel password reset</button>
          )}
        </div>

        <p className="mt-7 flex items-start gap-2 border-t border-theme pt-4 text-xs leading-relaxed text-secondary-theme">
          <LockKeyhole className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          DayFlow uses Supabase authentication and per-account database policies. Supabase stores account and app data and is not end-to-end encrypted.
        </p>
      </section>
    </main>
  );
};

const inputClass = 'w-full rounded-xl border border-theme bg-input-theme px-3.5 py-3 text-sm text-primary-theme outline-none focus:border-accent-theme focus:ring-2 focus:ring-accent-theme/20';

const Field: React.FC<React.PropsWithChildren<{ label: string; required?: boolean }>> = ({ label, required, children }) => (
  <label className="block text-xs font-semibold text-secondary-theme">
    {label}{required && <span aria-hidden="true"> *</span>}
    {children}
  </label>
);

const MigrationPrompt: React.FC<{
  records: LegacyRecord[];
  missingCount: number;
  onComplete: () => void;
}> = ({ records, missingCount, onComplete }) => {
  const { updateProfile } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const importLocalData = async () => {
    setBusy(true);
    setError('');
    try {
      await importLegacyRecords(records);
      await updateProfile({ migration_completed: true });
      onComplete();
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="min-h-screen bg-app text-primary-theme flex items-center justify-center p-4">
      <section className="w-full max-w-xl rounded-3xl border border-theme bg-card-theme p-6 shadow-xl sm:p-9">
        <h1 className="text-2xl font-extrabold">Move your existing DayFlow data?</h1>
        <p className="mt-3 text-sm leading-relaxed text-secondary-theme">
          This browser origin has {records.length} local records, and {missingCount} are not yet in your Supabase account.
          Importing copies your records without overwriting existing remote records or erasing the local copy.
        </p>
        <p className="mt-3 text-xs leading-relaxed text-secondary-theme">
          Local browser storage is specific to this origin: <code>{window.location.origin}</code>. For example,
          localhost and a LAN address have separate data.
        </p>
        <p className="mt-3 rounded-xl bg-secondary-theme p-3 text-xs leading-relaxed text-secondary-theme">
          Import only data you intend to store remotely. Supabase can access stored records; transport uses HTTPS and storage encryption is provider-managed, not end-to-end.
        </p>
        {error && <p role="alert" className="mt-4 rounded-xl bg-red-500/10 p-3 text-sm text-red-500">{error}</p>}
        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          <button type="button" disabled={busy} onClick={() => void importLocalData()} className="rounded-xl bg-accent-theme px-4 py-3 text-sm font-bold text-white disabled:opacity-60">
            Import {missingCount} missing local records
          </button>
          <button type="button" disabled={busy} onClick={onComplete} className="rounded-xl border border-theme px-4 py-3 text-sm font-semibold text-primary-theme disabled:opacity-60">
            Continue without importing
          </button>
        </div>
      </section>
    </main>
  );
};

export const AuthGate: React.FC<React.PropsWithChildren> = ({ children }) => {
  const { configured, loading, user, profile, profileError, passwordRecovery, signOut, updateProfile } = useAuth();
  const [migration, setMigration] = useState<'checking' | 'prompt' | 'empty' | 'done' | 'error'>('checking');
  const [legacyRecords, setLegacyRecords] = useState<LegacyRecord[]>([]);
  const [missingRecordCount, setMissingRecordCount] = useState(0);
  const [migrationError, setMigrationError] = useState('');
  const [migrationCanSkip, setMigrationCanSkip] = useState(false);

  useEffect(() => {
    if (!user || !profile) return;
    let active = true;
    setMigration('checking');
    setMigrationError('');
    setMigrationCanSkip(false);
    const prepareMigration = async () => {
      try {
        const localRecords = await collectLegacyRecords();
        if (!active) return;
        if (localRecords.length === 0) {
          setMigration('empty');
          return;
        }

        const missingRecords = await getMissingLegacyRecords(localRecords);
        if (!active) return;
        if (missingRecords.length === 0) {
          if (!profile.migration_completed) {
            await updateProfile({ migration_completed: true });
          }
          if (active) setMigration('done');
          return;
        }

        setLegacyRecords(localRecords);
        setMissingRecordCount(missingRecords.length);
        setMigration('prompt');
      } catch (reason) {
        if (!active) return;
        setMigrationError(errorMessage(reason));
        setMigrationCanSkip(true);
        setMigration('error');
      }
    };
    void prepareMigration();
    return () => {
      active = false;
    };
  }, [user?.id, profile?.migration_completed, updateProfile]);

  const completeMigration = () => setMigration('done');
  const continueWithoutLegacyData = () => {
    setMigrationError('');
    setMigration('done');
  };

  if (!configured) {
    return (
      <main className="min-h-screen bg-app text-primary-theme flex items-center justify-center p-4">
        <section className="max-w-xl rounded-3xl border border-theme bg-card-theme p-7">
          <h1 className="text-xl font-bold">Supabase configuration required</h1>
          <p className="mt-3 text-sm leading-relaxed text-secondary-theme">
            Authentication is intentionally unavailable until a Supabase project is configured. Add the project URL and publishable/anon key to your local <code>.env</code> file, apply the migration, and configure email redirects as described in README.md. No DayFlow data is loaded before sign-in.
          </p>
        </section>
      </main>
    );
  }

  if (loading) {
    return <LoadingScreen message="Checking your secure session..." />;
  }

  if (passwordRecovery) return <AuthPage />;

  if (!user || !user.email_confirmed_at) return <AuthPage />;

  if (profileError) {
    return (
      <main className="min-h-screen bg-app text-primary-theme flex items-center justify-center p-4">
        <section className="max-w-xl rounded-3xl border border-red-500/30 bg-card-theme p-7">
          <h1 className="text-xl font-bold">Unable to load your account</h1>
          <p role="alert" className="mt-3 text-sm text-red-500">{profileError}</p>
          {migrationError && <p role="alert" className="mt-3 text-sm text-red-500">{migrationError}</p>}
          <button
            type="button"
            onClick={() => void signOut().catch((error: unknown) => setMigrationError(errorMessage(error)))}
            className="mt-5 rounded-xl border border-theme px-4 py-2 text-sm"
          >
            Sign out
          </button>
        </section>
      </main>
    );
  }

  if (!profile) return <LoadingScreen message="Loading your account..." />;
  if (migration === 'checking') return <LoadingScreen message="Checking for existing local data..." />;
  if (migration === 'prompt') {
    return (
      <MigrationPrompt
        records={legacyRecords}
        missingCount={missingRecordCount}
        onComplete={completeMigration}
      />
    );
  }
  if (migration === 'empty') {
    return (
      <main className="min-h-screen bg-app text-primary-theme flex items-center justify-center p-4">
        <section className="max-w-xl rounded-3xl border border-theme bg-card-theme p-7">
          <h1 className="text-xl font-bold">No local data found here</h1>
          <p className="mt-3 text-sm leading-relaxed text-secondary-theme">
            No DayFlow records were found for <code>{window.location.origin}</code>. Browser storage is isolated by
            origin, so <code>localhost:3000</code> and <code>192.168.1.8:3000</code> do not share IndexedDB data.
            If you used another address before, sign in there to import its records. This check does not change
            migration status or delete local data.
          </p>
          <button
            type="button"
            onClick={() => setMigration('done')}
            className="mt-5 rounded-xl bg-accent-theme px-4 py-2 text-sm font-semibold text-white"
          >
            Continue to DayFlow
          </button>
        </section>
      </main>
    );
  }
  if (migration === 'error') {
    return (
      <main className="min-h-screen bg-app text-primary-theme flex items-center justify-center p-4">
        <section className="max-w-xl rounded-3xl border border-red-500/30 bg-card-theme p-7">
          <h1 className="text-xl font-bold">Unable to check local DayFlow data</h1>
          <p role="alert" className="mt-3 text-sm text-red-500">{migrationError}</p>
          <p className="mt-3 text-xs text-secondary-theme">
            The current browser origin is <code>{window.location.origin}</code>. No local records were changed.
          </p>
          <button type="button" onClick={() => window.location.reload()} className="mt-5 rounded-xl border border-theme px-4 py-2 text-sm">Retry</button>
          {migrationCanSkip && (
            <button type="button" onClick={continueWithoutLegacyData} className="ml-2 mt-5 rounded-xl bg-accent-theme px-4 py-2 text-sm font-semibold text-white">
              Continue without importing local data
            </button>
          )}
        </section>
      </main>
    );
  }

  return <>{children}</>;
};

const LoadingScreen: React.FC<{ message: string }> = ({ message }) => (
  <main className="min-h-screen bg-app text-primary-theme flex flex-col items-center justify-center gap-3">
    <LoaderCircle className="h-8 w-8 animate-spin text-accent-theme" aria-hidden="true" />
    <p className="text-sm text-secondary-theme">{message}</p>
  </main>
);
