# DayFlow

DayFlow is a personal productivity and life-management dashboard built with React, TypeScript, and Vite. It includes daily planning, tasks, calendar, habits, notes, focus tools, finance, and other personal modules.

## Data and privacy

DayFlow uses Supabase Authentication for accounts and stores account profiles and application records in Supabase Postgres. Application records are protected by row-level security policies that scope access to the signed-in user. The profile includes the required name and email plus optional age, company/college, and gender fields.

Supabase stores and can access account and application data. Connections use HTTPS and Supabase provides encryption at rest, but DayFlow does not provide end-to-end encryption. The Supabase JavaScript client persists its authentication session in browser storage. Protect access to your browser profile and sign out on shared devices.

Existing IndexedDB and localStorage data is not automatically uploaded or deleted. After signing in, DayFlow checks the current browser origin for local records and offers an explicit import for records not already present in the signed-in account. Existing remote records are preserved, and imported data remains in the browser as a local copy. Browser storage is isolated by origin; for example, `localhost:3000` and a LAN IP address have separate IndexedDB databases. Once signed in, active application records are read from and written to Supabase; they are not cached for offline use. Realtime propagates record changes between open sessions for the same account. The service-role key must only be configured as a Supabase server/Edge Function secret and must never be added to a `VITE_` variable.

## Configure Supabase

The app does not create or deploy a Supabase project for you.

1. Create a Supabase project.
2. In the Supabase SQL Editor, run [`supabase/migrations/20261120000000_dayflow_auth.sql`](./supabase/migrations/20261120000000_dayflow_auth.sql), [`supabase/migrations/20261124000000_retry_safe_dayflow_migration.sql`](./supabase/migrations/20261124000000_retry_safe_dayflow_migration.sql), [`supabase/migrations/20261129000000_dayflow_realtime.sql`](./supabase/migrations/20261129000000_dayflow_realtime.sql), [`supabase/migrations/20261130000000_dayflow_streaks.sql`](./supabase/migrations/20261130000000_dayflow_streaks.sql), and [`supabase/migrations/20261204000000_dayflow_task_reminders.sql`](./supabase/migrations/20261204000000_dayflow_task_reminders.sql), in order. The first creates the profile and record tables, signup trigger, per-user RLS policies, and import/restore functions. The second makes the import RPC safe to retry without overwriting existing records. The third enables record change events for Realtime and keeps row update timestamps current. The fourth adds server-managed streak state and activity records, authenticated streak RPCs, and Realtime publication. The fifth adds task notification jobs, RLS-protected per-device Web Push subscriptions, a deduplicated delivery ledger, and server-only job-claiming.
3. In Supabase Authentication settings, enable email confirmations and allow the app origin as the Site URL and redirect URL (for local use, `http://localhost:3000`).
4. Copy `.env.example` to `.env` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` to the project's URL and publishable/anon key. These browser values are public; never put the service-role key in `.env`, source code, or any `VITE_` variable.
5. Start DayFlow as described below. Without these values, the app displays a setup screen and does not load account data.

Imports are sent in batches of 500 records (the SQL function's per-request limit is 5,000). DayFlow verifies that every local record key exists under the signed-in user before marking migration complete. A failed or interrupted import can be retried without overwriting existing remote records, and it never deletes the browser copy. Individual attachment-heavy records can still exceed Supabase's request-size limit; such errors are displayed so the issue can be addressed before retrying.

The header streak control opens a compact weekly popover with a Golden Comet Star identity for active, freeze-protected, and broken streak states; milestones add cosmetic visual treatments only. Streaks are not a dashboard widget. Each streak state starts with three freezes. Streak and freeze calculations run in authenticated database functions and synchronize through Supabase Realtime. Missed local calendar dates are processed on the next signed-in app open or meaningful activity; no scheduled job is required. The browser's IANA timezone is used to determine calendar dates, including daylight-saving changes.

### Smart task reminders and overdue accountability

Task reminders are optional and default to **No notification** for new tasks. Existing tasks keep their saved reminder choice; legacy `reminder: true` tasks appear as a reminder when edited. Reminder, alarm, and combined modes support 5, 15, 30, or 60 minutes before the deadline. The task's local IANA timezone and computed absolute deadline are saved in the existing task record, so the existing record RLS and Realtime synchronization carry reminder preferences and accountability between signed-in devices. Effective priority escalates only while overdue and does not overwrite the user's selected priority.

The browser permission prompt is only requested from **Notifications & Reminders → Grant Permission**. An opted-in browser stores its own push subscription under the signed-in user's RLS policy. At delivery time, each enabled device receives one notification; notification tags and a server-side per-device delivery ledger reduce duplicate delivery. Completed, deleted, and rescheduled tasks cancel pending jobs. Browser/OS settings decide whether a sound or vibration is played; DayFlow does not continuously ring or guarantee sound.

Background delivery is **not active until configured**. Apply the migration above, configure VAPID and cron, deploy the Edge Function, and build the app with its public VAPID key:

1. Generate a VAPID key pair in PowerShell with Node.js. Keep the private key only for the Supabase secret step:

   ```powershell
   node -e "const c=require('node:crypto');const k=c.generateKeyPairSync('ec',{namedCurve:'prime256v1'});const p=k.publicKey.export({format:'jwk'}),d=k.privateKey.export({format:'jwk'});console.log(JSON.stringify({publicKey:Buffer.concat([Buffer.from([4]),Buffer.from(p.x,'base64url'),Buffer.from(p.y,'base64url')]).toString('base64url'),privateKey:d.d},null,2))"
   ```

2. Generate a separate random cron token:

   ```powershell
   node -p "require('node:crypto').randomBytes(32).toString('hex')"
   ```

   Do not commit either private value. For a local production build, put only the public key in `.env` as `VITE_VAPID_PUBLIC_KEY`. For Vercel, open **Project → Settings → Environment Variables**, add `VITE_VAPID_PUBLIC_KEY` with the public key for the Production (and any Preview) environment, then redeploy. Vite embeds this value at build time; setting it without rebuilding will not enable subscription registration. No Vercel cron configuration is needed because Supabase `pg_cron` invokes the worker.

3. Set the exact browser origins allowed to call the test-push action. Include the deployed Vercel custom/domain origin and local development origin as needed, without trailing slashes. Then, from the repository root, set Edge Function secrets and deploy the worker. Use the same random cron token here and in the database Vault step below. Replace the VAPID subject with a contact address you control:

   ```powershell
   supabase link --project-ref "<project-ref>"
   supabase secrets set DAYFLOW_CRON_SECRET="<random-cron-token>" DAYFLOW_ALLOWED_ORIGINS="https://your-dayflow-domain.example,http://localhost:3000" VAPID_PUBLIC_KEY="<vapid-public-key>" VAPID_PRIVATE_KEY="<vapid-private-key>" VAPID_SUBJECT="mailto:you@example.com"
   supabase functions deploy process-task-notifications
   ```

   Alternatively, set these values under **Supabase Dashboard → Project Settings → Edge Functions → Secrets**. Supabase supplies `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to Edge Functions. Do not copy the service-role key into the browser or a `VITE_` variable. The worker disables gateway JWT verification for scheduled calls, checks the separate 256-bit cron token for queue processing, and validates the signed-in user and that user's exact subscription for test pushes. Browser test requests are limited to the configured origins.

4. In the Supabase SQL Editor, enable the scheduler, HTTP, and Vault extensions if they are not already enabled. Store the same random cron token as a Vault secret (replace the placeholder and keep the query private):

   ```sql
   create extension if not exists pg_cron with schema pg_catalog;
   create extension if not exists pg_net with schema extensions;
   create extension if not exists supabase_vault with schema vault;

   select vault.create_secret(
     '<same-random-cron-token>',
     'dayflow_reminder_cron_secret',
     'Authentication for the DayFlow task notification cron job'
   );
   ```

5. Schedule the worker once per minute. Replace `<project-ref>` with the Supabase project reference. If rerunning this setup, the first statement removes any existing job with the same name:

   ```sql
   select cron.unschedule(jobid)
   from cron.job
   where jobname = 'dayflow-task-notifications';

   select cron.schedule(
     'dayflow-task-notifications',
     '* * * * *',
     $$
     select net.http_post(
       url := 'https://<project-ref>.supabase.co/functions/v1/process-task-notifications',
       headers := jsonb_build_object(
         'Content-Type', 'application/json',
         'x-dayflow-cron-secret',
         (select decrypted_secret
          from vault.decrypted_secrets
          where name = 'dayflow_reminder_cron_secret')
       ),
       body := '{}'::jsonb
     );
     $$
   );
   ```

After setup, open **Notifications & Reminders** and choose **Grant Permission**. With the public VAPID key in the deployed build, the browser registers its service worker, creates a per-device subscription, and stores it for the signed-in user. Use **Send test notification** to send a one-device push through the authenticated Edge Function; a successful response means the push provider accepted it, not that the OS guarantees it will display. Real task reminders, alarms, and overdue pushes are scheduled by the database trigger and processed by the cron worker.

The scheduled job runs independently of browser timers, uses the stored timezone-aware deadline (including DST changes), and claims work with row locks. A push provider/device may still delay or suppress delivery, and the OS controls alert sound. Without the migration, Edge secrets, VAPID public key, allowed app origin, and cron job, task settings still save and overdue state/priority display locally, but background reminders and alarms are not delivered.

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
