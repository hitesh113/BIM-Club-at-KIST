# College Club Management System

A responsive React + TypeScript application for the BIM Club at KIST College of Management. With Supabase configured, authentication and club records use live Supabase data. Without Supabase configuration, the local demo repository supplies sample data.

## Run locally

```sh
npm install
npm run dev
```

The `dev` script starts both Vite and the local API backend used by eSewa payments and BOD invitations. `npm run dev:all` remains available as an alias. If the command is not found, install the project dependencies with `npm install`, then run `npm run dev` again. Open the Vite URL printed in the terminal. Use `npm run build` to create a production build and `npm run lint` to run Oxlint.

## Supabase configuration

The official `@supabase/supabase-js` client is available from `src/lib/supabase.ts`. `.env.local` is intentionally ignored by Git so project credentials are not copied to every clone. It will therefore not appear in a partner's checkout.

After cloning the repository, each developer should create their own local environment file from the tracked template:

```powershell
Copy-Item .env.example .env.local
```

Then replace the placeholders in `.env.local` with the Supabase project URL and publishable key supplied by the project owner (Supabase Dashboard → **Project Settings → API**):

```env
VITE_SUPABASE_URL=https://<your-project-ref>.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=<your-supabase-publishable-key>
```

Restart the Vite dev server after adding or changing environment values. Without both values, Supabase authentication and live database operations are unavailable and the local demo repository is used. When Supabase is configured, errors are surfaced rather than replaced by mock database results. Keep `.env.local` out of version control; commit only `.env.example` with placeholders. Vite exposes `VITE_` variables in the browser bundle, so use only the Supabase publishable key here, never a secret or service-role key. Share project configuration through an approved private channel, not by committing the populated file. Apply the migration files in Supabase before using authenticated profile access or depending on live data.

Run `npm run test:supabase` to check project reachability. The temporary test sends an HTTP request to Supabase Auth's health endpoint and does not read or write database tables. A successful result confirms the endpoint responded; a 401/403 means the project is reachable but rejected the key, a 404 suggests the endpoint or project URL is incorrect, and a network or timeout error means the host could not be reached.

## eSewa event registration

Admins and BOD users can create free events or set a paid registration fee in NPR. Participants are redirected to eSewa (ePay v2) to pay for paid events; a seat is registered only after the backend validates eSewa's signed completion callback using the callback's `signed_field_names` order **and** confirms `status === COMPLETE` via eSewa's transaction status API. For sandbox testing, use `EPAYTEST` for both `VITE_ESEWA_MERCHANT_CODE` and `VITE_ESEWA_PRODUCT_CODE`. The payment API checks the signed-in member, reserves capacity, and confirms payment using a server-only Supabase service-role key. The browser never receives the merchant secret or service-role key.

```env
VITE_ESEWA_ENV=sandbox
VITE_ESEWA_MERCHANT_CODE=EPAYTEST
VITE_ESEWA_PRODUCT_CODE=EPAYTEST
VITE_ESEWA_SUCCESS_URL=http://localhost:5173/donations?payment=success
VITE_ESEWA_FAILURE_URL=http://localhost:5173/donations?payment=failed
ESEWA_MERCHANT_SECRET=replace-with-your-esewa-secret
ESEWA_API_PORT=3001
APP_BASE_URL=http://localhost:5173
SUPABASE_SERVICE_ROLE_KEY=replace-with-server-only-service-role-key
```

The eSewa server also reads `VITE_ESEWA_MERCHANT_CODE` and `VITE_ESEWA_PRODUCT_CODE` from the local environment unless `ESEWA_MERCHANT_CODE` or `ESEWA_PRODUCT_CODE` is set explicitly. Keep `SUPABASE_SERVICE_ROLE_KEY` and the eSewa secret only in the server environment; never expose them through a `VITE_` variable or commit populated values. Set `APP_BASE_URL` to the frontend's deployed HTTPS origin in production, and restart the backend after changing its environment. Paid-event success callbacks return to the root URL without query parameters because eSewa appends its signed `data` parameter; the backend identifies the event from the verified transaction. The callback signature is checked against eSewa's returned `signed_field_names` in the exact listed order.

Run the full local stack with `npm run dev` (or `npm run dev:all`) so the frontend, eSewa routes, and BOD invitation API are available together. Configure eSewa sandbox/live merchant credentials and apply `supabase/migrations/007_paid_event_registration.sql` after migrations `001` through `006` before creating or editing events. This migration adds the `is_paid` and `price` fields that the event editor saves, in addition to paid-registration support. For event payments, the backend constructs the success callback from `APP_BASE_URL`; the `VITE_ESEWA_SUCCESS_URL` and `VITE_ESEWA_FAILURE_URL` values do not override the paid-event callback.

## Authentication

Member registration and sign-in use Supabase email/password authentication. Registration requires a full name, email, and password; the client sends only the full name as user metadata. The existing Auth trigger in `001_initial_schema.sql` creates the associated `public.profiles` row with the `participant` role. No role is accepted from the signup form or user-editable metadata. The client loads the authenticated user's profile under the existing profile RLS policy and uses that database role to select the workspace. A `bod` profile also needs an active membership in the current academic year; its position permissions are loaded from Supabase and checked again by database policies. Participants see their own registrations, check-in QR codes, attendance, and points; authorized event staff can scan a QR only for an active event registration. Profile role updates are not permitted through the client API; assign initial administrators only through a trusted administrative path.

Enable the Email provider in Supabase Auth. The Supabase client persists and restores sessions and handles Auth callback URLs. If email confirmation is enabled in Supabase, a new user must follow the confirmation link before signing in; configure the Supabase Site URL and redirect URL allowlist for the local Vite origin and deployed app origin.

Google sign-in is also available on the sign-in and registration forms. Create or use a Google OAuth web client, add `https://okphwkwdxfvttprjylux.supabase.co/auth/v1/callback` under Google Cloud's authorized redirect URIs, then enable Google under Supabase Dashboard → **Authentication → Sign In / Providers → Google** and enter the OAuth client ID and secret. The project has already been tested: the local OAuth endpoint returns `Unsupported provider: provider is not enabled` until Google is enabled in Supabase.

In Supabase Dashboard → **Authentication → URL Configuration**, allow the local app URL `http://localhost:5174/**` and `http://localhost:5173/**`, plus the deployed app URL `https://<your-domain>/**` (use the actual Vite port/domain). The app returns OAuth users to `/?auth=google` on the current origin and opens their workspace after their profile is loaded. Keep the Google client secret in Supabase only; it is not a frontend environment variable.

## Workspace access

- **Admin:** members, events, attendance records, donations, files, reports, and activity log.
- **BOD:** one shared workspace. The active position and configurable permissions determine which existing members, events, registrations, attendance, finance, files, reports, notifications, and activity modules are available.
- **Participant:** event discovery and registration, QR check-in status, attendance history, contributions, notifications, and leaderboard.

Workspace roles come from `public.profiles.role`; there is no client-side role selector, and signup always creates participant access. With Supabase configured, club records are loaded from Supabase and refreshed through Realtime. Event registration/cancellation and staff attendance check-in use Supabase RPCs. Without Supabase configuration, the local demo repository supplies sample records and local UI behavior. Donations are records only and do not process payments.

The Admin workspace includes BOD Management for server-side email invitations, linking existing profiles, activating memberships, changing positions, managing academic years, and editing position permissions. Invitations use the Express API and require `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in the server environment; the service-role key must never use a `VITE_` prefix. Supabase's default SMTP has a low email-send limit, so configure custom SMTP in Supabase Auth settings before sending invitations to multiple members. If an invitation is rate-limited, no BOD position is assigned; retry after the limit resets or after configuring SMTP. The initial BOD migration creates the nine official 2083-84 positions as inactive, unlinked slots. An administrator must invite or link each account before it can access the BOD workspace.

## Current modules

- **Public event discovery:** The homepage highlights the three soonest upcoming events. The Events page lists all events matching the selected filters in chronological order.
- **QR-based attendance verification:** Participants receive an individual QR code for each active registration. BOD/Admin users can use the device camera to decode those codes through `html5-qrcode`; the server validates the active registration, blocks duplicate check-ins, records attendance, and updates the registration and points atomically.
- **Event management:** Admins and BOD members with `events.manage` can create and edit events; only admins can permanently delete events. Deleting an event also removes its registrations and attendance records through database cascades.
- **File management:** Staff uploads binary files to the private `club-private-files` Storage bucket and records metadata in `public.files`. Members can preview PDFs, images, text-based files, DOCX text, and XLSX worksheets in the site and download originals; other formats remain downloadable. BOD members with `documents.manage` can update or delete their own uploads; only admins can delete files uploaded by others.
- **Donations:** Participants can record pending NPR contributions. Admin-recorded donations are stored in the live ledger; this does not process payments.
- **Attendance, reports, and leaderboard:** Metrics and charts are derived from current Supabase records.
- **Notifications and activity log:** Notifications are filtered by Supabase RLS, track per-member read state, and refresh with live changes. Publishing an event sends a notification to club members. Activity entries are read from the database.

## Data boundary

Domain types are in `src/types.ts`, the empty no-data snapshot is in `src/mockData.ts`, and the `ClubRepository` implementations are in `src/services/clubRepository.ts`. The database boundary is organized around:

- `profiles/users`
- `events`
- `event_registrations`
- `attendance`
- `files`
- `donations`
- `notifications`
- `activity_logs`

Supabase errors are surfaced instead of being replaced by unrelated mock records. Camera permission and duplicate protection are validated again by the backend.

## Database setup and account administration

The app requires the Supabase schema, access policies, Storage buckets, and Realtime publication to be configured in the same project as the credentials in `.env.local`. Apply the SQL files from the Supabase Dashboard's **SQL Editor**, in this order:

1. `supabase/migrations/001_initial_schema.sql` creates the profiles and events tables. If this migration has already run, do not rerun it.
2. `supabase/migrations/002_complete_club_schema.sql` adds registrations, attendance, files and private file Storage policies, donations, notifications, activity logs, board memberships, and points.
3. `supabase/migrations/003_registered_attendance.sql` adds the atomic, registration-validated attendance check-in operation.
4. `supabase/migrations/004_member_profiles_realtime_notifications.sql` adds private profile-photo Storage and Realtime support for notifications.
5. `supabase/migrations/005_realtime_club_data.sql` enables Realtime for the remaining club data tables.
6. `supabase/migrations/006_fix_club_file_storage_reads.sql` fixes the private-file read policy so it compares file metadata with the Storage object's full key, and restricts file deletion policies to administrators. Apply this migration on existing projects to ensure files can be previewed, downloaded, and deleted by admins only.
7. `supabase/migrations/007_paid_event_registration.sql` adds paid event prices, payment intents, and server-confirmed eSewa registrations. Apply it before using the paid-event fields in the event editor.
8. `supabase/migrations/008_bod_position_permissions.sql` adds academic-year memberships, the configurable position-permission matrix, the initial inactive 2083-84 committee slots, BOD-specific RLS checks, and secure assignment functions. Apply this migration after `001` through `007`; do not rerun migrations already applied.

For an existing installation, first identify which migrations have already been applied and run only the unapplied migrations, preserving this order. Review each SQL file and confirm the Dashboard is connected to the intended project before running it. The migrations do not populate demo records; existing event rows are preserved, and new members are created as `participant` profiles by the Supabase Auth trigger when they sign up. Configure the app's Supabase URL and publishable key as described above.

### Granting Hitesh admin access and removing Maya

Client-side role changes are not allowed. To perform the requested account change, first ensure both accounts have signed up so their profiles exist, then open `supabase/queries/promote_hitesh_remove_maya.sql` in the SQL Editor. **Before executing it, verify that the query's name-prefix matches identify the intended accounts.** It requires exactly one profile whose name begins with `Hitesh` and one beginning with `Maya`; it does not identify users by email. If either match is absent or ambiguous, the transaction fails without applying the changes.

The query promotes Hitesh's profile to `admin`, then deletes Maya's Auth account and profile-linked records. Profile-dependent member data is removed through database cascades; authored attendance, donations, board membership, activity, and notifications are handled explicitly. It refuses to proceed while Maya still owns uploaded club files or a profile photo, since those objects must first be removed or transferred in the relevant private Supabase Storage bucket. Confirm the target project, matched profiles, and any needed Storage cleanup before running the query. Do not put a Supabase service-role key in the frontend or commit secrets.