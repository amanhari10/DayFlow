# CLAUDE.md — DayFlow project notes

Read this first when the project folder is uploaded again. It records what the app is, what has been done, what is left, and how to continue.

## About the project
- **DayFlow**: a personal productivity and life-management dashboard.
- Originally exported from Google AI Studio (uploaded as `111.zip`).
- Stack: React 19, TypeScript, Vite 8, Tailwind CSS v4, lucide-react, motion.
- Supabase Authentication handles accounts. Active profiles and app records are stored in Supabase Postgres with row-level security (see `supabase/migrations/20261120000000_dayflow_auth.sql`). The old IndexedDB database remains only as an explicit local-data import source; app data is not cached for offline use.
- Supabase has not been configured or deployed for this working copy. See the Supabase setup instructions in `README.md`.
- Owner runs it on **Windows 11** at **http://localhost:3000** for daily use.

## How it is run
- Node.js LTS must be installed.
- **GitHub:** [amanhari10/DayFlow](https://github.com/amanhari10/DayFlow) is the public repository.
- This working copy uses `.githooks/post-commit` to push each successful commit to `origin`. Saving a file does not push it; commit changes first. For another clone, enable the hook with `git config core.hooksPath .githooks`.
- **Daily use (built version):** `run-server.bat` builds if `dist` is missing, then runs `vite preview` on port 3000 (`--strictPort`).
- **Auto-start on sign-in:** `install-autostart.bat` adds a shortcut to the Windows Startup folder that launches `start-hidden.vbs`, which runs `run-server.bat` hidden. `uninstall-autostart.bat` removes it.
- **Live editing:** `npm run dev -- --host 127.0.0.1` (port 3000). Saved changes reload the browser automatically.
- **Supabase configuration:** Copy `.env.example` to `.env` and set `VITE_SUPABASE_URL` plus `VITE_SUPABASE_ANON_KEY`. These are public client values; never expose a service-role key. Configure Supabase email-confirmation and recovery redirects for `http://localhost:3000`.
- After code changes in built mode, delete the `dist` folder and restart so it rebuilds.
- Checks: `npx tsc --noEmit` (type-check) and `npx vite build`.
- **Local use:** `localhost:3000` must be allowed as a Supabase auth redirect. Legacy IndexedDB migration data is tied to its browser origin.

## Project layout
- `src/App.tsx`: view switching and layout shell.
- `src/context/AppContext.tsx`: shared state and logic (very large, ~67 KB).
- `src/db/`: `indexedDB.ts` (storage layer) and `sampleData.ts` (default settings and demo data).
- `src/auth/`: Supabase client, authentication state, and explicit migration of legacy browser data.
- `supabase/`: database migration/RLS policies, SQL access-isolation tests, and account-deletion Edge Function.
- `src/views/`: core pages (MyDay, Calendar, Tasks, Birthdays, Habits, Notes, Focus, Analytics, Settings).
- `src/views/modules/`: life modules (Goals, BucketList, Timeline, SpecialDates, Student, Skills, Career, Knowledge, Finance, Savings, Wishlist, Subscriptions, Fitness, Wellness, Reading, Travel, Meals, Chores, Vault, Decisions).
- `src/views/productivity/`: DailyBriefing, EisenhowerMatrix, TimeBlocking, Routines, Reviews, Countdowns.
- `src/components/`: Sidebar, Header, NotificationPanel, QuickLinksPanel, and modals.
- `src/data/quotes.ts`: generated original 300-quote reflection collection.
- `src/components/MarkdownEditor.tsx`: reusable Markdown toolbar and safe formatted preview.
- Sidebar modules can be turned on or off via `settings.enabledModules` (see `Sidebar.tsx`).

## Done so far
1. **Made it run locally**
   - `npm install` failed because `esbuild` was pinned to `^0.25.0`; Vite 8 needs `^0.28`. Changed it to `^0.28.0` in `package.json`.
   - Verified the project type-checks and builds.
2. **Windows launch tooling:** `start.bat`, `start.sh`, `run-server.bat`, `start-hidden.vbs`, `install-autostart.bat`, `uninstall-autostart.bat`.
3. **Removed features (requested by owner)**
   - My Day dashboard widgets: **Weather**, **World Clock**, **Currently Reading**.
   - The hard-coded weather box on the Daily Briefing page, and the "Weather" wording in the global search command for it.
4. **Fixed the Dashboard Widget Marketplace (My Day → "Widget Marketplace")**
   - Show/hide checkboxes work as before.
   - Move up/down now really changes the dashboard order (each widget is wrapped in `WidgetSlot`, which applies the saved `order`).
   - Normal/Wide now applies to every widget (it only worked for Today's Tasks before).
   - Added `DEFAULT_WIDGETS` in `MyDayView.tsx`. Saved layouts are merged with it on load: unknown or removed widget IDs are dropped and missing ones are added back.
   - Removed three entries that were listed but never implemented: `miniCalendar`, `studyProgress`, `weeklyOverview`.
   - Added `dailyChecklist` to the default list in `sampleData.ts` (it was missing, so it could be hidden on a fresh install).
   - `sampleData.ts` defaults now match `DEFAULT_WIDGETS`.
5. **Improved notifications and finance currency**
   - Reminder-enabled tasks and events now create a saved notification on their due date; birthdays create one according to the selected reminder preference.
   - Clicking a saved notification marks it read and opens its related page. Browser notifications are sent when permission is granted and enabled.
   - Currency selection is in Settings and persists across sessions. Finance, dashboard budget summary, savings, subscriptions, and wishlist amounts use the selected display currency; existing numbers are not converted.
   - The Finance page's net cashflow icon displays the selected currency symbol.
6. **Added sidebar customization in Settings**
   - Settings can hide or restore whole optional sidebar sections, including Growth & Career.
   - Each section's individual modules can also be shown or hidden without deleting their data.
7. **Added productivity and content tools**
   - Kanban task cards can be dragged between To Do, In Progress, and Completed; changes use the existing persisted task status.
   - Header shortcuts display `⌘K` / `⌥⇧N` on Mac and `Ctrl+K` / `Alt+Shift+N` on Windows.
   - Document Vault records can store and open image/PDF attachments locally in IndexedDB (10 MB per file, 20 MB per record).
   - Added 300 original money, productivity, and motivation quotes in `src/data/quotes.ts`; Daily Reflection and Daily Briefing select a random quote on view load and avoid repeating the last quote after refresh.
   - Notes and journal editors have toolbar actions for bold, italic, bullet/numbered lists, and Markdown tables, with formatted preview in both the inline editor and note modal.
8. **Published to GitHub**
   - Created the public `amanhari10/DayFlow` repository and pushed the project to `main`.
   - Configured automatic push after each local commit using `.githooks/post-commit`.
   - Replaced the original AI Studio README with DayFlow setup, data-storage, and sync instructions.
9. **Task dates, overdue actions, links, footer, and quotes**
   - Quick Add refreshes a new task's due date from the local system date each time the modal opens. The full task form also defaults to the current local date.
   - Each overdue task on My Day has a **Move to today** action.
   - Added persistent user-managed Quick Links on the dashboard and in the sidebar, with a Settings toggle to hide the sidebar links.
   - Added an app footer crediting Aman and linking to LinkedIn, Instagram, and GitHub.
   - Quote sections now display only the quote and its attribution. The generated originals are attributed to DayFlow; category labels are not displayed.
   - Browser-checked task date, overdue rescheduling, Quick Links add/sidebar visibility, footer links, and quote display on an isolated local origin.
10. **Calendar event deletion**
   - Existing events can be deleted from the event edit dialog, with a confirmation prompt and visible error feedback if deletion fails.
11. **Custom date/time pickers and task shortcut**
   - Replaced browser-native date/time popups with custom calendar and time selectors styled to match the app theme, for consistent controls across forms.
   - Quick Add uses `Alt+Shift+N` on Windows and `⌥⇧N` on Mac to avoid browser new-window shortcuts.
12. **Task priority and completion ordering**
   - Dashboard and task manager lists show unfinished tasks first, ordered urgent, high, medium, then low; completed tasks appear below unfinished tasks.
   - The task manager defaults to priority sorting, and Kanban columns are also ordered by priority.
13. **Browser tab icon**
   - Added a DayFlow sparkle favicon at `public/dayflow.svg` and linked it from `index.html`.
14. **Certification document attachments**
   - Certification records can store and open image/PDF/text attachments locally, using the Vault's 10 MB per-file and 20 MB per-record limits.
   - Selectable text in PDFs and TXT/MD files is parsed locally to suggest certificate name, issuer, and issue/expiry dates; scanned documents and images are attached without OCR.
15. **Job pipeline drag-and-drop**
   - Job applications can be dragged between pipeline stages; changes are persisted and failures are surfaced.
16. **Meal calorie tracking and profile estimate**
   - Meal Planner shows today's logged calories in a donut chart, with per-day intake, remaining calories, and red exceeded-calorie indicators.
   - Users can set a custom daily calorie goal to override the local profile estimate, or return to the estimate from Fitness.
   - Fitness settings save an optional local profile and estimate an adult daily target using the Mifflin–St Jeor formula, activity level, and weight goal.
17. **Context-aware Quick Add and temporary upload hiding**
   - `Alt+Shift+N` opens the active Timeline, Meals, Budget, Notes, Tasks & Projects, or Certificates creation form without navigating away; other views use the standard Quick Add modal. It is ignored while typing in editable fields.
   - Certificate and Document Vault upload controls are temporarily hidden while their attachment handling and saved-file access remain in place.
18. **Local DayFlow Assistant**
   - Added an Assistant chat panel beside global search, available without leaving the active page.
   - It can create tasks, meetings/events, meals, and expenses from text, with automatic module categorization and confirmation enabled by default. Users can turn off repeated confirmations in the panel.
   - It answers supported questions about saved meals, today's schedule, due tasks, and spending. Voice entry uses browser speech recognition when available; support, permission, and speech-service handling depend on the browser.
19. **Pinned sidebar views**
   - Sidebar navigation items can be pinned into a persistent section at the top of the navigation and unpinned from either location.
   - Pinned shortcuts respect the existing module and sidebar-section visibility settings.
20. **Responsive installable PWA**
   - Added a standalone PWA manifest, standard and maskable icons, Apple home-screen metadata, and a prompt for service-worker updates.
   - The service worker precaches the static app shell only; it does not cache IndexedDB records or attachments. HTTPS is required outside localhost.
   - The sidebar switches to a drawer below 1280px, and the header uses compact labels and touch-sized controls on narrow screens.
   - Production preview was checked at 375x667, 768x1024, and 1280x800 with no horizontal overflow. Lighthouse 11.7.1's legacy PWA category scored 100; current Lighthouse releases have retired that category.
   - Removed the manual sample-data load/purge controls from Settings; automatic sample seeding on a fresh install remains unchanged.
   - Added focused tests for the service-worker prompt and the removed Settings controls.
21. **Supabase accounts and per-user data**
   - Added create-account, login, logout, email verification, password reset, and account-profile editing flows. Name and email are required; age, company/college, and gender are optional.
   - DayFlow records and settings use Supabase Postgres; row-level security scopes reads and writes to `auth.uid()`. The service-role key is only used by the account-deletion Edge Function, never by the browser.
   - Existing IndexedDB and localStorage records are offered for import only after sign-in and explicit user choice. Import is atomic and only allowed for an account with no existing records; local copies are retained.
   - Migration accepts at most 5,000 records in one request. Large attachment-heavy payloads may exceed Supabase's request-size limit; failures preserve the local copy.
   - The database migration, RLS isolation test, and account-deletion function source are included. Supabase setup and function deployment are documented in `README.md`.
   - Supabase can access stored records; transport and at-rest encryption are provider-managed, not end-to-end. Browser auth tokens are stored by the Supabase client. Active app data is not available offline.
22. **Retry-safe local-to-Supabase migration**
   - Migration checks local record keys against the signed-in user's remote rows even if `migration_completed` is already true, imports missing records in batches, preserves existing remote rows, and verifies all local keys before setting completion.
   - Empty local storage does not set migration completion; the UI identifies the current origin because browser storage is not shared between `localhost` and LAN IP addresses.
23. **Supabase Realtime record synchronization**
   - Open DayFlow sessions subscribe to the signed-in user's `dayflow_records` changes and apply inserts, updates, and deletes to in-memory state.
   - Subscription acknowledgements refresh the current remote snapshot to recover from disconnects; IndexedDB remains the explicit legacy-import source.
   - Apply `supabase/migrations/20261129000000_dayflow_realtime.sql` to enable the table in the `supabase_realtime` publication and maintain record update timestamps.
24. **Streaks and Streak Freezes**
   - A compact control beside Search and Assistant opens a responsive header popover with a Monday–Sunday activity overview, current streak count, freeze inventory, and progress toward the next reward. Streak is not a My Day widget or Marketplace option.
   - Authenticated database functions atomically save qualifying activity records and update a per-user streak state plus a unique local-date ledger. RLS allows users to read only their own streak data; client roles cannot write streak state directly.
   - New streak states begin with three freezes, cap inventory at five, award one freeze per 14 active days, consume one freeze per missed local date, and reset the streak after unprotected misses. A freeze preserves the streak count but resets reward progress.
   - Missed dates are processed on the next signed-in app open or meaningful activity. Streak state is published through Supabase Realtime; the app refreshes after subscription, visibility changes, and local midnight.
   - The Supabase streak migration has been applied to the connected project. The SQL behavior and access-isolation cases are in `supabase/tests/dayflow_streaks.test.sql`.
25. **Smart task reminders and overdue accountability**
   - Existing tasks can opt into a reminder, an alarm, both, or no deadline notification; new tasks default to no notification, and legacy reminder choices are preserved.
   - Deadlines are stored as timezone-aware timestamps in the existing task records. Overdue state and one-level effective-priority escalation are derived without changing the saved priority.
   - Overdue tasks can capture a reason and optional explanation once. Reminder settings and accountability data use existing per-user record ownership and Realtime sync.
   - Added per-browser Web Push subscriptions, a deduplicated server-side job/delivery queue, a scheduled Supabase Edge Function, and an authenticated current-device test-push action with exact-origin CORS. Setup steps are in `README.md`. OS/browser notification settings control sound; DayFlow does not guarantee sound or continuously ring.
   - Background delivery is not active until the new migration, VAPID secrets/public key, Edge Function, and cron job are configured in Supabase. The local browser tests do not deliver push notifications.
26. **Premium dashboard, navigation, and wallpaper appearance**
   - The sidebar presents Home, Tasks, Calendar, Habits, Notes, Focus, and Finance first, with remaining existing views grouped under expandable Explore. Existing navigation IDs, pinned views, module visibility, desktop collapse, and the mobile drawer remain in use.
   - My Day has a time-aware welcome, live task and habit overview cards, and curated initial widgets. Mini Calendar, Study Progress, and Weekly Productivity widgets use current app records and remain customizable alongside existing widgets.
   - Added ten CSS-rendered wallpaper themes and full/subtle display modes. The settings gallery previews and applies themes without external image dependencies; preference fields are stored in the existing user settings record and sync through the existing Supabase Realtime path. No migration or new table is required.
   - Focused SettingsView tests cover the ten theme choices and wallpaper display-mode setting.
27. **Global Command Centre**
   - The existing Ctrl/Cmd+K palette now provides keyboard-selectable navigation to every sidebar section and searches all currently loaded record collections without adding persistence or schema changes.
   - Results are categorized; tasks, events, birthdays, notes, and habits open their existing edit dialogs, while other records navigate to their owning module. Arrow keys, Enter, Escape, empty results, and responsive layout are supported.
   - Focused tests cover section navigation, module-record search, existing task editing, and keyboard selection/close behavior.
28. **Quick Capture**
   - The global Header action is labeled Quick Capture and retains the existing shortcut and modal. Added dedicated reminder capture using the existing task reminder model and idea capture saved as an ideas-category note.
   - Captures use the existing AppContext CRUD methods and Supabase synchronization; persistence failures remain visible in the modal. No new storage or database schema was added.
   - Focused tests cover reminder fields, ideas-category saving, and visible persistence errors.
29. **Liquid Glass appearance refinement**
   - Refined the existing glass utilities with theme- and wallpaper-mode-aware transparency, 12px-class blur and saturation, specular edge highlights, inner reflections, ambient shadows, hover lift, and a deeper modal variant. Mobile blur is reduced and transitions respect reduced-motion preferences.
   - Updated the existing default Midnight wallpaper with static aurora-like color blooms; other selected wallpaper themes and the existing global wallpaper/settings persistence remain unchanged. No new wallpaper layer, table, or migration was added.
   - Extended the shared utilities across themed panels in every tab, including secondary surfaces and Calendar cells. Dialog surfaces reuse the elevated glass treatment; form controls remain opaque for readability.
30. **Lite and Advanced dashboard modes**
   - New installations use Lite mode, which hides the Finance navigation entry and Explore section without removing modules or data. Advanced mode restores both and their eligible pinned views.
   - The Settings toggle persists `dashboardMode` through the existing user settings synchronization; no schema change or migration is required.
   - Focused tests cover the Settings preference and sidebar visibility in both modes.

## Current dashboard widget IDs
`todayTasks`, `dailyProgress`, `dailyQuote`, `upcomingEvents`, `upcomingBirthdays`, `habitOverview`, `goalProgress`, `budgetOverview`, `fitnessSummary`, `dailyChecklist`, `upcomingTrips`, `focusTimer`, `overdueTasks` (banner above the grid), `quickNotes`, `quickLinks`, `miniCalendar`, `studyProgress`, `weeklyOverview`.

To add a new widget: add it to `DEFAULT_WIDGETS` and to the defaults in `sampleData.ts`, then render it in the MyDayView grid inside `{isWidgetVisible('id') && (<WidgetSlot order={getWidgetOrder('id')} wide={getWidgetSize('id') === 'wide'}> ... </WidgetSlot>)}`.

## Left to do / open items
- Verify Lite/Advanced dashboard preference synchronization between authenticated devices on the configured Supabase project.
- Remaining requested slices: refine the data-backed daily briefing, audit dashboard reset-to-default support, assess weekly productivity reporting, add record-specific opening for module search results, validate backup/restore safeguards, and review responsive UX. Dashboard arrangement and JSON/CSV backup already exist and should be inspected before extending.
- Kanban dragging, Settings section visibility, currency display, quote refresh, and Markdown preview have been browser-checked.
- Review the Liquid Glass appearance across all tabs in an authenticated session at desktop, tablet, and mobile sizes; the local preview showed the Supabase sign-in screen, so the glass surfaces have not yet been visually verified. Verify selected appearance settings across two authenticated devices on the configured Supabase project.
- Re-test Document Vault and certificate uploads after their temporarily hidden controls are restored; scanned-image OCR is not implemented.
- Mac shortcut labels have not been visually checked on a Mac; Windows labels were checked in the Windows environment.
- PWA install/update behavior still needs physical-device checks, especially Add to Home Screen and storage/update behavior in iOS Safari.
- Apply `supabase/migrations/20261124000000_retry_safe_dayflow_migration.sql` to the connected project, then verify migration from each browser origin that may contain legacy data. The local browser test suite does not contact a live Supabase project.
- Apply `supabase/migrations/20261129000000_dayflow_realtime.sql` to the connected project and verify multi-device synchronization against that live Supabase project. Local tests do not connect to Supabase.
- Apply `supabase/migrations/20261204000000_dayflow_task_reminders.sql`, configure VAPID and cron secrets, deploy `process-task-notifications`, and verify delivery against a configured Supabase project. No Supabase CLI or Deno runtime is available in this working copy for database/Edge Function validation.
- Run `supabase test db` in a configured local Supabase environment. Verify task, habit, journal, focus, transaction, timezone, and multi-device streak updates against the connected project.
- Deploy the `delete-account` Edge Function and set its `APP_ORIGIN` secret before the Delete Account action can work. The function also requires Supabase's server-side `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`; never place the service-role key in the browser environment.
- Run `supabase test db` against a configured local Supabase test environment to execute the RLS test. No live Supabase project was available for end-to-end or database-test execution.
- Legacy browser data is not deleted by migration, account deletion, or the account data reset control. The account reset removes remote DayFlow records only.
- **Reading module** (sidebar page) is still present. Only the dashboard "Currently Reading" widget was removed. Remove the page if the owner wants.
- Assistant intents and answers are intentionally limited to the supported local commands and daily-data queries; broader natural-language coverage and more modules remain future work.
- The Mini Calendar, Study Progress, and Weekly Productivity widgets are now data-backed; no placeholder dashboard widgets are required.
- The new Settings visibility controls hide pages from the sidebar but retain their code and data. Permanently removing modules would be a separate change.
- Unused or unneeded leftovers: `GEMINI_API_KEY` and `.env.example` (no code reads the key), `@google/genai`, `express`, `dotenv` dependencies, and `metadata.json` from AI Studio. Safe to clean up if wanted.
- JSON and CSV backup/restore controls exist in Settings and now use authenticated Supabase records. Test large attachment backups and restore behavior against a configured project.
- Production build prints a main-chunk warning (~1.13 MB JS, ~266 KB gzip); no new runtime dependencies or wallpaper image downloads were added for the redesign.
- TypeScript check, focused tests, and production build pass; production build reports the existing main-chunk size warning.

## Future update ideas
- Configure and validate a Supabase project and hosting origin after the owner reviews the database/privacy setup.
- Restore document uploads in Certificates and Document Vault when ready.
- Expand the local assistant to more DayFlow modules and consider optional AI-backed answers only after privacy, hosting, and operating costs are decided.

## Working rules for next time
- Read this file, then check the code before changing it.
- After edits, run `npx tsc --noEmit` and `npx vite build`.
- Deliver either the full project zip or just the changed files, and update this file's "Done" and "Left to do" sections.
