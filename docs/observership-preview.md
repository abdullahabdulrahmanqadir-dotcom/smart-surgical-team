# Surgical Observership private preview

The local preview uses a demo inbox, a supervisor fixture account, a disposable PostgreSQL database, and an optional scanner fixture that accepts only its generated demo CV. Production guest access uses email verification. CVs are PDF only; the pilot runs without an antivirus scanner. Supervisors sign in through the existing Supabase account system.

## Run locally

Install the project dependencies with `npm ci`. Run `node scripts/observership-preview.mjs` in one terminal. In the worktree, use these local values in the ignored `.env.local` file.

```dotenv
SST_OBSERVERSHIP_ENABLED=1
SST_OBSERVERSHIP_PREVIEW=1
SST_OBSERVERSHIP_GUEST_APPLY=1
SST_OBSERVERSHIP_PREVIEW_INBOX=http://127.0.0.1:4286/demo-inbox
SST_OBSERVERSHIP_SCANNER_URL=http://127.0.0.1:4286/scan
SST_OBSERVERSHIP_SCANNER_TOKEN=local-fixture
SUPABASE_URL=http://127.0.0.1:4286
SUPABASE_SERVICE_ROLE_KEY=local-preview-service
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:4286
NEXT_PUBLIC_SUPABASE_ANON_KEY=local-preview-anon
NEXT_PUBLIC_SITE_URL=http://localhost:4287
NEXT_PUBLIC_TURNSTILE_SITE_KEY=
```

On Windows, set `$env:SST_LOCAL_R2 = '1'` in a second terminal and run `npm run dev -- --port 4287 --strictPort`. Open [English overview](http://localhost:4287/en/observership) or [Arabic overview](http://localhost:4287/ar/observership).

| Preview | Entry point | Demo identity |
| --- | --- | --- |
| Guest applicant | [Application](http://localhost:4287/en/observership/apply) | `visitor@example.invalid` |
| Supervisor | [Admissions workspace](http://localhost:4287/en/observership/supervisor) | `supervisor@example.invalid` |

Enter an address ending in `@example.invalid` on the form and choose **Send verification link**, then **Open demo inbox**. Confirm the link in its new tab. The supervisor and legacy fixture account `applicant@example.invalid` use `Preview-only-2026!`. Use separate browser profiles for different roles. Download the demo CV from the fixture server at `/demo-cv.pdf`. Restart the fixture process to clear demo data.

Run `npm run test:observership` for isolated database checks. With both local servers running, run `node tests/observership-preview-flow.mjs --guest` to exercise the email-only HTTP workflow, including the PDF download and immediate certificate revocation.

For different ports, set `SST_OBSERVERSHIP_FIXTURE_PORT` and `SST_OBSERVERSHIP_SITE_PORT` for the fixture, update the loopback URLs in `.env.local`, and pass the same fixture port plus `SST_OBSERVERSHIP_ORIGIN` to the HTTP smoke tests.

## Prepare a staging environment

Apply the four observership migrations in filename order (`20261205120000`, `20261205130000`, `20261205140000`, `20261205150000`). Configure the preview Worker with that project's database and Auth credentials, a canonical staging origin, and the feature flags. Guest email confirmation needs Resend, Turnstile and the existing IP hashing secret. Use the expected sign-in callback URLs for the staging origin. Keep HTTP access restricted to reviewers during staging.

Add the program supervisor to `public.observership_supervisors` using their existing Auth account ID, with the name and title the certificate should carry. There is no per-application assignment: anyone listed sees every application, opens CVs, makes offers and signs certificates, and `supervisor_id` records who acted last. Set the agreed simultaneous placement capacity in `public.observership_settings.max_concurrent`.

Set `OBSERVERSHIP_TEAM_EMAIL` to the mailbox that should hear about every new application and every applicant response (accept, decline, withdraw). It falls back to `QUESTIONS_ALERT_EMAILS`, then `QUESTIONS_TEAM_EMAIL`. The alert carries the applicant's name, email, role, institution and country; the CV and written answers stay in the workspace. Issued certificates are kept, without their application, when an applicant deletes their account, so verification still answers.

CVs are PDF only (owner's decision, 2026-12-05). With no scanner configured, the upload route checks that the file is a complete PDF within 10 MB and refuses any that name JavaScript, launch actions, embedded files, rich media or XFA forms (`cv_unsafe`). That check reads raw bytes, so names hidden inside compressed object streams are not seen; staff therefore open CVs with **View CV**, which shows them in the browser's sandboxed PDF viewer rather than saving them for a desktop reader. Do not open applicant CVs in Acrobat or another desktop reader.

A private scanner is optional. Setting `SST_OBSERVERSHIP_SCANNER_URL` and `SST_OBSERVERSHIP_SCANNER_TOKEN` turns it on for every upload: the endpoint receives the file body and a bearer token and must return HTTP 200 with `{"clean":true}` only when the scan passes. Remove the two lines from `.env.local` to preview the pilot's no-scanner path. Enable Resend messages with `SST_OBSERVERSHIP_SEND_EMAIL=1` only when the intended recipients and delivery environment are configured.

Retention (approved 2026-12-05, stated in the privacy notice) runs automatically: `public.observership_purge()` runs daily at 02:17 UTC via pg_cron (migrations `20261205160000` and `20261205160100`). It deletes a CV 12 months after the final decision, a declined or withdrawn application 12 months after that decision, and a completed application after 5 years. Certificates stay verifiable with `application_id` set to null. It also deletes unattached uploads after 25 hours, expired guest sessions, used or expired links, guest addresses unused for 30 days and old rate-limit windows. CV files are deleted through the Storage API with pg_net, using the Vault secrets `observership_storage_url` and `observership_storage_key`; a document row goes only once its file is gone. Check a run with `select * from cron.job_run_details order by start_time desc limit 5;`.

For a manual run, use `node scripts/purge-observership-drafts.mjs` with the target project's service credentials to preview counts. Add `--apply` to clean unreferenced uploads older than 25 hours and orphaned uploads from deleted accounts. The command also clears expired access links and guest sessions. It leaves CVs attached to applications for the approved admissions retention policy.

Before public launch, the hospital must confirm visitor clearance and observer rules, and the team must approve the privacy notice, approved supervisors, capacity, and public verification details. Add the published overview to public navigation and search discovery at rollout.

## Pause and rollback

Set `SST_OBSERVERSHIP_GUEST_APPLY=0` to return new submissions to the account flow. Existing guest applicants retain email-link access to their application status. Sign out of guest access before submitting through a website account during rollback. A supervisor can pause incoming applications in the admissions workspace. The status page, current placements and certificate lookup keep working. If a release must be reverted after issuing awards, retain the private tables and a functioning certificate lookup.
