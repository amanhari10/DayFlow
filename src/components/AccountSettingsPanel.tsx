import React, { useEffect, useState } from 'react';
import { AlertCircle, LogOut, ShieldCheck, Trash2 } from 'lucide-react';
import { useAuth, type AccountGender } from '../auth/AuthContext';
import { requireSupabaseClient } from '../auth/supabase';

const fieldClass = 'mt-1 w-full rounded-xl border border-theme bg-input-theme px-3 py-2.5 text-sm text-primary-theme';

export const AccountSettingsPanel: React.FC = () => {
  const { user, profile, updateProfile, signOut } = useAuth();
  const [name, setName] = useState('');
  const [age, setAge] = useState('');
  const [affiliation, setAffiliation] = useState('');
  const [gender, setGender] = useState<AccountGender | ''>('');
  const [genderDescription, setGenderDescription] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deletePhrase, setDeletePhrase] = useState('');

  useEffect(() => {
    if (!profile) return;
    setName(profile.full_name);
    setAge(profile.age === null ? '' : String(profile.age));
    setAffiliation(profile.affiliation ?? '');
    setGender(profile.gender ?? '');
    setGenderDescription(profile.gender_self_described ?? '');
  }, [profile]);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      if (!name.trim()) throw new Error('Name is required.');
      if (age && (!Number.isInteger(Number(age)) || Number(age) < 1 || Number(age) > 120)) {
        throw new Error('Age must be a whole number between 1 and 120.');
      }
      if (gender === 'self_describe' && !genderDescription.trim()) {
        throw new Error('Add a self-description or select “Prefer not to say.”');
      }
      await updateProfile({
        full_name: name.trim(),
        age: age ? Number(age) : null,
        affiliation: affiliation.trim() || null,
        gender: gender || null,
        gender_self_described: gender === 'self_describe' ? genderDescription.trim() : null,
      });
      setMessage('Account profile saved.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to save your profile.');
    } finally {
      setBusy(false);
    }
  };

  const deleteAccount = async () => {
    if (deletePhrase !== 'DELETE') {
      setError('Type DELETE to confirm account deletion.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const { error: functionError } = await requireSupabaseClient().functions.invoke('delete-account', {
        method: 'POST',
      });
      if (functionError) throw functionError;
      await signOut();
    } catch (reason) {
      const detail = reason instanceof Error ? reason.message : 'Unknown error.';
      setError(`Account deletion failed. Confirm the delete-account Edge Function is deployed and configured. ${detail}`);
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    setBusy(true);
    setError('');
    try {
      await signOut();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to sign out.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-5 rounded-2xl border border-theme bg-card-theme p-6">
      <div className="flex items-start gap-3 border-b border-theme pb-4">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-accent-theme" aria-hidden="true" />
        <div>
          <h3 className="font-bold text-base text-primary-theme">Account & Privacy</h3>
          <p className="mt-1 text-xs leading-relaxed text-secondary-theme">
            Your account profile and DayFlow records are stored in Supabase. Row-level security restricts access to your account, but Supabase is not end-to-end encrypted and its service operators can access stored records.
          </p>
        </div>
      </div>

      <form onSubmit={save} className="space-y-4">
        <div>
          <label htmlFor="account-email" className="block text-xs font-semibold text-secondary-theme">Email address</label>
          <input id="account-email" value={user?.email ?? ''} readOnly className={`${fieldClass} opacity-70`} />
          <p className="mt-1 text-xs text-secondary-theme">Email is managed by Supabase Authentication.</p>
        </div>
        <div>
          <label htmlFor="account-name" className="block text-xs font-semibold text-secondary-theme">Name *</label>
          <input id="account-name" autoComplete="name" required maxLength={120} value={name} onChange={(event) => setName(event.target.value)} className={fieldClass} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="account-age" className="block text-xs font-semibold text-secondary-theme">Age (optional)</label>
            <input id="account-age" type="number" min="1" max="120" step="1" value={age} onChange={(event) => setAge(event.target.value)} className={fieldClass} />
          </div>
          <div>
            <label htmlFor="account-affiliation" className="block text-xs font-semibold text-secondary-theme">Company or college (optional)</label>
            <input id="account-affiliation" autoComplete="organization" maxLength={160} value={affiliation} onChange={(event) => setAffiliation(event.target.value)} className={fieldClass} />
          </div>
        </div>
        <div>
          <label htmlFor="account-gender" className="block text-xs font-semibold text-secondary-theme">Gender (optional)</label>
          <select id="account-gender" value={gender} onChange={(event) => setGender(event.target.value as AccountGender | '')} className={fieldClass}>
            <option value="">Not provided</option>
            <option value="woman">Woman</option>
            <option value="man">Man</option>
            <option value="non_binary">Non-binary</option>
            <option value="self_describe">Self-describe</option>
            <option value="prefer_not_to_say">Prefer not to say</option>
          </select>
        </div>
        {gender === 'self_describe' && (
          <div>
            <label htmlFor="account-gender-description" className="block text-xs font-semibold text-secondary-theme">Describe your gender</label>
            <input id="account-gender-description" maxLength={80} value={genderDescription} onChange={(event) => setGenderDescription(event.target.value)} className={fieldClass} />
          </div>
        )}
        {message && <p role="status" className="text-sm text-emerald-600">{message}</p>}
        {error && <p role="alert" className="flex items-start gap-2 text-sm text-red-500"><AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />{error}</p>}
        <div className="flex flex-wrap gap-3">
          <button type="submit" disabled={busy} className="rounded-xl bg-accent-theme px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60">Save account profile</button>
          <button type="button" disabled={busy} onClick={() => void handleSignOut()} className="inline-flex items-center gap-2 rounded-xl border border-theme px-4 py-2.5 text-sm font-semibold text-primary-theme disabled:opacity-60">
            <LogOut className="h-4 w-4" aria-hidden="true" /> Sign out
          </button>
        </div>
      </form>

      <div className="border-t border-theme pt-4">
        <h4 className="font-semibold text-sm text-red-500">Delete account and cloud data</h4>
        <p className="mt-1 text-xs leading-relaxed text-secondary-theme">
          This permanently deletes your Supabase account profile and DayFlow records. It does not erase any legacy local IndexedDB data on this device.
        </p>
        {!confirmDelete ? (
          <button type="button" onClick={() => { setConfirmDelete(true); setError(''); }} className="mt-3 inline-flex items-center gap-2 rounded-xl border border-red-500/40 px-4 py-2 text-sm font-semibold text-red-500">
            <Trash2 className="h-4 w-4" aria-hidden="true" /> Delete account
          </button>
        ) : (
          <div className="mt-3 flex flex-col gap-3 sm:flex-row">
            <label className="flex-1 text-xs font-semibold text-secondary-theme">
              Type DELETE to confirm
              <input value={deletePhrase} onChange={(event) => setDeletePhrase(event.target.value)} className={fieldClass} />
            </label>
            <div className="flex items-end gap-2">
              <button type="button" disabled={busy} onClick={() => void deleteAccount()} className="rounded-xl bg-red-600 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60">Permanently delete</button>
              <button type="button" disabled={busy} onClick={() => { setConfirmDelete(false); setDeletePhrase(''); }} className="rounded-xl border border-theme px-4 py-2.5 text-sm">Cancel</button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
