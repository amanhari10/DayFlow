# DayFlow

DayFlow is a personal productivity and life-management dashboard built with React, TypeScript, and Vite. It includes daily planning, tasks, calendar, habits, notes, focus tools, finance, and other personal modules.

## Data and privacy

DayFlow uses Supabase Authentication for accounts and stores account profiles and application records in Supabase Postgres. Application records are protected by row-level security policies that scope access to the signed-in user. The profile includes the required name and email plus optional age, company/college, and gender fields.

Supabase stores and can access account and application data. Connections use HTTPS and Supabase provides encryption at rest, but DayFlow does not provide end-to-end encryption. The Supabase JavaScript client persists its authentication session in browser storage. Protect access to your browser profile and sign out on shared devices.

Existing IndexedDB and localStorage data is not automatically uploaded or deleted. After signing in, DayFlow checks the current browser origin for local records and offers an explicit import for records not already present in the signed-in account. Existing remote records are preserved, and imported data remains in the browser as a local copy. Browser storage is isolated by origin; for example, `localhost:3000` and a LAN IP address have separate IndexedDB databases. Once signed in, active application records are read from and written to Supabase; they are not cached for offline use. Realtime propagates record changes between open sessions for the same account. The service-role key must only be configured as a Supabase server/Edge Function secret and must never be added to a `VITE_` variable.

## Configure Supabase

The app does not create or deploy a Supabase project for you.

1. Create a Supabase project.
2. In the Supabase SQL Editor, run [`supabase/migrations/20261120000000_dayflow_auth.sql`](./supabase/migrations/20261120000000_dayflow_auth.sql), [`supabase/migrations/20261124000000_retry_safe_dayflow_migration.sql`](./supabase/migrations/20261124000000_retry_safe_dayflow_migration.sql), [`supabase/migrations/20261129000000_dayflow_realtime.sql`](./supabase/migrations/20261129000000_dayflow_realtime.sql), and [`supabase/migrations/20261130000000_dayflow_streaks.sql`](./supabase/migrations/20261130000000_dayflow_streaks.sql), in order. The first creates the profile and record tables, signup trigger, per-user RLS policies, and import/restore functions. The second makes the import RPC safe to retry without overwriting existing records. The third enables record change events for Realtime and keeps row update timestamps current. The fourth adds server-managed streak state and activity records, authenticated streak RPCs, and Realtime publication.
3. In Supabase Authentication settings, enable email confirmations and allow the app origin as the Site URL and redirect URL (for local use, `http://localhost:3000`).
4. Copy `.env.example` to `.env` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` to the project's URL and publishable/anon key. These browser values are public; never put the service-role key in `.env`, source code, or any `VITE_` variable.
5. Start DayFlow as described below. Without these values, the app displays a setup screen and does not load account data.

Imports are sent in batches of 500 records (the SQL function's per-request limit is 5,000). DayFlow verifies that every local record key exists under the signed-in user before marking migration complete. A failed or interrupted import can be retried without overwriting existing remote records, and it never deletes the browser copy. Individual attachment-heavy records can still exceed Supabase's request-size limit; such errors are displayed so the issue can be addressed before retrying.

The header streak control opens a compact weekly popover with a Golden Comet Star identity for active, freeze-protected, and broken streak states; milestones add cosmetic visual treatments only. Streaks are not a dashboard widget. Each streak state starts with three freezes. Streak and freeze calculations run in authenticated database functions and synchronize through Supabase Realtime. Missed local calendar dates are processed on the next signed-in app open or meaningful activity; no scheduled job is required. The browser's IANA timezone is used to determine calendar dates, including daylight-saving changes.

Password reset uses Supabase email links. Configure the same app origin as an allowed redirect URL. Supabase email delivery limits and SMTP configuration depend on your project.

### Account deletion

Account deletion also removes the account's Supabase profile and DayFlow records, but leaves legacy browser data untouched. To enable the Delete Account button, deploy the included Edge Function from the repository root with the Supabase CLI:

```powershell
supabase functions deploy delete-account
supabase secrets set APP_ORIGIN=http://localhost:3000
```

Set `APP_ORIGIN` to the exact origin where DayFlow runs (without a trailing slash). Keep `SUPABASE_SERVICE_ROLE_KEY` only in the Supabase Edge Function environment; the function verifies the caller's access token before deleting that user's account. Do not deploy the function until its origin and project secrets are configured.

## Run locally

**Prerequisite:** Node.js 22.13+ or 24+ (required for local PDF certificate text extraction)

```powershell
npm install
npm run dev -- --host 127.0.0.1
```

Open [http://localhost:3000](http://localhost:3000). A configured Supabase project is required to sign in and use the app.

To create and preview a production build:

```powershell
npx vite build
npx vite preview --host 127.0.0.1 --port 3000 --strictPort
```

The Windows `run-server.bat` script builds the app if needed and serves it on port 3000. `install-autostart.bat` and `uninstall-autostart.bat` manage optional Windows sign-in startup.

## GitHub sync

This working copy is configured to push to GitHub after each successful commit. Saving a file alone does not publish it; commit your changes first. After cloning the repository on another computer, enable the same behavior with:

```powershell
git config core.hooksPath .githooks
```

To disable automatic pushing in a working copy:

```powershell
git config --unset core.hooksPath
```

## Checks

```powershell
npx tsc --noEmit
npx vite build
```

The Supabase row-level security policies and streak behavior have database tests at [`supabase/tests/dayflow_rls.test.sql`](./supabase/tests/dayflow_rls.test.sql) and [`supabase/tests/dayflow_streaks.test.sql`](./supabase/tests/dayflow_streaks.test.sql), runnable with `supabase test db` against a configured local Supabase test environment. The browser test suite does not contact a live Supabase project.
