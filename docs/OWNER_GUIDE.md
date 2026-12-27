# ASEC owner guide: configure, test, deploy, operate and recover

Use this guide to configure, test, deploy, operate and recover ASEC. The physical checklist records the verification still required.

Requirements remain governed by [SRS.md](SRS.md). Accepted decisions are in [DECISIONS.md](DECISIONS.md); current limitations are in [KNOWN_GAPS.md](KNOWN_GAPS.md); managed deployment details are in [DEPLOYMENT.md](DEPLOYMENT.md); recovery procedures are in [DATABASE.md](DATABASE.md); operations are in [OPERATIONS.md](OPERATIONS.md); Android build and signing are in [RELEASE.md](RELEASE.md); test commands are in [TESTING.md](TESTING.md).

## 1. Authority, safety and scope

- Governing rule: **AI interprets and proposes; the backend validates and owns authoritative state; authorized humans establish authority.**
- The backend is the sole authority for authorization, proposals, tasks, task state, history, notifications and device registration. AI functions are stateless request/response helpers that never write to the database. The Android app uses the backend for all ASEC data and operations. Its platform SDKs handle Google sign-in and push; the backend handles Discord OAuth and interactions.
- Human review is required before a proposal becomes a task. A reaction or silence is never acceptance. In managed profiles `[modules].ai = false`; do not start an AI worker. Voice, incident/emergency management and other Post-MVP features are not part of the MVP.
- Never read a secret value aloud, paste it into a chat or prompt, write it into a report, commit it, or include it in a screenshot, test fixture or log. This includes `.env`, `secrets.env`, signing passwords, service-account JSON, Firebase Admin credentials, Discord tokens, bot tokens and real roster or message contents. Reports may name keys and file paths only.
- Keep `D:\ASEC` for source and `D:\ASEC-Local` for profiles, credentials, databases, backups, logs and real rosters. Both the profiles and all operational data stay outside Git. Never commit credentials, roster files, databases, backups, exports or signing material.
- Use only synthetic `fake-*` identities for rehearsal. The backend masks phone numbers, email addresses, government-ID-like numbers and institute roll numbers before every AI call (NFR-SEC-04, EIR-03), and masks roll numbers as an extra safeguard; that does not make raw rosters or source content public.
- The MVP deployment runs one active festival edition with an independent database, backups, logs and profile. Staging is **optional** and is documented only in the separate [optional staging appendix](#appendix-optional-staging). Never share a live database between editions or restore one edition's database over another.
- Production safety guards refuse unsafe operations. Destructive production actions require explicit selection and, in the wrapper, `-AllowProduction`; never bypass these guards.

### 1.1 Sanitized readiness snapshot (2026-12-27)

The snapshot combines sanitized managed diagnostics and public profile/file checks. It contains no credential values.

| Area | Status | Evidence or condition |
|---|---|---|
| Source baseline | Prepared on top of `5a9f411` | Final-slice changes include the Admin-only volunteer-removal CLI, its tests, corrected configuration examples and this guide. Commit only after review and a green check suite; never force-push. |
| Synthetic testing profile | Ready for rehearsal | Managed `doctor` reported 15 passed, 0 failed for `D:\ASEC-Local\testing\deployment.toml`; edition `asec-testing-c4d36b504fd1a5bc`, database present/current and identity matched, simulated delivery, dev login enabled, no Firebase or Discord. |
| Production profile `fest2027` | Blocked on credentials/selection | Managed `doctor` failed because the Firebase service-account file does not exist. The public Android export passed with the configured HTTPS URL and `google-services.json`. Discord is disabled and the privacy notice and retention end date need owner input; the configured database file is absent and festival database selection remains an owner decision. |
| Optional staging profile | Blocked, optional | Managed `doctor` failed because `[backend].public_url is required in staging`; staging Firebase project/web client IDs and both Firebase files are also missing. |
| Builds | Source build evidence exists | Earlier recorded APK builds and SHA-256 values are in [RELEASE.md](RELEASE.md). Physical-device, live-provider, hostname/HTTPS and signing-drill checks remain pending until actually performed. |
| Physical/live checks | Pending | Android, Firebase/Google sign-in, FCM delivery, optional Discord, campus networking, production hostname/TLS, Windows service ACLs and Linux systemd checks require the checklist in section 3. |

### 1.2 Missing credentials and exact owner actions

1. **Production Firebase server credential (required for production validation and FCM):** obtain an approved service-account JSON key for a service account in the same Firebase project as the existing production `google-services.json`, with permission to send FCM messages. Place it at the profile's `[firebase].service_account` path (normally `D:\ASEC-Local\deployments\fest2027\firebase\service-account.json`), outside Git, readable only by the owner/operator and service account. Validate with `doctor` (command legend in section 8). Do not paste the JSON anywhere.
2. **Actual festival database decision (required before real festival traffic):** confirm whether an existing festival database or legacy data must be preserved. If yes, keep it untouched and follow [DATABASE.md](DATABASE.md) to validate/adopt or migrate it with a verified backup. If no, initialize the new festival database after the acceptance rehearsal. Never point the final profile at an unverified copy or overwrite existing data.
3. **Public HTTPS host (required for deployed sign-in and delivery):** configure DNS, a valid TLS certificate and reverse proxy for the production hostname, forwarding to the profile's loopback listener (`127.0.0.1:8765` by default). Verify `https://<hostname>/readyz` from a phone network. Follow section 6 for proxy setup.
4. **Privacy notice and retention (required where applicable):** the shipped privacy notice is a placeholder. Have the owner/legal reviewer approve the notice text and version, place it outside Git, configure `[policy].privacy_notice_version` and `privacy_notice_file` as a pair, and set `[policy].retention_months` and `festival_end_date` to the approved values. Production API startup refuses a notice containing the `LEGAL REVIEW REQUIRED` marker. Consent withdrawal has no supported workflow; see [KNOWN_GAPS.md](KNOWN_GAPS.md).
5. **Discord (optional; currently disabled):** enable only if required. In the Discord Developer Portal create/confirm the application, bot, OAuth2 redirect (`https://<hostname>/auth/discord/callback`) and interactions endpoint (`https://<hostname>/discord/interactions`). Set `[discord].enabled = true` with `guild_id`, `client_id`, `public_key`; put `DISCORD_BOT_TOKEN` and `DISCORD_CLIENT_SECRET` in sibling `secrets.env`; register the guild command (`scripts/register_discord_commands.py --profile <profile>`). Keep tokens out of Discord test reports.
6. **Android signing and phones (required for physical acceptance):** preserve the existing production keystore and its Gradle user properties (or `ASEC_RELEASE_*` environment variables), build the signed release APK, and have designated Android phones (API 24+) available for the single-phone synthetic rehearsal, a second-phone dry run and campus field testing. Never generate a new production key without recording the signing-rotation consequences in section 4.6.
7. **Optional staging only:** supply a separate Firebase project, staging HTTPS hostname, `[backend].public_url`, `firebase.*` values and both Firebase files, plus the persistent staging signer. Do not do this if staging is not being used.
8. **Release-freeze contacts and evidence:** complete the owner-run checklist and contact fields in [RELEASE.md](RELEASE.md) before the event.

### 1.3 Acceptance isolation rules

- The acceptance deployment uses a dedicated profile directory (`fest2027-acceptance`) with its own database, backups, logs, roster files and archive. It may use the same public HTTPS hostname, production package (`com.asec.app`), production signing identity and production Firebase project as the final deployment, and it may reference the production Firebase files read-only (`../fest2027/firebase/...`) or use protected copies. It must not share the final festival database or operational directories.
- Run only one API/delivery service for a public hostname at a time. Do not start the acceptance API while the final festival API is serving that hostname.
- Acceptance sessions, device registrations, pending deliveries, test tasks, test roster edits and test records must never leak into actual festival operations. Keep them in the acceptance database, stop acceptance services, back up/archive acceptance data separately, and never import or copy the acceptance database into the final festival database.
- The final festival database is initialized or selected separately and receives the real roster and verticals. Sign acceptance users out before stopping their API, then clear ASEC app storage and outstanding notifications on reused phones. Sign in again only after festival readiness. Revoke the acceptance Discord guild installation or disable its acceptance endpoint if dedicated; register and verify the intended festival guild separately if Discord is enabled.

Continue to section 2 for the approved primary workflow and section 3 for the physical checklists.

## 2. Approved primary workflow

Follow this order. Staging is optional and is not part of the primary path. The short version is: configure the synthetic environment, test on one phone, configure the actual deployment environment, prepare an isolated acceptance database and authorized roster, install the signed production APK, test real Firebase/Google/Discord, perform campus field testing with the deployment APK, stop acceptance, back up/archive acceptance data, then select/initialize the actual festival database, import the actual roster and start the festival deployment.

Unless a command says otherwise, run PowerShell from `D:\ASEC`:

```powershell
Set-Location D:\ASEC
$asec = '.\deploy\windows\Invoke-Asec.ps1'
$python = 'D:\ASEC\.venv\Scripts\python.exe'
$localRoot = 'D:\ASEC-Local'
$acceptance = Join-Path $localRoot 'deployments\fest2027-acceptance'
$festival = Join-Path $localRoot 'deployments\fest2027'
```

### Step 1 — Configure and verify the synthetic environment

Install the repository's Python and Android toolchain using [README.md](../README.md) and [RELEASE.md](RELEASE.md). Run `npm --prefix app ci` using the committed lockfile. Set the Android SDK location in the shell and check USB tooling before the phone rehearsal.

The build commands show `-Offline` for a prepared Gradle cache. On a fresh laptop, omit that switch so Gradle can fetch the pinned build dependencies.

The existing testing profile `D:\ASEC-Local\testing` is already valid. On a fresh machine, create it with `& $asec -Environment testing -Action Initialize` (this calls `test-setup`), then verify it. Never put real credentials or real people in the testing profile; it has no Firebase and uses simulated delivery.

```powershell
& $asec -Environment testing -Action Health
& $asec -Environment testing -Action DatabaseStatus
& $asec -Environment testing -Action Validate
```

`Health`/`Validate` run managed `doctor`; `DatabaseStatus` must show the synthetic edition, testing environment, current schema and present database. Do not start an AI worker. Run the automated checks in section 5.1 at least once before relying on this guide.

### Step 2 — Single-phone synthetic testing

Connect one Android phone with authorized USB debugging. The synthetic package is `com.asec.app.debug` and can coexist with staging/production builds. Start the loopback backend and simulated delivery, build/install the synthetic debug APK and run Metro in a separate terminal.

```powershell
& $asec -Environment testing -Action Start -AdbReverse
& $asec -Environment testing -Action Build -ShortPath -Offline -Abi arm64-v8a
& $asec -Environment testing -Action Install -Serial <phone-serial>
# In a separate terminal, keep Metro running:
& $asec -Environment testing -Action Metro
```

Perform the full synthetic rehearsal in [TESTING.md](TESTING.md) (synthetic sign-in, FC → Head → AH → Volunteer task flow, approvals and escalation, team directory, dialer check without placing a call, notifications/inbox, foreground/background behavior where applicable). Because the synthetic build uses `http://localhost:8765` over ADB reverse and simulated notifications, FCM and real Google sign-in are not proven here.

When finished, stop Metro with Ctrl+C, then stop services and remove USB forwarding:

```powershell
& $asec -Environment testing -Action Stop -AdbReverse
& $asec -Environment testing -Action DatabaseStatus
```

Reset is only for the synthetic testing environment, uses the exact edition confirmation, and requires rebuilding/refreshing the Android export afterward:

```powershell
$edition = Read-Host 'Enter the verified synthetic edition ID'
& $asec -Environment testing -Action Reset -ConfirmEdition $edition
```

### Step 3 — Configure the actual deployment environment

Edit `D:\ASEC-Local\deployments\fest2027\deployment.toml` and its sibling `secrets.env` using section 8. Do not modify the existing external signing key, and do not put secrets in `deployment.toml`, source, logs or this document.

Minimum production profile outcome:

- `[festival]`: `id = "fest2027"` (must match the directory name), approved `name`, `environment = "production"`, valid IANA `timezone`, institute `allowed_email_domain`.
- `[backend]`: keep `host = "127.0.0.1"` and `port = 8765` behind the reverse proxy; `public_url` is the approved `https://<hostname>`; `allow_non_loopback` omitted/false.
- `[database]`: private edition paths such as `path = "data/asec.db"` and `backup_directory = "backups"`.
- `[logging]`: private `directory = "logs"`, approved level (`INFO` by default).
- `[firebase]`: `project_id` and `google_web_client_id` matching the production `google-services.json`, `client_config = "firebase/google-services.json"`, and `service_account = "firebase/service-account.json"` for the matching server credential recovered/approved per section 1.2.
- `[modules]`: `notifications = "fcm"`, `dev_login = false`, `ai = false`.
- `[discord]`: leave `enabled = false` unless it is needed and all Discord values/credentials are supplied.
- `[policy]`: set actual proxy CIDRs if applicable, approved `retention_months`, `festival_end_date`, and the reviewed privacy-notice pair.

Put only the four allowed keys in `secrets.env` (normally `API_RATE_LIMIT_HMAC_KEY`, plus Discord credentials only if Discord is enabled). Restrict profile, secrets, Firebase files and data directories to the owner/operator and service account. Validate the profile and secret as far as possible now:

```powershell
& $python -m backend --profile "$festival\deployment.toml" doctor
```

Before database initialization, `doctor` may still report the missing database in step 10, but all profile, Firebase-file, secret and dependency checks must be resolving. Do not initialize the final festival database yet; acceptance comes first.

#### Prepare Firebase and Google sign-in

1. In the existing Firebase project, open **Project settings → General → Your apps** and select the Android registration for `com.asec.app`. Use the existing signed APK to obtain its public certificate fingerprints with `apksigner verify --print-certs <apk>`. Register its SHA-1 and SHA-256 in Firebase. Under **Authentication → Sign-in method**, enable **Google**, select the approved project support email and save. Download a fresh `google-services.json` to the protected profile's `firebase` folder, and set `google_web_client_id` to the Web OAuth client for that project and package. The Firebase configuration export and the project must agree. [Firebase Google sign-in setup](https://firebase.google.com/docs/auth/android/google-signin)
2. Confirm the **Firebase Cloud Messaging API** is enabled in the same Google Cloud project. Have the project owner use an approved service account with FCM send permission. Generate or obtain its private JSON key through the approved Google Cloud service-account workflow and save it directly as the profile's `firebase/service-account.json`. Restrict file access to the service/operator accounts. Set `[firebase].service_account` to that file and run `doctor`. This validates local binding. Creating an ASEC task and receiving a push in Step 6 verifies the live permission. [FCM HTTP v1 credentials](https://firebase.google.com/docs/cloud-messaging/send/v1-api)
3. Use the institute domain in `[festival].allowed_email_domain` and add each consenting participant to the acceptance roster using the roll number derived from their verified institute address. If Google OAuth access is restricted to designated testers, have the OAuth administrator allow those accounts before installing.

#### Prepare Discord for acceptance

1. Create a private Discord server and a test text channel. Turn on Discord Developer Mode, copy the server ID, and invite only the authorized acceptance users. Use a dedicated Discord application for that private guild if the festival application is already in use. The Discord application can differ between acceptance and festival while the Android app, hostname and Firebase project are shared.
2. In the Discord Developer Portal, obtain **Application ID** and **Public Key** from **General Information**, the bot token from **Bot**, and the client secret from **OAuth2**. Add exactly `https://<hostname>/auth/discord/callback` to OAuth2 Redirects. Configure a Guild Install with the `bot` and `applications.commands` scopes, install it into the private server as its administrator and enable app-command use in the private channel for the test roles. Limit permissions to the intended channels. [Discord bot setup](https://docs.discord.com/developers/bots/overview) · [Discord OAuth](https://docs.discord.com/developers/topics/oauth2)
3. On the **acceptance** profile set `[discord].enabled = true`, `guild_id`, `client_id` and `public_key`. Use the matching `DISCORD_BOT_TOKEN` and `DISCORD_CLIENT_SECRET` in its protected sibling `secrets.env`. Give the laptop's AH a linked Discord ID via the acceptance roster or Google OAuth onboarding. Use only the private guild at this stage.
4. After the acceptance API is reachable over HTTPS in Step 5, put `https://<hostname>/discord/interactions` in **General Information → Interactions Endpoint URL**, then save. Discord checks the endpoint with a signed ping. Run the guild registration command after the acceptance verticals are loaded. [Discord interaction setup](https://docs.discord.com/developers/interactions/overview)

```powershell
& $python scripts/register_discord_commands.py --profile "$acceptance\deployment.toml"
```

### Step 4 — Prepare the isolated acceptance database and authorized roster

The acceptance edition uses `fest2027-acceptance`, environment `production`, the same public HTTPS hostname, production package `com.asec.app`, production signing identity and the same production Firebase project. It has its own database, backups, logs, roster and archive. Because both profiles are production profiles in the same managed root, sharing the production Firebase project is allowed; staging and production may not share a project.

Create the scaffold (first `Initialize` when the profile is absent only scaffolds and returns):

```powershell
& $asec -Environment production -Edition fest2027-acceptance -Action Initialize -AllowProduction
```

Edit `$acceptance\deployment.toml` and `$acceptance\secrets.env`. Use `[festival].id = "fest2027-acceptance"`, `environment = "production"`, the same `public_url`, the same Firebase `project_id`/`google_web_client_id`, and point `client_config`/`service_account` at protected production files (`../fest2027/firebase/...`) or protected copies under `$acceptance\firebase\`. Use acceptance-only `database.path`, `backup_directory`, `logging.directory`, and a distinct `API_RATE_LIMIT_HMAC_KEY`. Keep `dev_login = false`, `ai = false`, `notifications = "fcm"` and the approved policy fields.

Run `Initialize` again to initialize the acceptance database, then validate:

```powershell
& $asec -Environment production -Edition fest2027-acceptance -Action Initialize -AllowProduction
& $asec -Environment production -Edition fest2027-acceptance -Action DatabaseStatus
& $asec -Environment production -Edition fest2027-acceptance -Action Health
```

Stage the verticals CSV (`id,name`) and the roster CSV (`roll_number,name,discord_user_id,phone,role,reports_to_roll_number,verticals,active`) under `$acceptance\roster\`, using only authorized consenting acceptance participants. Check CSV syntax before importing. Standalone roster validation without a database cannot verify target vertical IDs. The wrapper validates and loads verticals first, then checks the roster against the database before committing the roster. Correct a failed roster check and rerun the import without `-Verticals` if the verticals are already present.

```powershell
& $python -m backend roster-check "$acceptance\roster\roster.csv"
& $asec -Environment production -Edition fest2027-acceptance -Action RosterImport -Roster "$acceptance\roster\roster.csv" -Verticals "$acceptance\roster\verticals.csv" -AllowProduction
```

Keep acceptance rosters and their backups private. If acceptance is reused, reset/recreate it only with the owner's explicit approval and never mutate the final festival database.

### Step 5 — Prepare and install the owner-signed deployment APK

The production build reads signing material from the external Gradle user properties (`asecReleaseStoreFile`, `asecReleaseStorePassword`, `asecReleaseKeyAlias`, `asecReleaseKeyPassword`) or their `ASEC_RELEASE_*` environment overrides. Keep the keystore outside the repository. The wrapper exports fresh public settings from the selected profile before Gradle runs; do not edit `config.generated.ts` by hand.

Build the signed production APK from the acceptance profile. Because release exports do not embed the festival edition, this same APK can be reused for `fest2027` if URL, Firebase project, package and signing identity do not change; otherwise rebuild from the final profile after the switch.

```powershell
& $asec -Environment production -Edition fest2027-acceptance -Action Build -ShortPath -Offline
Get-FileHash -Algorithm SHA256 -LiteralPath "$acceptance\artifacts\asec-production.apk"
```

Verify the APK before distributing or installing it, using the commands in [RELEASE.md](RELEASE.md): `apksigner verify --print-certs`, `aapt2 dump badging` (package `com.asec.app`, version from `app\android\release-version.properties`), manifest checks (no debug/cleartext overlay, `usesCleartextTraffic=false`, no `CALL_PHONE`, JavaScript bundle present) and a secret scan of ZIP entries. Record package, signer SHA-256, version code/name and APK SHA-256. Install on the test phone(s) with `-Serial` when multiple devices are attached:

```powershell
& $asec -Environment production -Edition fest2027-acceptance -Action Install -Serial <phone-serial>
```

Start the acceptance API and delivery only when the public hostname's reverse proxy is forwarding to this edition's listener (`127.0.0.1:8765` by default), and ensure the final festival services are not running at the same time:

```powershell
& $asec -Environment production -Edition fest2027-acceptance -Action Start -AllowProduction
Invoke-WebRequest 'https://<hostname>/readyz'
```

Start and stop with the same wrapper edition. `Start` checks local readiness. Verify the routed HTTPS endpoint from a separate network, then save the Discord interaction endpoint and register `/task` using the commands above.

### Step 6 — Test real Firebase, Google auth and Discord on the acceptance deployment

Use one Android phone with Google Play services and a laptop with Discord open. Prepare three consenting acceptance identities in a single vertical: an AH who will link Discord and operate it from the laptop and two volunteers (A and B) with distinct rosters, Google accounts and linked Discord accounts. Use purpose-labelled test descriptions with no real festival details.

1. On the phone, open the production APK, sign in with the AH's Google account and accept the approved notice if shown. Use **Connect Discord** during onboarding, or **Connect Discord** in the profile card on Home if already onboarded and unlinked. Approve the OAuth prompt in the browser, return to ASEC and confirm the linked Discord identity. Complete phone onboarding where required. Repeat linking for A and B by switching Google accounts on the same phone. Check which Discord user is active in the browser before consenting. For at least one identity, leave the Discord ID blank in the acceptance roster so the test exercises OAuth linking. Verify a non-rostered institute account is rejected and that rerunning OAuth with a Discord identity linked to another person is refused.
2. Keep the AH signed into Discord on the laptop. From the private test channel, submit `/task` with a unique `description`, A's Discord mention in `assignees`, and the test vertical if prompted. Omit `people` for explicit assignment. Confirm Discord reports success and exactly one assigned task appears when A refreshes. Try the command as a volunteer and confirm refusal. Also check the Discord browser consent/callback path with the deployed hostname. The managed stack tests linking and slash commands. The ordinary chat-ingestion and AI pipelines remain dormant.
3. Grant ASEC Android notification permission and keep A signed in. Create a fresh task for A from the laptop while ASEC is **open**. Check the foreground handling and inbox. Press Home and create a different task while ASEC is **backgrounded**. Check the system notification and tap it to open the intended task. Lock the phone with an active network and create a third task. Check the lock-screen notification according to Android's privacy settings, then unlock and verify its destination. Avoid Android **Force stop** in the background and lock tests. Record the task marker, send and receive times, and whether the app inbox or system notification appeared in each state.
4. Sign A out using ASEC's **Sign out** while connected. Sign B in on the same phone, allow push if prompted, and clear old notifications from the Android shade before creating new tasks. From the laptop send separate tasks to A and B. B should receive only B's new push and see only B's tasks and inbox. Switch back to A and repeat in the opposite direction. If a push arrives during switching, confirm opening it cannot reveal the previous account's task.
5. With A signed in, disable Wi-Fi and mobile data. Create a task from Discord on the laptop and attempt a task action on the phone. Compare with server state after reconnecting. Confirm the app shows failure for an unconfirmed action, refreshes the current state, and shows one saved result after retry where appropriate. Repeat across Wi-Fi and cellular during campus testing.
6. Close and reopen ASEC and confirm session restore, inbox, task state and new push delivery. To test delivery recovery on the host, stop the delivery process while keeping the API up, create a task and verify it appears in the inbox, then restart delivery against the same profile and confirm it is delivered. Restart API and delivery with the Windows wrapper (Step 5 and Step 8), recheck local and HTTPS readiness, and confirm task state and a subsequent push. For individual foreground processes use the two-terminal commands in section 4.1. Record failures and recovery evidence with account aliases and task markers.

### Step 7 — Campus field testing with the deployment APK

Keep the acceptance deployment running behind the public HTTPS hostname and test the owner-signed `com.asec.app` APK on real phones over campus Wi-Fi and cellular data, without USB, Metro or ADB reverse. Follow the campus field scenarios in [TESTING.md](TESTING.md):

- Verify Google sign-in for a recognized and an unrecognized institute account, app restart/session restore and the exact installed label/package.
- Exercise FC → Head → AH → Volunteer assignment/delegation, cross-vertical approvals with competing decisions, FCO explicit authority, history/audit views and dashboards each role is allowed to see.
- Receive real notifications foregrounded, backgrounded and on the lock screen; check permission, delayed delivery, tap navigation, device restart and the in-app inbox. Record each handset model and Android version.
- Repeat with airplane mode, Wi-Fi-to-cellular handover and a slow request; interrupt a write, reconnect, refresh current backend state, retry where offered and confirm one server-side result.
- Restart the acceptance API and delivery services while idle, then confirm saved state, pending delivery and subsequent requests. Verify why a failed or malformed response is never displayed as success, and confirm the native dialer opens without placing a call.
- Use a second Android phone for the dry run using the same SHA-256-verified APK, and confirm both phones work as independent users. The second-phone dry run and the physical-provider checks belong in the freeze record.

### Step 8 — Stop acceptance services

Sign acceptance users out while the API is still available. Clear ASEC storage and dismiss acceptance notifications on any phone that will join festival operations.

Before touching the final festival deployment, stop all acceptance processes that use the acceptance database or public hostname. Also stop any scheduled task/systemd service that points at `fest2027-acceptance` and ensure the reverse proxy/port is not left routing to it.

```powershell
& $asec -Environment production -Edition fest2027-acceptance -Action Stop
& $asec -Environment production -Edition fest2027-acceptance -Action DatabaseStatus
```

Verify no acceptance process is running and no API is listening on its configured port. Do not start the festival deployment until acceptance is fully stopped and archived.

### Step 9 — Back up and archive acceptance data separately

With acceptance services stopped, back up the selected database. Record the exact backup file printed by the CLI and run the read-only integrity and foreign-key checks in [DATABASE.md](DATABASE.md#backup-validation-and-export). Copy the verified backup and its manifest into a new restricted archive directory. Hash the source and archived file and confirm they match.

~~~powershell
& $asec -Environment production -Edition fest2027-acceptance -Action Backup
$backupFile = Read-Host 'Enter the exact verified acceptance backup path from the backup command'
$archive = Join-Path $acceptance ('archive/' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
New-Item -ItemType Directory -Path $archive -ErrorAction Stop | Out-Null
Copy-Item -LiteralPath $backupFile -Destination $archive -ErrorAction Stop
Copy-Item -LiteralPath (Join-Path (Split-Path $backupFile) 'manifest.json') -Destination $archive -ErrorAction Stop
$archiveFile = Join-Path $archive (Split-Path $backupFile -Leaf)
if ((Get-FileHash -LiteralPath $backupFile).Hash -ne (Get-FileHash -LiteralPath $archiveFile).Hash) {
    throw 'Acceptance archive checksum mismatch.'
}
Get-FileHash -LiteralPath $archiveFile -Algorithm SHA256
~~~

Keep acceptance sessions, device registrations, pending deliveries, test tasks and roster changes inside the acceptance archive. Do not restore, import, copy or merge acceptance data into the final festival database. If the owner later removes acceptance state, do so only after confirming the archive and never with a wildcard or destructive command against festival data.

### Step 10 — Safely select and initialize the actual festival database

Confirm the final profile `D:\ASEC-Local\deployments\fest2027\deployment.toml` has `[festival].id = "fest2027"`, `environment = "production"`, approved profile settings, matching production Firebase files/service account, valid `secrets.env`, and the intended `[database].path` under the festival deployment directory.

Choose exactly one path:

- **Fresh festival database:** ensure the database path does not contain data that must be preserved. Remove no existing data first; if a file is already there, stop and resolve whether it is a real festival database. For a confirmed fresh path run initialization (the profile already exists, so `Initialize` runs `db-init`):

```powershell
& $asec -Environment production -Edition fest2027 -Action Initialize -AllowProduction
& $asec -Environment production -Edition fest2027 -Action DatabaseStatus
& $asec -Environment production -Edition fest2027 -Action Health
```

- **Existing actual festival database:** stop all processes using it, preserve a verified backup, and follow [DATABASE.md](DATABASE.md). If it is a managed edition database, point `[database].path` at it only after confirming edition/provenance/identity, or use the documented upgrade/migration path with a verified backup. If it is an unidentified standalone/legacy database, follow the guarded adoption/upgrade procedure (`db-init --adopt-legacy` only with owner confirmation and backup). If legacy festival tasks exist, follow "Upgrade a database with legacy festival tasks", verify counts/history/notifications and keep pre-upgrade backups. Never initialize over, overwrite or discard existing live data.

In all cases `DatabaseStatus` must show the intended festival edition, production environment, current schema and matching database identity before proceeding. Do not import the acceptance backup.

### Step 11 — Import the actual festival roster

Stage the real approved `verticals.csv` and `roster.csv` under `$festival\roster\` with restricted permissions, using the headers and role membership rules in [DATABASE.md](DATABASE.md). This is the one-time seed of the fresh festival database; keep it private and out of Git. Run the checks and guarded import:

```powershell
& $python -m backend roster-check "$festival\roster\roster.csv"
& $asec -Environment production -Edition fest2027 -Action RosterImport -Roster "$festival\roster\roster.csv" -Verticals "$festival\roster\verticals.csv" -AllowProduction
& $asec -Environment production -Edition fest2027 -Action Health
```

The wrapper checks the database, validates/commits verticals, re-checks the roster and imports it. Review count-only/error output; do not paste roster rows into reports. If the final profile needs corrections before import, fix the profile and re-run `Health`; after import, use audited roster correction/removal commands (section 4.4), not a database reset.

### Step 12 — Start the festival deployment

Confirm the reverse proxy forwards the public HTTPS hostname to `127.0.0.1:8765` (the festival profile listener), acceptance remains stopped, and the deployment APK matches the production signing certificate and current version. Start the API and delivery from the festival profile, then verify readiness, real sign-in and a notification end to end:

```powershell
& $asec -Environment production -Action Start -AllowProduction
Invoke-WebRequest 'https://<hostname>/readyz'
```

`Start` runs `doctor`, launches `serve-api` and `deliver` from the same profile, and checks the local `/readyz`. Then confirm `https://<hostname>/readyz` from an external/mobile network, sign in on a phone, create/complete a harmless verified test or organizer-approved setup step, and confirm notification delivery/inbox. Phones register fresh against the final festival database; they do not carry acceptance sessions. Record the edition, hostname, service state, backup schedule and responsible operator in the deployment record. Use the backup procedure in section 4.5 and keep the acceptance archive separately.

If you must transition from another production edition later, follow [OPERATIONS.md](OPERATIONS.md): validate the destination, stop the old configuration, and use the wrapper's Switch path (or the service manager equivalents) only after confirming the replacement profile and preserving the previous edition's profile/data/backups. Never run two editions against the same public hostname or database.

## 3. Physical and laptop acceptance checklist

Every row starts `PENDING` until the owner/operator actually performs it and records sanitized evidence (date, device/OS model, command output summary, result). Never record secret values, raw roster rows or message contents. A `FAIL` or unresolved `PENDING` blocks release-freeze sign-off in [RELEASE.md](RELEASE.md).

| Area | Check on the real laptop/phones | Evidence to record | Status |
|---|---|---|---|
| Build machine | Node 24, Java 17, Android SDK platform 37, build-tools 37.0.0, NDK 27.1.12297006 and Gradle wrapper work with `npm --prefix app ci`; `ASEC_ANDROID_CONFIG` is exported by the wrapper; signing store exists outside the repo. | Tool versions, build command/result, APK path and SHA-256. | PENDING |
| Signed APK | `apksigner verify --print-certs` matches the production certificate pin; `aapt2 dump badging` shows `com.asec.app`/version; manifest has `usesCleartextTraffic=false`, no debuggable overlay, no `CALL_PHONE`; bundle present; ZIP secret scan clean. | Package, version code/name, signer SHA-256, APK SHA-256, manifest result. | PENDING |
| Private test server | Acceptance profile validates with `doctor`, its database identity matches, and only the acceptance API/delivery is running for the test hostname. | Edition ID, profile path, `doctor`/`db-status` result. | PENDING |
| HTTPS backend | Public hostname resolves, certificate is valid, Caddy/reverse proxy terminates TLS with HSTS, forwards to `127.0.0.1:8765`, and `https://<hostname>/readyz` succeeds from a phone network. | Hostname, certificate issuer/expiry summary, `/readyz` status/time, proxy config check. | PENDING |
| API/delivery startup | Wrapper `Start -AllowProduction` (or service manager) starts both processes from the same profile; local and external readiness pass; logs show no startup errors. | Start/stop commands, readiness output, log names (no secret values). | PENDING |
| Firebase service account | `[firebase].service_account` points to the approved protected JSON whose `project_id` matches the profile and `google-services.json`; `doctor` passes; delivery can send FCM. | Profile project ID match, `doctor` result, delivery tick outcome. | PENDING |
| Google auth | Production APK signs in with a recognized institute account; unrecognized domain is refused; sign-out and sign-in again work; session restores after app/process restart. | Account category (no email value), phone/Android version, result. | PENDING |
| Account switching/isolation | Switch between authorized users on one phone and across two phones; each sees only their role/data; signing out clears the previous session; notifications go only to intended recipients. | Roles tested, device models, result; no personal identifiers. | PENDING |
| Real notifications (foreground) | FCM notification arrives with app foregrounded; inbox updates; tap navigates to the correct screen. | Role, Android version, foreground result. | PENDING |
| Real notifications (background) | FCM notification arrives with app backgrounded; tap opens and authenticates/navigates correctly. | Role, Android version, background result. | PENDING |
| Real notifications (locked) | FCM notification arrives while screen is locked; unlock/tap opens correctly; delayed/retry behavior is as expected. | Role, Android version, locked result, delay observed if any. | PENDING |
| Notification recovery | Restart API and delivery, retry transient failures, confirm one delivered notification/result and no phantom success for failed/malformed tries. | Restart time, pending→delivered evidence, duplicate check. | PENDING |
| Network loss/reconnect | Airplane mode during a read and a write; Wi-Fi↔cellular handover; slow request; reconnect/refresh shows current backend state; offered retry yields one server-side result. | Scenario, error/retry observed, server history result. | PENDING |
| App/backend restart recovery | Restart app mid-flight; restart API/delivery; verify saved sessions/tasks/pending deliveries recover and no offline queue claims success. | Sequence, state observed, result. | PENDING |
| Discord smoke (optional) | If Discord enabled: bot token works, Discord OAuth linking completes, `/task` slash command is registered in the target guild and interactions verify; disabled Discord remains refused. | Application/guild IDs (no tokens), command registration result, OAuth result. | PENDING |
| Second-phone dry run | Install the same SHA-256-verified APK on a second Android phone; complete the owner dry-run flow and confirm checksum. | Phone model/Android version, APK SHA-256, result. | PENDING |
| Campus field test | Both phones work without USB/Metro on campus Wi-Fi and cellular data; all step 7 scenarios pass. | Date/network/device matrix, result. | PENDING |
| Backup/restore drill | Disposable synthetic backup/restore with all database processes stopped, restore to a new path, integrity check, service verification, and delivery resume control checked. Never restore over live data. | Source/backup/new paths, integrity output, verification result. | PENDING |
| Production hostname/TLS | Final hostname/certificate/proxy/`/readyz` and external sign-in checked after switching to the final festival deployment. | Hostname summary, timestamp, checker, result. | PENDING |
| Freeze record | [RELEASE.md](RELEASE.md) checklist, contacts, rollback owner and green check suite recorded before the event window. | Completed checklist location. | PENDING |

Laptop-only security checks that must also be observed: confirm repository status/diff contains no credentials, profiles, databases, backups, rosters, logs or signing material; confirm `.gitignore` excludes private files; confirm the keystore/service account read permissions are restricted to the operator/service account; confirm no `AI` worker is started. Git history scans and host ACL checks are owner responsibilities and remain pending until recorded.

## 4. Routine operations, recovery and key management

### 4.1 Everyday service commands

Use the wrapper for foreground-managed processes on Windows; select an edition with `-Edition` when not using defaults. `Start` runs `doctor`, starts `serve-api` and `deliver` from the same profile and checks local `http://127.0.0.1:<port>/readyz`; `Stop` terminates only the processes recorded in that edition's `run-state.json`.

```powershell
& $asec -Environment production -Action Health
& $asec -Environment production -Action Start -AllowProduction
& $asec -Environment production -Action Stop
& $asec -Environment staging -Edition asec-staging -Action Health
```

For service-manager deployments:

- **Windows scheduled tasks:** register with an elevated PowerShell and the dedicated service account using `deploy\windows\Register-AsecTasks.ps1 -ServiceAccount <account> -InstallDirectory D:\ASEC -Profile <profile>`. It registers `ASEC-serve-api` and `ASEC-deliver` only (startup trigger, restart on failure). Manage them with `Start-ScheduledTask`/`Stop-ScheduledTask` and `Get-ScheduledTaskInfo`; see [OPERATIONS.md](OPERATIONS.md). Stop delivery before API when stopping, and start API before delivery. For a profile switch, stop both tasks and export their existing definitions for rollback. Task registration refuses duplicate names. Review the saved definitions, remove only the two stopped ASEC task registrations after confirming the rollback files, then re-register using the new profile and the dedicated account. Schedule backups separately.
- **Linux systemd:** install the base units and the managed drop-ins (`deploy/linux/managed/asec-api.conf` and `asec-deliver.conf`), which replace the legacy environment file with `--profile /etc/asec/deployment.toml`. Run `systemd-analyze verify`, `doctor`/`db-status` as the `asec` service user, then `systemctl enable --now asec-api.service asec-deliver.service`. Keep `asec-model.service` disabled/dormant and `asec-cleanup.timer` disabled. Enable `asec-backup.timer` for scheduled online backups (every 15 minutes; the managed backup override keeps 14). Check `journalctl` and `/readyz` after each change.
- **Foreground fallback:** run `& $python -m backend --profile <profile> serve-api` and `deliver` in separate terminals; stop with Ctrl+C. Run exactly one delivery process per database.

### 4.2 Readiness, host proxy and delivery resume

Publish the API only through an HTTPS reverse proxy on loopback. The maintained [Caddy example](../deploy/Caddyfile.example) sets HSTS, forwards the real remote host as `X-Forwarded-For`, and proxies production/staging traffic to `reverse_proxy 127.0.0.1:8765` (the profile default port). If you run the optional staging profile on a separate internal port, set that staging profile's `[backend].port = 8766` and override only that profile's proxy upstream to `127.0.0.1:8766`; keep production at 8765. Confirm the profile's `[policy].trusted_proxy_cidrs` matches only the actual proxy path (never trust all addresses) and that the configured hostname, certificate, HSTS and forwarding match the real request path. Verify from an external phone network:

```powershell
$publicUrl = Read-Host 'Enter the configured HTTPS base URL'
Invoke-WebRequest "$($publicUrl.TrimEnd('/'))/readyz"
```

Readiness checks the database and configured heartbeats (`READYZ_EXPECT_DELIVERY` is true in deployed profiles; worker heartbeat is optional via `READYZ_EXPECT_WORKER`). A failing `/readyz` means inspect `doctor`, profile, logs, migrations or provider health; never treat a local bind as proof of external reachability.

If recovered/imported data has `delivery_paused`, verify the recovered edition and explicitly resume delivery as an authorized Admin through the protected API (obtain a session token through the authorized sign-in flow and keep it out of shell history/output):

```powershell
$securedSession = Read-Host 'Enter the authorized Admin session token' -AsSecureString
$adminSession = [PSCredential]::new('ASEC Admin', $securedSession).GetNetworkCredential().Password
try {
    Invoke-RestMethod "$($publicUrl.TrimEnd('/'))/admin/system/resume" -Method Post -ContentType 'application/json' -Headers @{
        Authorization = "Bearer $adminSession"
        'Idempotency-Key' = [guid]::NewGuid().ToString()
    } -Body '{"control":"DELIVERY"}'
} finally {
    Remove-Variable adminSession, securedSession -ErrorAction SilentlyContinue
}
```

Run `db-status`, verify sign-in and delivery, and keep the old profile/data available until service is confirmed. The API never emits HSTS itself; the TLS proxy does.

### 4.3 Configuration changes and restarts

After editing any profile or `secrets.env`, run `doctor`; after changing a database path/identity also run `db-status`. Managed loaders reject ambient values for profile-owned keys, so make changes in the profile rather than shell environment. Restart the affected process(es) so the new profile is read; Android changes also require a fresh export and rebuild.

| Changed setting | Apply / rebuild requirement |
|---|---|
| `festival.*`, `database.*`, `logging.*`, `policy.*` | Restart API and delivery. A database path/identity change must match the database; re-export/rebuild Android settings if festival metadata changes for a testing export. |
| `backend.host`, `backend.port`, `backend.allow_non_loopback` | Restart API and update reverse proxy if the listener changes. |
| `backend.public_url` | Restart API, update DNS/TLS/proxy, re-export and rebuild Android settings; update Discord callback/redirect URLs if Discord is enabled. |
| `firebase.project_id`, `firebase.google_web_client_id`, `firebase.client_config` | Re-export and rebuild Android; restart API/delivery if the project changes; update Firebase/Google OAuth registrations for package and signing certificate. |
| `firebase.service_account`, `modules.notifications` | Restart delivery (and API readiness). Keep the service account only on the backend. |
| `modules.dev_login`, `ASEC_DEV_LOGIN_SECRET`, `API_RATE_LIMIT_HMAC_KEY` | Restart the affected processes; dev login is allowed only in testing; keep HMAC keys per profile. |
| `discord.*`, `DISCORD_BOT_TOKEN`, `DISCORD_CLIENT_SECRET` | Restart API and Discord-consuming processes; re-register the guild command when enabling or changing the application/guild. |
| `ASEC_ANDROID_CONFIG`, release signing properties, `versionCode`/`versionName` | Required for managed Android builds; rebuild the APK after any signing, version or exported public-setting change. |

### 4.4 Roster administration commands

Run database CLIs with an explicit `--db <path>` pointing at the intended edition database (never rely on an ambient legacy path) after confirming `db-status`/edition identity. Preview (dry-run) first and add `--commit` only after checking counts; output is count-only and never prints private roster fields. Stop API/delivery or otherwise ensure no competing writer before a bulk change. Full roster CSV rules are in [DATABASE.md](DATABASE.md).

```powershell
$db = 'D:\ASEC-Local\deployments\fest2027\data\asec.db'
$python = 'D:\ASEC\.venv\Scripts\python.exe'

# Audited corrections (dry-run by default; add --commit to apply):
& $python -m backend roster-correct --db $db --roll-number <roll> --discord-user-id <new-id> --reason '<reason>'
& $python -m backend roster-correct --db $db --roll-number <roll> --clear --reason '<reason>'
& $python -m backend roster-correct-identity --db $db --roll-number <roll> --field <name|roll_number|phone> --value '<new value>' --reason '<reason>'
& $python -m backend roster-add-leader --db $db --role <Admin|FC|FCO|Head|AH> --name '<name>' --roll-number <roll> [--phone '<phone>'] [--verticals '<id;id>'] [--reports-to <roll>] --reason '<reason>'
& $python -m backend roster-replace-leader --db $db --replace-roll-number <old> --role <Admin|FC|FCO|Head|AH> --name '<name>' --roll-number <new> [--phone '<phone>'] [--verticals '<id;id>'] [--reports-to <roll>] --reason '<reason>'
& $python -m backend import-groups --db $db --file '<csv>' [--confirm]
```

**Admin-only volunteer removal (`roster-remove-volunteer`):** removes a Volunteer from one vertical without erasing the person's history. Run this on the deployment host through an authorized operator account with database access. The CLI verifies the stated actor is currently an active `Admin` in the selected database; the roll number identifies that actor. The target must be a Volunteer with membership in that vertical; the database must have a current schema and lie outside the repository; `--db`, `--roll-number`, `--vertical-id`, `--admin-roll-number` and a non-blank `--reason` are mandatory. An authorized dry run prints the impact and rolls back the changes. Backend authorization denials are recorded even during a preview. With `--commit` it removes the membership, cancels unfinished task assignments tied to that membership/vertical with historical attribution to the Admin and the supplied reason, notifies affected task creators, closes pending leave requests for that vertical with the Admin as decider and the reason as note, and revokes sessions/deactivates the person only when that was their last active membership. If the volunteer has another active membership, the person stays active, other work is retained and sessions are not revoked. Output is count-only.

```powershell
# Review counts first (dry run):
& $python -m backend roster-remove-volunteer --db $db --roll-number <volunteer-roll> --vertical-id <vertical-id> --admin-roll-number <active-admin-roll> --reason '<reason>'
# Apply after verification:
& $python -m backend roster-remove-volunteer --db $db --roll-number <volunteer-roll> --vertical-id <vertical-id> --admin-roll-number <active-admin-roll> --reason '<reason>' --commit
```

Never hard-delete people directly in SQLite or edit a roster database by hand. After any roster change, verify the affected user's next sign-in and dashboard/task state, then take a fresh backup.

### 4.5 Backup, migration, restore and end-of-festival retention

**Backups:** The managed backup creates a SQLite copy and manifest in the profile's `backup_directory`. Schedule regular backups on every host used for the festival (Linux `asec-backup.timer`; on Windows the wrapper provides `Backup` but the task registration script does not create a backup task, so configure Task Scheduler/admin backup and verify it).

```powershell
$profile = 'D:\ASEC-Local\deployments\fest2027\deployment.toml'
& $python -m backend --profile $profile backup --dry-run
& $python -m backend --profile $profile backup
& $python -m backend --profile $profile db-status
```

Record the backup path and manifest; verify a backup with a read-only SQLite check as shown in [DATABASE.md](DATABASE.md). Keep backups outside Git and off the live database path. Exports (`export --db <db> --destination <dir>`) are masked by default; use them only for reviewed audit/analysis, protect them like source data, and never use an export instead of a SQLite backup for restoration. The unmasked option is exceptional and must be owner-approved, stored securely and never shared.

**Migrations:** Stop API, delivery, scheduled cleanup/backup writers and any other database users first; confirm the database identity. Managed `migrate` checks the DB identity, takes/verifies a pre-migration backup, locks out API/worker/delivery/cleanup and applies forward-only checksummed migrations.

```powershell
& $python -m backend --profile $profile migrate --dry-run
& $python -m backend migrate --db $db --backup-dir $backupDir --dry-run
# Apply only after review (production wrapper equivalent: -Action Migrate -AllowProduction):
& $python -m backend --profile $profile migrate
& $python -m backend --profile $profile db-status
```

For a legacy database with pending schema and legacy festival tasks, follow "Upgrade a database with legacy festival tasks" in [DATABASE.md](DATABASE.md): preserve an additional independent pre-upgrade backup, run dry-run, apply, then verify task/assignment/notification/history counts and compatibility links before restarting services. Never delete or edit migration metadata manually.

**Recovery to a fresh path (never restore over the live database):** Stop all database users, verify the chosen backup, import to a new path inside the edition's data directory with `db-import`, verify the restored copy read-only, and update `[database].path` only after validation. Import creates a fresh instance identity, revokes old sessions, deactivates push endpoints and pauses delivery; explicitly resume delivery as Admin after reviewing restored state.

```powershell
$newDatabase = Join-Path 'D:\ASEC-Local\deployments\fest2027' ('data\recovered-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.db')
& $python -m backend --profile $profile db-import --from $backupFile --to $newDatabase
& $python -m backend --profile $profile db-status
```

Then update the profile path, run `doctor`/`db-status`, start API, verify sign-in, and use the resume request in section 4.2. For an unidentified standalone backup, use the guarded `restore` flow; for an unidentified standalone database, adoption is owner-approved `db-init --adopt-legacy` with a verified backup per [DATABASE.md](DATABASE.md). To recover the synthetic sandbox only, use `test-setup --reset` or wrapper `Reset` with the exact synthetic edition; production cannot be reset.

**End-of-festival and retention:** Retention policy is configured by `[policy].retention_months` and `festival_end_date`. The cleanup command is manual and fail-closed; off-host cleanup is not implemented, so it does not delete data while required copies/prerequisites are unresolved. Keep `asec-cleanup.timer` disabled. Keep privacy-notice data, consent records and exports until the approved retention process says otherwise; verify the owner-approved procedure before any deletion.

### 4.6 Production signing-key rotation

The production release build pins the current production certificate SHA-256 (`0074350d5c8a003d71a22df7dd9df52cdd916fe514cc3ce79c92d34b703cd03f`). Changing the production signing identity requires a reviewed source change.

1. Preserve the existing keystore, passwords and old APK in encrypted owner-controlled backup. Losing the key has the same user-visible consequence as rotating it: Android cannot update the installed app in place.
2. Decide the replacement key with the release owner. Generate/import the new keystore outside the repository; set `asecReleaseStoreFile`, `asecReleaseStorePassword`, `asecReleaseKeyAlias` and `asecReleaseKeyPassword` in the external Gradle user properties (or `ASEC_RELEASE_*` overrides).
3. Register the new signing certificate's SHA-1/SHA-256 on the production Firebase Android app (`com.asec.app`), refresh `google-services.json`, and update the reviewed production certificate pin in `app/android/app/build.gradle` (plus related contract tests/docs) through an owner-approved change. Never change the pin merely to make a local build pass.
4. Rebuild and verify the APK as in section 5; confirm `apksigner verify --print-certs` reports the new certificate. Update distribution instructions and record the new pin, version code/name, checksum and rotation date.
5. **Upgrade consequence:** A direct-sideload update with an unrelated signing certificate is rejected. The current build workflow does not create an Android signing lineage. Users must uninstall the old app and reinstall the new APK, which removes app-local state (stored session/credentials/preferences); users then sign in again and devices re-register for notifications. The backend database and rosters are unchanged. Coordinate the change before the festival and keep the old APK/key until every active device has migrated. [Android app signing and upgrades](https://developer.android.com/studio/publish/app-signing)

Changing only the staging signer does not affect production, but staging builds reject the production certificate and vice versa. Never commit signing files or passwords.

### 4.7 Troubleshooting quick reference

| Symptom | First checks |
|---|---|
| API will not start | Selected profile/edition, `doctor` error, permissions, port ownership, bind address/loopback rule, pending migrations, missing `API_RATE_LIMIT_HMAC_KEY` (32+ bytes). |
| Sign-in rejected | Production: Firebase project/web client/client file match, Android package/signing SHA-1 registration, allowed email domain, roster active membership. Synthetic: testing profile, loopback and `http://localhost:8765` + ADB reverse. |
| Notifications stay pending | One delivery process on the same DB, `delivery_paused` control, service-account JSON/project match, FCM provider health, device registration after reinstall/restore. |
| `/readyz` fails | `doctor`, DB current/schema, delivery heartbeat expectation (`READYZ_EXPECT_DELIVERY`), logs under profile `logging.directory`. |
| Wrong edition in app | Profile edition vs DB identity, exported Android config/profile hash, public hostname routing; rebuild only if public settings changed. |
| Discord failures (if enabled) | `[discord].enabled` and IDs, bot token/client secret in `secrets.env`, callback/interaction URLs, guild command registration, trusted proxy header forwarding. |
| Backup/migration fails | Stop writers; preserve source and backup; check profile path/identity and pending migrations; recover to a fresh path. |
| Acceptance data appears in festival | Stop all services; verify the festival profile path/database and restore last verified festival backup if contaminated; never merge acceptance DB. |
| Unknown config error | Compare the exact key/section with section 8. Managed commands reject unrecognized TOML settings, unrecognized or repeated entries in the secrets file, ambient profile-owned settings and invalid values. |

## Appendix: optional staging

**Staging is optional and is not required for the primary workflow.** Skip this appendix unless you deliberately operate a separate campus staging environment. The primary path uses only the built-in synthetic testing profile, the isolated production-profile acceptance edition (`fest2027-acceptance`) and the final festival edition (`fest2027`).

If you choose staging:

- Keep its edition directory `D:\ASEC-Local\deployments\asec-staging`, `[festival].id = "asec-staging"`, `environment = "staging"`, independent database, backups, logs and roster. Never share its database or data with production.
- Give it a **separate Firebase project** and staging Android registration for package `com.asec.app.staging`. The managed loader refuses a staging profile that shares a Firebase project with a production profile in the same managed root. In that separate Firebase project, enable Google sign-in, register the Android app `com.asec.app.staging` and the staging signer's SHA-1/SHA-256 (`DEPLOYMENT.md` records the current staging signer fingerprints), and pair the Android OAuth client to that package/signing certificate. Download the matching Android client JSON to `D:\ASEC-Local\deployments\asec-staging\firebase\google-services.json` and place the matching server credential at `D:\ASEC-Local\deployments\asec-staging\firebase\service-account.json` (or an edition-scoped protected path). Set `[firebase].project_id`, `google_web_client_id`, `client_config` and `service_account` to match.
- Configure `[backend].public_url` with a reachable `https://<staging-hostname>`. Keep `host = "127.0.0.1"`. The default port is 8765; if production also runs on the same host, set staging `[backend].port = 8766` and override **only the staging proxy upstream** to `127.0.0.1:8766` (the maintained `Caddyfile.example` documents the optional staging override; its production upstream remains `127.0.0.1:8765`). Confirm trust and firewall rules so staging and production endpoints never cross.
- Staging release signing reads `signing.properties` beside the staging `deployment.toml` (keys `storeFile`, `storePassword`, `keyAlias`, `keyPassword`), not the production Gradle user properties. Use the persistent staging keystore outside the repository (existing local path `D:\ASEC-Local\deployments\asec-staging\asec-staging.p12`, protected backup `D:\ASEC-Local\private-backups\asec-staging-signing`). Its certificate must not be the production certificate.
- Set `[modules].notifications = "fcm"`, `dev_login = false`, `ai = false`, optional Discord configuration as in production, and the approved policy fields.
- Scaffold/initialize with the wrapper (`Initialize -Environment staging`; first call scaffolds if the profile is absent and then returns; run again after editing to `db-init`), validate with `Health`/`DatabaseStatus`, import only consenting testers' approved roster, and keep staging data isolated from acceptance and festival deployments.
- Build the staging release APK with `& $asec -Environment staging -Action Build -ShortPath -Offline`. The output is `artifacts\asec-staging.apk` (package `com.asec.app.staging`, independent from production). To verify staging compilation/signing before Firebase is registered, `-CompileOnly` creates `asec-staging-compile-only.apk` with a reserved `.invalid` URL and no provider fields; it is not a distributable test build. After staging Firebase and HTTPS are configured, rebuild without `-CompileOnly`.
- Run the physical/campus rehearsal on staging only if you actually operate it; repeat the relevant checklist rows and keep its evidence separate. Staging acceptance does not replace the synthetic rehearsal, acceptance deployment or owner-signed production field test in the primary workflow.

```powershell
$asec = '.\deploy\windows\Invoke-Asec.ps1'
& $asec -Environment staging -Action Initialize
& $asec -Environment staging -Action Health
& $asec -Environment staging -Action DatabaseStatus
& $asec -Environment staging -Action Build -ShortPath -Offline
```

## 5. Automated checks and local verification

### 5.1 Repository check suite

Run from `D:\ASEC` with the virtual environment and Node dependencies installed as described in [README.md](../README.md). These commands do not require live Firebase, Discord, FCM or AI services.

```powershell
Set-Location D:\ASEC
$python = 'D:\ASEC\.venv\Scripts\python.exe'
& $python -m pytest
& .\.venv\Scripts\ruff.exe check .
& $python -m mypy
& $python -m backend openapi --check
npm --prefix app run typecheck
npm --prefix app run lint
npm --prefix app run test:integration
npm --prefix app test -- --runInBand
git diff --check
```

If the API contract changes, regenerate with `& $python -m backend openapi` and re-run the `--check` command. Verify `git status --short` and `git diff --check`; keep working-tree changes reviewed and never commit credentials, profiles, databases, backups, rosters, logs or signing material. A green local suite proves source behavior only, not physical-device, live-provider, HTTPS or host acceptance.

### 5.2 APK and profile checks

```powershell
$profile = 'D:\ASEC-Local\deployments\fest2027\deployment.toml'
& $python -m backend --profile $profile doctor
& $python -m backend --profile $profile db-status
& $python -m backend --profile $profile android-config --to (Join-Path $env:TEMP ('asec-android-' + [guid]::NewGuid().ToString('N') + '.json'))
```

Do not use a temporary/exported Android config as a secret store; it contains only public build settings and file bindings/hashes, but keep generated configs out of the repository. Actual APK build/verification uses the wrapper commands and the `apksigner`/`aapt2` checks in section 3 and [RELEASE.md](RELEASE.md). Remove temporary Android config files after use.

### 5.3 Recorded test results rule

Record the exact command, date and actual observed outcome for every check. Never mark an unexecuted check as passed. The final handoff report records what was actually run and the Git commit/working-tree state; this guide deliberately contains no fabricated pass claims.

## 6. Production host, HTTPS and service-manager reference

Use this section when preparing the physical server/laptop that serves the public HTTPS endpoint.

- **DNS/TLS:** point the approved hostname at the server, install a valid certificate for the hostname, and terminate HTTPS at the reverse proxy. The [Caddy example](../deploy/Caddyfile.example) shows a hostname-based site with automatic HTTPS, `Strict-Transport-Security "max-age=31536000"`, `X-Forwarded-For` propagation and `reverse_proxy 127.0.0.1:8765`. It does not replace certificate validation for the actual hostname.
- **Listener and proxy:** keep `[backend].host = "127.0.0.1"` and the default port 8765 for production. Do not expose the loopback listener directly to the campus network; the API rejects permission to bind beyond loopback unless explicitly configured, and deployed profiles intentionally keep only the proxy reachable. The optional separate staging listener override is 8766 (see the optional staging appendix); production stays on 8765.
- **Trusted proxies:** set `[policy].trusted_proxy_cidrs` to the actual proxy source CIDR(s) only (for example the loopback range used by a same-host proxy) and verify source throttling/forwarded-for behavior. Never trust all addresses. A wrong proxy range can make all users share one observed source-address budget.
- **Windows host:** run services under a dedicated service account that has read access only to the selected profile/`secrets.env`/Firebase credential and write access to that edition's data/backup/log directories. Register tasks with `Register-AsecTasks.ps1` (API and delivery only), start API before delivery, and verify task state/restart behavior and external `/readyz`. Restrict profile/secrets/data ACLs to the service account and authorized operators; confirm backup scheduling is separately configured and tested.
- **Linux host:** install source/venv at `/opt/asec`, the restricted `asec` user/group, and `/etc/asec/deployment.toml` plus sibling protected `secrets.env`. Install the base API/delivery units and the managed drop-ins, set data/backup directories beneath writable paths with correct ownership, and run `systemd-analyze verify`, `doctor` and `db-status` as the service user. Enable `asec-backup.timer` for scheduled online backups. Keep the model service and cleanup timer disabled.
- **Verification:** after starting API and delivery, confirm `http://127.0.0.1:8765/readyz` on the host and `https://<hostname>/readyz` from an external mobile network; verify TLS certificate name/chain/expiry and HSTS on a real HTTPS response; check logs contain no secrets or raw roster values; confirm only one delivery process runs per database. Record timestamps and outcomes in the checklist.
- **Recovery ownership:** keep the verified backup path, manifest, operator contact, recovery owner and rollback profile/edition recorded. If a new edition fails to start, diagnose from its logs, then start the previous verified edition explicitly; do not silently swap databases or profiles.

On the selected host, install Caddy, copy the example outside the repository and replace the example site name with the same approved hostname used for `[backend].public_url`. Point the public DNS record to this host. Allow HTTPS and the certificate issuance traffic required by the chosen Caddy configuration, typically inbound TCP 80 and 443 for automatic HTTPS. Keep the backend bound to loopback. [Caddy automatic HTTPS](https://caddyserver.com/docs/automatic-https)

~~~powershell
$caddyfile = Read-Host 'Enter the absolute path to the prepared Caddyfile'
caddy validate --config $caddyfile --adapter caddyfile
if ($LASTEXITCODE -ne 0) { throw 'Caddy configuration validation failed.' }
# First start, in a separate terminal or through the host service manager:
caddy run --config $caddyfile --adapter caddyfile
# Apply a validated change to an already running Caddy from a separate terminal:
caddy reload --config $caddyfile --adapter caddyfile
~~~

After the backend is ready, check the same HTTPS URL from the laptop and phone using their intended networks. The status should be 200 for `/readyz` and the certificate should be trusted by Android. Once Caddy is managed as a service, use that service's normal start and reload controls. [Caddy command-line reference](https://caddyserver.com/docs/command-line)

## 7. Handoff record template

Record the following in the owner-controlled deployment record (never include secret values or personal roster content):

| Field | Value to record |
|---|---|
| Source commit and working-tree status at deployment | Git hash and whether changes remain uncommitted |
| Final edition ID, profile path, hostname and public URL | `fest2027`, profile path, `https://<hostname>` |
| Acceptance edition, archive path and checksum | `fest2027-acceptance`, protected archive location, backup manifest/SHA-256 |
| API/delivery service manager and state | Wrapper (`run-state.json`) or Windows tasks or systemd units, start/stop dates |
| Signing identity and APK evidence | Package, version name/code, certificate SHA-256 pin, APK SHA-256, build date, file location |
| Backup schedule and last verified backup | Command/timer, backup path, manifest, read-only integrity result |
| Physical acceptance outcomes | Completed section 3 rows and evidence location |
| Optional Discord status | Disabled, or enabled with registered guild/application decision and owner |
| Freeze checklist and responsible people | Completed [RELEASE.md](RELEASE.md) checklist and contacts |
| Pending items or risks | Anything unresolved before go-live, with owner and date |

## 8. Complete configuration inventory

This inventory is derived from the actual loaders, templates and tooling. Use the exact key, section, path and spelling shown. Managed (`--profile`) commands read **only** the selected `deployment.toml` and its sibling `secrets.env`; they refuse ambient values for profile-owned keys. Legacy/standalone runners read process environment settings from `deploy/asec.env.example`; do not put legacy settings into managed `secrets.env`. Never put any real value from a protected file into source control, prompts, reports or logs.

### 8.0 Shared attributes and validation commands

**Environment codes:** `Testing`, `Staging`, `Production`, `Deployed = Staging + Production`, `All`, `Legacy = explicit legacy/standalone runners only`.

**Sensitivity codes:** `Secret` = credential/private key material/token (never print); `Internal` = paths, IDs, endpoints, org/festival policy, public config or logs (protect as private operational data); `Tunable` = numeric/timeout/limit/behavior setting.

**Apply codes:** `API` = restart `serve-api`; `Delivery` = restart `deliver`; `Worker` = restart ingestion/worker (`run-live`); `Model` = restart the standalone model service; `Eval` = rerun the evaluation command; `Backup/Cleanup` = next command invocation; `Android rebuild` = regenerate export and rebuild/reinstall APK; `Startup` = read when process starts, so restart that process. Managed commands do not hot-reload profiles.

**Validation commands** (run from `D:\ASEC` with `$python = 'D:\ASEC\.venv\Scripts\python.exe'`):

| Code | Command / meaning |
|---|---|
| `D` | `& $python -m backend --profile <profile> doctor` — validates profile TOML/secrets, Firebase files, required secret/dependencies; does not start services. |
| `S` | `& $python -m backend --profile <profile> db-status` — profile/database identity, schema and path. |
| `A` | `& $python -m backend --profile <profile> android-config --to <fresh.json>` (or wrapper `ExportAndroid`) followed by wrapper `Build` (Gradle/Node validation). |
| `R` | Wrapper `Start` (local `http://127.0.0.1:<port>/readyz`) and external `https://<hostname>/readyz`. |
| `L` | Delivery runtime check: wrapper start/deliver + a real notification/inbox check; tests `tests/test_delivery_tick.py` and `tests/test_fcm_sender.py`. |
| `C` | `& $python -m pytest tests/test_config.py tests/test_worker.py -q` (configuration/worker loader behavior). |
| `W` | `& $python -m pytest tests/test_worker.py tests/test_bucketing_service.py -q`; optionally legacy `run-live --once` against a disposable DB. |
| `M` | `& $python -m pytest tests/test_model_service.py tests/test_model_service_ollama.py tests/test_model_service_privacy.py -q`; or model-service startup/fake-mode check. |
| `E` | `& $python -m pytest tests/test_evaluation.py -q`. |
| `B` | `& $python -m pytest tests/test_backup_restore.py tests/test_festival_cleanup.py -q`. |
| `Full` | Full `& $python -m pytest` suite from section 5.1. |

**Managed loader rules:** `deployment.toml` allows only the eight sections (`festival`, `backend`, `database`, `logging`, `firebase`, `discord`, `modules`, `policy`) and only the keys listed in 8.1; unknown sections/keys and wrong TOML types fail. `secrets.env` is strict `KEY=VALUE`, allows only the four keys in 8.2, rejects duplicates/unknown/unsupported keys and unterminated quotes, strips matching single/double quotes, ignores blank values and comments, and is limited to 1 MiB. Relative TOML paths resolve from the profile directory, never the current working directory. A profile's `[festival].id` must match its deployment directory (`deployments\<id>`) for staging/production wrappers/identity checks. `secrets.env` holds no non-secret profile settings.

### 8.1 Managed `deployment.toml` fields (29 fields, 8 sections)

All rows: source = selected `deployment.toml` (`--profile` or wrapper); sensitivity = Internal (never place secret values here). `Allowed` values and cross-field checks are enforced by the loader.

| Setting | Purpose | Required / default | Format and validation | Env | Check | Apply |
|---|---|---|---|---|---|---|
| `[festival].id` | Stable edition/database identity | Required | String matching `^[a-z0-9][a-z0-9._-]{0,63}$`; must equal edition directory name in wrapper/identity checks; identity must match DB. | All | D, S | Restart API/Delivery/Worker; matching DB identity required |
| `[festival].name` | Human festival name | Required | Non-empty string (trimmed), no separate format rule. | All | D | Restart API/Delivery; testing Android re-export/rebuild if export metadata changes |
| `[festival].environment` | Deployment mode | Required | Exactly `production`, `staging` or `testing`. | All | D, S | Restart API/Delivery; Android rebuild/package identity if changed |
| `[festival].timezone` | Operational/alert time zone | Required | Known IANA time zone name accepted by backend time-zone loader (e.g. `Asia/Kolkata`). | All | D | Restart API/Worker |
| `[festival].allowed_email_domain` | Institute sign-in domain | Required | Non-empty, no spaces; loader requires a bare lower-case domain with a dot, no `@`/`/`/whitespace. | All | D | Restart API |
| `[backend].host` | API bind address | Optional; `127.0.0.1` | String host; testing must be loopback (`127.0.0.1`, `localhost`, `::1`) and must not enable non-loopback. | All | D, R | Restart API; update proxy/firewall if listener changes |
| `[backend].port` | API listen port | Optional; `8765` | Integer `1..65535`; testing HTTP requires `8765`. | All | D, R | Restart API; proxy upstream update |
| `[backend].public_url` | Public HTTPS API base | Required Staging/Production; optional Testing | Valid URL with no query/fragment; deployed must be HTTPS; testing HTTP only `http://localhost:8765` with `8765` and `dev_login`. | Staging, Production; optional Testing | D, A, R | Restart API; proxy/DNS/TLS; Android rebuild; update Discord URLs if enabled |
| `[backend].allow_non_loopback` | Explicit opt-in to bind non-loopback | Optional; `false` | Boolean; `true` is prohibited in Testing. Do not enable in deployed profiles unless owner explicitly accepts the risk and network controls. | Staging, Production (prohibited Testing) | D | Restart API |
| `[database].path` | SQLite database path | Required | Non-empty string path (relative paths resolve from profile dir; path must match DB identity). | All | D, S | Restart API/Delivery/Worker; DB identity match |
| `[database].backup_directory` | Backup destination | Required | Non-empty string path (relative paths resolve from profile dir). | All | D, B | Next backup/cleanup command; restart not required for path use |
| `[logging].directory` | Log directory (contains `asec.log`) | Optional; `logs` | Non-empty string path resolved from profile dir. | All | D | Restart API/Delivery/Worker |
| `[logging].level` | Minimum log severity | Optional; `INFO` | One of `DEBUG`, `INFO`, `WARNING`, `ERROR`, `CRITICAL` (case-insensitive). | All | D | Restart API/Delivery/Worker |
| `[firebase].project_id` | Firebase project for auth/FCM | Required Staging/Production; must be omitted/absent for Testing | String matching Android client `project_info.project_id` and service-account `project_id`; staging/production cannot share the same project in one managed root. | Staging, Production (prohibited Testing) | D, L, A | Restart API/Delivery; Android rebuild |
| `[firebase].google_web_client_id` | Web OAuth client for Google Sign-In | Required Staging/Production; omitted Testing | String matching `[a-zA-Z0-9-]+\.apps\.googleusercontent\.com` and present as Android OAuth web client in the client JSON. | Staging, Production (prohibited Testing) | D, A | Restart API; Android rebuild |
| `[firebase].client_config` | Firebase Android client JSON path | Required Staging/Production; omitted Testing | Path to valid JSON `google-services.json` matching expected project/web client and Android package (`com.asec.app` production, `com.asec.app.staging` staging). | Staging, Production (prohibited Testing) | D, A | Android rebuild; restart services after profile change |
| `[firebase].service_account` | Firebase server credential JSON path | Required Staging/Production; omitted Testing | Path to protected JSON (`type=service_account`, matching `project_id`, `private_key`, `client_email`); never used by Android. | Staging, Production (prohibited Testing) | D, L | Restart API/Delivery |
| `[discord].enabled` | Enable optional Discord integration | Optional; `false` | Boolean; must be false in Testing; true requires three IDs/keys and both Discord secrets. | Staging, Production (false Testing) | D | Restart API/Delivery/Worker; register guild command |
| `[discord].guild_id` | Target Discord guild | Optional unless `enabled`; no default | When enabled: required, numeric string (digits only). | Staging, Production | D | Restart API/Worker; command registration |
| `[discord].client_id` | Discord OAuth application ID | Optional unless `enabled`; no default | When enabled: required, digits only. | Staging, Production | D | Restart API/Worker; command registration |
| `[discord].public_key` | Discord interaction verification key | Optional unless `enabled`; no default | When enabled: required; 64-character hexadecimal Ed25519 public key. | Staging, Production | D | Restart API |
| `[modules].notifications` | Notification provider | Optional; `simulated` in Testing, `fcm` in Staging/Production | One of `fcm`, `simulated`, `off`; Staging/Production require `fcm`; Testing forbids `fcm`. | All | D, L | Restart API/Delivery; Android rebuild if notification mode changes |
| `[modules].dev_login` | Synthetic loopback dev login | Optional; `false` | Boolean; only Testing may enable; requires `ASEC_DEV_LOGIN_SECRET` in `secrets.env`; Staging/Production must be false. | Testing only | D, A | Restart API; testing Android rebuild/export |
| `[modules].ai` | AI modules | Optional; `false` | Boolean; managed loader refuses `true` (AI is dormant). | All | D | None (must remain false) |
| `[policy].trusted_proxy_cidrs` | Trusted reverse-proxy source ranges | Optional; unset means trust none | Comma-separated valid IPv4/IPv6 CIDRs, no empty entry, prefix must not be `/0`; prohibited in Testing. | Staging, Production (prohibited Testing) | D | Restart API |
| `[policy].retention_months` | Retention window after festival end | Optional; `3` | Integer >= 1 (loader validates positive integer). | All | D, B | Next backup/cleanup/retention command; restart services if they read policy at startup |
| `[policy].festival_end_date` | Festival end date for retention | Optional; unset | ISO date `YYYY-MM-DD`. | All | D, B | Next cleanup/retention command; restart services if they read policy at startup |
| `[policy].privacy_notice_version` | Reviewed notice identifier | Optional; must pair with `privacy_notice_file` | Non-empty string, trimmed, at most 128 chars; production startup refuses notice containing the placeholder marker `LEGAL REVIEW REQUIRED`. | All | D | Restart API/Worker |
| `[policy].privacy_notice_file` | Reviewed notice text path | Optional; must pair with version | Path to readable, non-empty UTF-8 text file; relative to profile dir. | All | D | Restart API/Worker; reviewed text change only |

### 8.2 Managed `secrets.env` keys (4 keys)

Source = sibling `secrets.env` beside the selected `deployment.toml`; sensitivity = Secret for all rows; format parser as described in 8.0. Never print values; never set these as ambient overrides for managed commands.

| Key | Purpose | Required / default | Format and validation | Env | Check | Apply |
|---|---|---|---|---|---|---|
| `API_RATE_LIMIT_HMAC_KEY` | Stable HMAC key for source-address rate-limit records and auth throttling | Required for managed API and `doctor` | Non-empty; at least 32 UTF-8 bytes; keep a different value per profile. | All | D, R | Restart API |
| `ASEC_DEV_LOGIN_SECRET` | Developer login credential | Required only when `[modules].dev_login = true`; absent otherwise | Non-empty string; only valid in Testing; prohibited in deployed profiles. | Testing only | D, R | Restart API |
| `DISCORD_BOT_TOKEN` | Discord bot API token | Required only when `[discord].enabled = true`; absent otherwise | Non-empty string; prohibited in Testing. | Staging, Production | D | Restart API/Delivery/Worker; command registration |
| `DISCORD_CLIENT_SECRET` | Discord OAuth client secret | Required only when `[discord].enabled = true`; absent otherwise | Non-empty string; prohibited in Testing. | Staging, Production | D | Restart API (OAuth exchange) |

### 8.3 Managed loader-derived runtime keys (33 keys)

These are produced by `backend.deployment` from the selected profile and secrets to feed existing loaders. **Do not supply them as external inputs**: managed loaders refuse ambient values for profile-owned keys. Sensitivity follows the source (`Secret` for token/HMAC/credential values; `Internal` otherwise). Environment = derived according to selected profile. Check `D` (plus `Full`/loader tests); apply = restart the consuming process or rebuild Android where the source changes.

| Derived key | Derived from | Purpose / notes | Sens | Check |
|---|---|---|---|---|
| `FESTIVAL_ID` | `[festival].id` | Edition identity for loaders/database. | Internal | D, S |
| `FEST_NAME` | `[festival].name` | Human festival name. | Internal | D |
| `ALLOWED_EMAIL_DOMAIN` | `[festival].allowed_email_domain` | Accepted Google domain. | Internal | D |
| `ALERT_TIME_ZONE` | `[festival].timezone` | Alert/operational time zone. | Internal | D |
| `ASEC_PRODUCTION` | Derived: `true` for Staging/Production, `false` for Testing | Production safety flag; loader refuses ambient. | Internal | D, Full |
| `API_HOST` | `[backend].host` | API bind host. | Internal | D |
| `API_PORT` | `[backend].port` | API bind port. | Internal | D |
| `ASEC_DB_PATH` | `[database].path` (resolved) | Database path for loaders/CLIs. | Internal | D, S |
| `ASEC_BACKUP_DIRECTORY` | `[database].backup_directory` (resolved) | Backup destination. | Internal | D |
| `LOG_LEVEL` | `[logging].level` | Logging severity. | Internal | D |
| `LOG_FILE` | `[logging].directory` + `/asec.log` (resolved) | Log file path. | Internal | D |
| `ASEC_DEV_LOGIN_ENABLED` | `[modules].dev_login` | Synthetic login gate (Testing only). | Internal | D |
| `ASEC_PUSH_PROVIDER` | `[modules].notifications` | `fcm`, `simulated` or `off`. | Internal | D, L |
| `ASEC_DEPLOYMENT_ENVIRONMENT` | `[festival].environment` | Environment identity for runtime guards. | Internal | D |
| `ASEC_PROFILE_PATH` | Resolved selected `deployment.toml` | Identifies a managed profile to loaders. | Internal | D |
| `READYZ_EXPECT_DELIVERY` | Derived: `true` for Staging/Production, `false` for Testing | Readiness requires delivery heartbeat in deployed profiles. | Internal | R |
| `PRIVACY_NOTICE_FILE` | `[policy].privacy_notice_file` (resolved), only when notice pair configured | Reviewed notice path. | Internal | D |
| `PRIVACY_NOTICE_VERSION` | `[policy].privacy_notice_version`, only when configured | Reviewed notice version. | Internal | D |
| `API_TRUSTED_PROXY_CIDRS` | `[policy].trusted_proxy_cidrs`, only when configured | Proxy source ranges. | Internal | D |
| `FESTIVAL_END_DATE` | `[policy].festival_end_date`, only when configured | Retention anchor date. | Internal | D, B |
| `RETENTION_MONTHS` | `[policy].retention_months` when present (loader default 3) | Retention duration. | Internal | D, B |
| `API_ALLOW_NON_LOOPBACK` | `[backend].allow_non_loopback`, only when true | Explicit non-loopback bind permission. | Internal | D |
| `PUBLIC_BASE_URL` | `[backend].public_url`, only when configured | Public API base for callbacks/OAuth. | Internal | D |
| `FIREBASE_PROJECT_ID` | `[firebase].project_id`, only when configured | Firebase auth project. | Internal | D |
| `FCM_PROJECT_ID` | `[firebase].project_id`, only when Firebase configured | FCM destination project. | Internal | D, L |
| `FCM_SERVICE_ACCOUNT_JSON` | Contents of validated `[firebase].service_account` JSON, only when configured | Protected service-account JSON string for sender; never printed/logged. | Secret | D, L |
| `DISCORD_GUILD_ID` | `[discord].guild_id`, only when Discord enabled | Guild for linking/commands. | Internal | D |
| `DISCORD_CLIENT_ID` | `[discord].client_id`, only when Discord enabled | Discord application/OAuth client ID. | Internal | D |
| `DISCORD_PUBLIC_KEY` | `[discord].public_key`, only when Discord enabled | Interaction signature verification key. | Internal | D |
| `DISCORD_BOT_TOKEN` | `secrets.env` value, only when Discord enabled | Bot API credential. | Secret | D, L |
| `DISCORD_CLIENT_SECRET` | `secrets.env` value, only when Discord enabled | OAuth exchange credential. | Secret | D |
| `API_RATE_LIMIT_HMAC_KEY` | `secrets.env` value when present | Source-address rate-limit HMAC key. | Secret | D, R |
| `ASEC_DEV_LOGIN_SECRET` | `secrets.env` value, only when dev login enabled | Synthetic login credential (Testing only). | Secret | D |

### 8.4 Android, Gradle, signing and tooling settings

Owner-managed build inputs and tooling switches. Keep signing material outside `D:\ASEC`; never commit it. `A` validation means fresh wrapper export/build plus the `apksigner`/`aapt2` checks in section 5.2 and [RELEASE.md](RELEASE.md).

| Setting | Purpose | Required / default | Format and validation | Env | Sens | Source | Check / apply |
|---|---|---|---|---|---|---|---|
| `ASEC_ANDROID_CONFIG` | Fresh public Android export JSON consumed by Gradle/Node | Required for managed Android Build; no default | Absolute path to a fresh export produced by `android-config`/wrapper; Gradle/Node validate environment, package, profile hash, Firebase binding and (for release) signer. Wrapper sets/unwraps it per build. | Testing/Staging/Production builds | Internal (public config + file bindings) | Wrapper `ExportAndroid`/`Build`; direct `android-config --to <fresh.json>` | A; rebuild/install APK |
| `ANDROID_HOME` or `ANDROID_SDK_ROOT` | Locate Android SDK `adb`, `aapt2`, `apksigner` | Required for wrapper builds, installs and APK verification | Path to Android SDK containing `build-tools` with `aapt2`/`apksigner` (wrapper checks; `ANDROID_HOME` preferred, else `ANDROID_SDK_ROOT`). | Build/install host | Internal | Build host environment | A / APK verification |
| `ASEC_INTEGRATION_PYTHON` | Override Python interpreter for `npm run test:integration` | Optional; default repo `.venv\Scripts\python.exe` (Windows) / `.venv/bin/python` (non-Windows) if present, else `python` | Executable path; integration script runs local backend with isolated temp DB/simulated delivery. | Test host | Internal | Test environment | `npm --prefix app run test:integration` |
| `MOCK_PORT` | Mock API server listen port | Optional; `8787` | Integer `1..65535`; mock server binds loopback only. | Test tooling only | Tunable | Mock server environment | `npm --prefix app run mock` |
| `MOCK_FAULT` | Mock API fault injection selector | Optional; no fault by default | Accepted by mock server `normalizeFault` for simulated error behavior; test only. | Test tooling only | Internal | Mock server environment | `npm --prefix app run mock` / Jest tests |
| `asecCompileOnly` | Staging compile-only Gradle property | Optional; `false` | Boolean Gradle property `-PasecCompileOnly=true`; only valid with staging `assembleStagingRelease`; wrapper requires `-Environment staging -Action ExportAndroid/Build -CompileOnly`. | Staging only | Internal | Wrapper sets `-PasecCompileOnly=true`; or Gradle CLI | A; produces `asec-staging-compile-only.apk` (compile/sign check only, no Firebase) |
| `asecReleaseStoreFile` / `ASEC_RELEASE_STORE_FILE` | Production release keystore path | Required for production release build; no default | Absolute path to a readable file outside the repository; env var takes precedence over Gradle user properties (`gradle.properties`). | Production builds | Internal path (keystore content Secret) | Environment `ASEC_RELEASE_STORE_FILE` or Gradle user properties `asecReleaseStoreFile` (outside repo) | A; rebuild APK |
| `asecReleaseStorePassword` / `ASEC_RELEASE_STORE_PASSWORD` | Production keystore password | Required for production release build; no default | Non-empty string; env var takes precedence over Gradle user properties; never log/commit. | Production builds | Secret | Environment `ASEC_RELEASE_STORE_PASSWORD` or Gradle user properties `asecReleaseStorePassword` | A; rebuild APK |
| `asecReleaseKeyAlias` / `ASEC_RELEASE_KEY_ALIAS` | Production signing key alias | Required for production release build; no default | Non-empty key alias present in keystore; env var takes precedence. | Production builds | Internal | Environment `ASEC_RELEASE_KEY_ALIAS` or Gradle user properties `asecReleaseKeyAlias` | A; rebuild APK |
| `asecReleaseKeyPassword` / `ASEC_RELEASE_KEY_PASSWORD` | Production signing key password | Required for production release build; no default | Non-empty string matching key alias; env var takes precedence; never log/commit. | Production builds | Secret | Environment `ASEC_RELEASE_KEY_PASSWORD` or Gradle user properties `asecReleaseKeyPassword` | A; rebuild APK |
| Staging `signing.properties`: `storeFile` | Staging release keystore path | Required for staging release build; no default | File `signing.properties` beside staging `deployment.toml` (must be outside repo); `storeFile` must be absolute, readable, outside repo. | Staging builds | Internal path (keystore content Secret) | `signing.properties` beside staging profile | A; rebuild staging APK |
| Staging `signing.properties`: `storePassword` | Staging keystore password | Required for staging release build | Non-empty secret in staging `signing.properties`. | Staging builds | Secret | Staging `signing.properties` | A; rebuild staging APK |
| Staging `signing.properties`: `keyAlias` | Staging key alias | Required for staging release build | Non-empty alias present in staging keystore. | Staging builds | Internal | Staging `signing.properties` | A; rebuild staging APK |
| Staging `signing.properties`: `keyPassword` | Staging key password | Required for staging release build | Non-empty secret matching alias. | Staging builds | Secret | Staging `signing.properties` | A; rebuild staging APK |
| `versionCode` (release-version.properties) | Android numeric version | Required; current `2` | Positive integer; increment for every distributed update. | All builds | Internal | `app/android/release-version.properties` (reviewed source change) | A / APK check; rebuild/distribute |
| `versionName` (release-version.properties) | Android human version | Required; current `1.0` | Non-empty string. | All builds | Internal | `app/android/release-version.properties` (reviewed source change) | A / APK check; rebuild/distribute |
| `reactNativeArchitectures` | Default Android ABI list | Optional; `armeabi-v7a,arm64-v8a,x86,x86_64` | Gradle property in `app/android/gradle.properties`; testing wrapper `-Abi <arm64-v8a\|armeabi-v7a\|x86\|x86_64>` overrides `-PreactNativeArchitectures` for synthetic builds only. | All builds | Internal | `app/android/gradle.properties`; wrapper `-Abi` | A; rebuild APK |
| `org.gradle.jvmargs` | Gradle JVM memory | Source-maintained; `-Xmx2048m -XX:MaxMetaspaceSize=512m` | Gradle property; keep build-machine capacity adequate. | All builds | Internal | `app/android/gradle.properties` | A |
| `android.useAndroidX` | AndroidX support | Source-maintained; `true` | Gradle boolean property. | All builds | Internal | `app/android/gradle.properties` | A |
| `newArchEnabled` | React Native new architecture | Source-maintained; `true` | Gradle boolean property. | All builds | Internal | `app/android/gradle.properties` | A |
| `hermesEnabled` | Hermes JS engine | Source-maintained; `true` | Gradle boolean property. | All builds | Internal | `app/android/gradle.properties` | A |
| `edgeToEdgeEnabled` | Edge-to-edge rendering | Source-maintained; `true` | Gradle boolean property. | All builds | Internal | `app/android/gradle.properties` | A |
| `android.builtInKotlin` | AGP built-in Kotlin opt-out | Source-maintained; `false` | Gradle property. | All builds | Internal | `app/android/gradle.properties` | A |
| `android.newDsl` | AGP new DSL opt-out | Source-maintained; `false` | Gradle property. | All builds | Internal | `app/android/gradle.properties` | A |
| Node runtime (`engines.node`) | App tooling runtime | Required `>= 22.11.0`; documentation build target Node 24 | Installed Node/npm matching `app/package.json`; use `npm ci` with committed lock. | App build/test | Internal | Machine toolchain | `npm --prefix app ci` / typecheck/lint/tests |

#### Build export fields

The following generated JSON keys live in the file selected by `ASEC_ANDROID_CONFIG`. They are internal build inputs produced by the backend export. Validate with `A`. Generate a fresh export and rebuild for any change; editing the generated output bypasses its binding to the selected profile.

| Key | Source and purpose | Applies / format |
|---|---|---|
| `environment` | Selected deployment environment | Required for all exports, one of `testing`, `staging`, `production` |
| `applicationId` | Environment-to-package mapping | Required for all exports, respectively `com.asec.app.debug`, `com.asec.app.staging` or `com.asec.app` |
| `profilePath`, `profileSha256` | Resolved input profile and SHA-256 binding | Required for all exports, path and 64 hex characters |
| `testing`, `compileOnly` | Export mode gates | Required booleans, testing follows the environment and compile-only defaults to false |
| `apiBaseUrl` | Selected public address | Required, testing `http://localhost:8765`, deployed HTTPS, reserved HTTPS URL for optional compile-only |
| `notifications` | Variant transport | Required, `simulated` for testing, `fcm` for deployed, `off` for compile-only |
| `identities` | Roster-derived synthetic selector | Testing only, objects with `rollNumber`, `name`, `role`, `verticals` |
| `festivalName`, `festivalId` | Synthetic first-run context | Testing only, strings from the selected profile |
| `firebaseProjectId`, `googleWebClientId` | Firebase project and OAuth identity | Required for live deployed variants, values from the matching Android registration |
| `googleServicesPath`, `googleServicesSha256` | Firebase client config and SHA-256 binding | Required for live deployed variants, path and 64 hex characters |

### 8.5 Protected and public configuration files

| File / item | Purpose | Required / condition | Format and validation | Env | Sens | Where / source | Check / apply |
|---|---|---|---|---|---|---|---|
| `deployment.toml` | Managed profile (non-secret settings) | Required for every managed command/profile | TOML with only sections/keys/defaults in 8.1; `id` matches edition. | All managed | Internal | External profile directory (`D:\ASEC-Local\deployments\<id>` or `testing`) | D, S; restart affected processes; rebuild Android when public settings change |
| `secrets.env` | Managed secret values (only 4 keys) | Required sibling of `deployment.toml` | Strict `KEY=VALUE` parser, only keys in 8.2, no shell eval; restrict permissions. | All managed | Secret | Same directory as `deployment.toml` | D; restart affected processes |
| `firebase/google-services.json` | Firebase Android client config (public) | Required Staging/Production; omitted Testing | JSON object with `project_info.project_id`, matching Android package client, web OAuth client (`client_type=3`), signer SHA-1 Android client (`client_type=1`, release builds); ≤2 MiB by loader. | Staging/Production | Internal (identifiers/OAuth config; keep out of Git) | Firebase Console export; profile path `[firebase].client_config` | D, A; rebuild Android; restart if project changes |
| `firebase/service-account.json` | Firebase server credential for FCM | Required Staging/Production; never in Testing/Android | JSON object `type=service_account`, matching `project_id`, `private_key`, `client_email`; loaded content never printed/logged; restrict ACL. | Staging/Production | Secret | Firebase Console/GCP approved service account; profile path `[firebase].service_account` | D, L; restart API/Delivery |
| Privacy notice file | Reviewed privacy notice text | Required in production before applicable real deployment; must pair with version | Readable non-empty UTF-8 text; must not contain placeholder marker `LEGAL REVIEW REQUIRED` in production API startup; version ≤128 chars. | All (especially Production) | Internal (legal text; restrict) | Owner/legal approved file outside Git; profile `[policy].privacy_notice_file` | D; restart API/Worker |
| `deploy/Caddyfile.example` | HTTPS reverse proxy example | Reference for host setup; not secret | Caddy site with automatic HTTPS, HSTS, `X-Forwarded-For`, production/staging upstream `127.0.0.1:8765`; optional staging override `127.0.0.1:8766` when staging port set to 8766. | Deployed hosts | Internal | `deploy/Caddyfile.example`; adapt hostname on server | R / external HTTPS check; reload Caddy after change |
| `deploy/deployment.toml.example`, `deploy/secrets.env.example`, `deploy/asec.env.example` | Maintained templates | Reference only (no real values) | `deployment.toml.example` has all 29 fields (timezone documented required); `secrets.env.example` has the 4 managed keys; `asec.env.example` has all 118 legacy keys. | Templates | Internal (placeholder values only) | `deploy\` in repository | Do not copy placeholder values to production; run D after creating a real profile |
| `D:\ASEC\.env` (legacy record) | Historical legacy environment file | Not read by managed commands | Legacy `KEY=VALUE` file; keep outside Git/private; byte-for-byte private backup exists per `DEPLOYMENT.md`. | Legacy only | Secret | Owner-controlled private backup | Never source it for managed commands; follow migration reference in [DEPLOYMENT.md](DEPLOYMENT.md) |
| `app/android/app/build.gradle` signing pin | Production certificate SHA-256 pin | Source-maintained security guard | Current pin `0074350d5c8a003d71a22df7dd9df52cdd916fe514cc3ce79c92d34b703cd03f`; release build checks keystore certificate against it. | Production builds | Internal | Reviewed source change only | A; see section 4.6 for rotation |




### 8.6 Legacy backend and standalone model environment

Use this reference for explicit legacy runners or offline experiments. A managed process builds its runtime configuration from the profile and uses the compiled-in defaults for settings outside the managed schema. The primary workflow uses the managed profile throughout.

Each row inherits its section's destination, scope, validation command and reload behavior. Values are optional with the default shown unless the row states a condition. `Unset` means the setting has no value until supplied. `Positive` means greater than zero. Boolean environment tokens are case-insensitive (`true/1/yes/on` and `false/0/no/off`).

For a legacy backend process the destination is the explicitly supplied **process environment**. The legacy Linux service can load a protected `/etc/asec/asec.env`. The maintained [environment template](../deploy/asec.env.example) lists the names and purposes. The template does not run or load itself. Keep provider values private and use a disposable database when validating a legacy configuration. The former project-root `.env` is outside the active workflow.

#### Backend, storage and authorization

Legacy API and maintenance. Use `C` and `Full` for loader regression. Validate actual values by starting the corresponding legacy command against an isolated database; restart the consumer or rerun the CLI. Settings are owner-supplied operational values unless a source is given.

| Key | Default | Format or requirement | Purpose | Sensitivity |
|---|---|---|---|---|
| `ASEC_PRODUCTION` | `false` | Boolean | Production safety mode | Tunable |
| `ASEC_DB_PATH` | `unset` | SQLite file path selected by owner, required for a command with no explicit database | Database location | Internal |
| `API_HOST` | `127.0.0.1` | Bind address | API listener address | Tunable |
| `API_PORT` | `8000` | Integer 1–65535 | Legacy listener port | Tunable |
| `API_ALLOW_NON_LOOPBACK` | `false` | Boolean | Explicit permission for a non-loopback listener | Tunable |
| `API_RATE_LIMIT_HMAC_KEY` | `unset` | At least 32 UTF-8 bytes, provision a fresh secret, required for API | Keys auth throttling records | Secret |
| `API_TRUSTED_PROXY_CIDRS` | `unset` | Comma-separated CIDRs, no /0 | Trust only planned reverse proxy addresses | Tunable |
| `API_IDEMPOTENCY_KEY_HOURS` | `24` | Positive integer hours | Idempotency record lifetime | Tunable |
| `API_IDEMPOTENCY_KEY_MIN_LENGTH` | `16` | Integer 16–64, at most configured maximum | Minimum idempotency key length | Tunable |
| `API_IDEMPOTENCY_KEY_MAX_LENGTH` | `64` | Integer 16–64, at least configured minimum | Maximum idempotency key length | Tunable |
| `API_IDEMPOTENCY_CLEANUP_BATCH` | `100` | Positive integer | Expired keys removed per batch | Tunable |
| `API_TASKS_PAGE_DEFAULT` | `50` | Integer 1–1000, at most configured maximum | Task page default | Tunable |
| `API_TASKS_PAGE_MAX` | `200` | Integer 1–1000 | Task page ceiling | Tunable |
| `API_ADMIN_READ_LIMIT` | `500` | Integer 1–5000 | Admin list ceiling | Tunable |
| `API_DASHBOARD_LIST_LIMIT` | `50` | Integer 1–200 | Dashboard list ceiling | Tunable |
| `AUTH_SESSION_LIFETIME_SECONDS` | `604800` | Positive integer seconds, deployed requirement seven days | Session lifetime | Tunable |
| `AUTH_OTP_TTL_SECONDS` | `300` | Positive integer seconds | Legacy OTP challenge lifetime, OTP is disabled on the current API | Tunable |
| `AUTH_OTP_MAX_ATTEMPTS` | `5` | Positive integer | Legacy OTP challenge attempt ceiling | Tunable |
| `AUTH_OTP_REQUEST_LIMIT` | `3` | Positive integer | Legacy OTP requests per person per window | Tunable |
| `AUTH_VERIFY_FAILURE_LIMIT` | `10` | Positive integer | Authentication verification failures per window | Tunable |
| `AUTH_RATE_WINDOW_SECONDS` | `900` | Positive integer seconds | Auth record window | Tunable |
| `AUTH_OTP_SOURCE_LIMIT` | `100` | Positive integer | Legacy OTP requests per source per window | Tunable |
| `AUTH_VERIFY_SOURCE_LIMIT` | `300` | Positive integer | Verification requests per source per window | Tunable |
| `AUTH_SOURCE_RATE_WINDOW_SECONDS` | `900` | Positive integer seconds | Source throttle window | Tunable |
| `API_SOURCE_RATE_MAX_RECORDS` | `100000` | Positive integer | Persisted source-rate record ceiling | Tunable |
| `READYZ_EXPECT_DELIVERY` | `false` | Boolean, managed deployment derives true | Require a delivery heartbeat | Tunable |
| `READYZ_EXPECT_WORKER` | `false` | Boolean | Require an ingestion heartbeat | Tunable |
| `READYZ_HEARTBEAT_STALE_MULTIPLIER` | `3` | Positive finite number | Allowed heartbeat age in intervals | Tunable |
| `PRIVACY_NOTICE_VERSION` | `unset` | 1–128 characters, from the approved notice owner, pair with notice file | Revision of the approved privacy notice | Internal |
| `PRIVACY_NOTICE_FILE` | `unset` | Readable UTF-8 file, from the approved notice owner, pair with notice version | Approved privacy text | Internal |
| `FCO_NUDGE_COOLDOWN_SECONDS` | `14400` | Positive integer seconds | Time before another FCO nudge | Tunable |
| `FCO_PENDING_STALE_SECONDS` | `43200` | Positive integer seconds | When an FCO request appears stale | Tunable |
| `ADMIN_ROLES` | `Admin` | Comma-separated role tokens, preserve the approved role matrix | Legacy proposal-review service role override | Tunable |
| `SQLITE_BUSY_TIMEOUT_MS` | `5000` | Positive integer milliseconds | SQLite write-lock wait | Tunable |
| `LOG_LEVEL` | `INFO` | Standard Python severity name | Minimum log severity | Tunable |
| `LOG_FILE` | `unset` | Path for an append log | Log destination | Internal |
| `FESTIVAL_ID` | `default` | Lowercase edition identifier, from the owner | Festival identifier | Internal |
| `FESTIVAL_END_DATE` | `unset` | ISO YYYY-MM-DD, owner-approved | Retention start date | Tunable |
| `RETENTION_MONTHS` | `3` | Positive whole months, governed by DR-07 | Retention duration | Tunable |
| `FEST_NAME` | `unset` | Nonblank text, from the owner | Festival display name | Internal |
| `ALLOWED_EMAIL_DOMAIN` | `unset` | Bare domain, supplied by the institute, required for Google sign-in | Allowed institute email domain | Internal |
| `PUBLIC_BASE_URL` | `unset` | API base URL, HTTPS in production, required for Discord OAuth | Public origin for Discord redirects | Internal |
| `FIREBASE_PROJECT_ID` | `unset` | Firebase console project ID, required for Google sign-in | Expected token audience | Tunable |
| `ASEC_DEV_LOGIN_ENABLED` | `false` | Boolean, loopback synthetic testing only | Enable development login | Tunable |
| `ASEC_DEV_LOGIN_SECRET` | `unset` | Nonblank owner-generated secret, required when dev login is enabled | Synthetic development login credential | Secret |

#### Worker, alerts, Discord and delivery

Explicit legacy ingestion, delivery and Discord integration. Validate with `W`, `L` or `Full` as applicable and an isolated instance. Restart the consuming API, worker or delivery process. Polling and model processing are dormant in managed startup.

| Key | Default | Format or requirement | Purpose | Sensitivity |
|---|---|---|---|---|
| `WORKER_INTERVAL_SECONDS` | `2` | Positive seconds | Worker tick interval | Tunable |
| `WORKER_BACKOFF_MIN_SECONDS` | `1` | Positive seconds | Minimum failed tick retry delay | Tunable |
| `WORKER_BACKOFF_MAX_SECONDS` | `60` | Positive seconds, at least minimum | Maximum failed tick retry delay | Tunable |
| `POLL_SAFETY_MARGIN_SECONDS` | `2` | Nonnegative seconds | Lag of authorized group clock behind a successful poll | Tunable |
| `POLL_ALERT_AFTER_FAILURES` | `5` | Positive integer | Consecutive failed polls before alert | Tunable |
| `ALERT_HEALTH_WINDOW_MINUTES` | `15` | Positive integer minutes | Alert measurement window | Tunable |
| `ALERT_OLDEST_BUCKET_SECONDS` | `900` | Positive integer seconds | Oldest unprocessed bucket alert threshold | Tunable |
| `ALERT_UNKNOWN_SENDER_COUNT` | `10` | Positive integer | Unknown sender alert threshold | Tunable |
| `ALERT_UNMAPPED_COUNT` | `10` | Positive integer | Unmapped source alert threshold | Tunable |
| `ALERT_SILENT_GROUP_MINUTES` | `30` | Positive integer minutes | Group silence alert threshold | Tunable |
| `ALERT_DELIVERY_FAILURE_COUNT` | `10` | Positive integer | Delivery failure alert threshold | Tunable |
| `ALERT_EVENT_HOURS_START` | `08:00` | HH:MM | Event alert window start | Tunable |
| `ALERT_EVENT_HOURS_END` | `23:00` | HH:MM | Event alert window end | Tunable |
| `ALERT_TIME_ZONE` | `Asia/Kolkata` | IANA time zone | Event alert local time zone | Tunable |
| `BUCKET_WINDOW_W_S` | `15` | Positive integer seconds | Base bucket window | Tunable |
| `BUCKET_BURST_GAP_G_S` | `5` | Positive integer seconds | Burst gap threshold | Tunable |
| `BUCKET_MAX_DURATION_M_S` | `30` | Positive integer seconds, at least base window | Maximum bucket duration | Tunable |
| `BUCKET_CLOSE_GRACE_C_S` | `2` | Positive integer seconds | Bucket close grace | Tunable |
| `DISCORD_BOT_TOKEN` | `unset` | Nonblank protected Bot token from Discord, required for bot operations | Bot credential | Secret |
| `DISCORD_PAGE_LIMIT` | `100` | Integer 1–100 | Messages per poll page | Tunable |
| `DISCORD_TIMEOUT_SECONDS` | `10` | Positive seconds | Discord HTTP timeout | Tunable |
| `DISCORD_MAX_ATTEMPTS` | `4` | Positive integer | Discord request attempt ceiling | Tunable |
| `DISCORD_BACKOFF_BASE_SECONDS` | `1` | Positive seconds | Initial Discord retry delay | Tunable |
| `DISCORD_BACKOFF_MAX_SECONDS` | `30` | Positive seconds, at least base | Maximum Discord retry delay | Tunable |
| `DISCORD_POLL_INTERVAL_SECONDS` | `2` | Positive seconds | Poll interval | Tunable |
| `DISCORD_MAX_PAGES` | `10` | Positive integer | Pages per poll | Tunable |
| `DISCORD_ALLOWED_BOT_USER_IDS` | `unset` | Comma-separated decimal user IDs, from Discord | Bot senders allowed in ingestion | Internal |
| `DISCORD_GUILD_ID` | `unset` | Decimal guild ID, from Discord, required for integration | Discord target guild | Internal |
| `DISCORD_CLIENT_ID` | `unset` | Decimal application ID, from Discord, required for OAuth and command registration | Discord OAuth application | Internal |
| `DISCORD_CLIENT_SECRET` | `unset` | Protected OAuth client secret, from Discord, required for OAuth | Discord OAuth credential | Secret |
| `DISCORD_PUBLIC_KEY` | `unset` | 64 hex characters, from Discord, required for interactions | Public verification key | Internal |
| `DISCORD_OAUTH_STATE_TTL_SECONDS` | `600` | Positive integer seconds | OAuth state lifetime | Tunable |
| `FCM_SERVICE_ACCOUNT_JSON` | `unset` | Protected service-account JSON, from project owner, required for FCM | FCM credential input | Secret |
| `FCM_SERVICE_ACCOUNT_FILE` | `unset` | Protected path to the same JSON, required by legacy Linux credential wrapper | Supplies inline JSON to FCM process | Internal |
| `FCM_PROJECT_ID` | `credential project ID` | Matching Firebase project ID, from Firebase | FCM destination project | Internal |
| `ASEC_PUSH_PROVIDER` | `fcm` | fcm, simulated or off under safety guards | Selects notification transport | Tunable |
| `NOTIFICATION_MAX_ATTEMPTS` | `5` | Positive integer | Delivery attempt ceiling | Tunable |
| `NOTIFICATION_BACKOFF_BASE_SECONDS` | `5` | Positive seconds | First delivery retry delay | Tunable |
| `NOTIFICATION_BACKOFF_MAX_SECONDS` | `300` | Positive seconds, at least base | Maximum delivery retry delay | Tunable |
| `NOTIFICATION_BATCH_LIMIT` | `50` | Positive integer | Deliveries per tick | Tunable |
| `NOTIFICATION_CLAIM_LEASE_SECONDS` | `300` | Positive seconds | Delivery claim recovery lease | Tunable |

#### AI adapters and evaluation

Explicit legacy pipeline or protected offline evaluation. Source is the approved model host or local evaluation plan. Run `Full` including the AI settings and adapter tests, or `E` for evaluation. Restart the worker or rerun evaluation as applicable.

| Key | Default | Format or requirement | Purpose | Sensitivity |
|---|---|---|---|---|
| `RELEVANCE_MAX_MESSAGES_PER_CALL` | `40` | Positive integer | Maximum messages in a relevance part | Tunable |
| `PROPOSAL_MAX_CANDIDATES_PER_CALL` | `20` | Positive integer | Maximum candidate messages in a proposal part | Tunable |
| `PROPOSAL_ELIGIBLE_ROLES` | `AH, Head` | Comma-separated role names, preserve the approved role matrix | Roles eligible to generate proposals | Tunable |
| `PROPOSAL_REQUIRE_SOURCE_VERTICAL_MEMBERSHIP` | `true` | Boolean | Require eligible senders to belong to the source vertical | Tunable |
| `AI_BASE_URL` | `unset` | HTTP(S) base URL, required per stage unless overridden | Shared model host | Internal |
| `AI_API_KEY` | `unset` | Protected model host API key | Shared request credential | Secret |
| `AI_MODEL_ID` | `unset` | Nonblank model ID, required per stage unless overridden | Shared model ID | Tunable |
| `AI_PROMPT_VERSION` | `unset` | Nonblank prompt version identifier | Shared prompt provenance | Internal |
| `AI_TIMEOUT_SECONDS` | `10` | Positive finite seconds | Adapter request deadline | Tunable |
| `AI_MAX_ATTEMPTS` | `3` | Positive integer | Adapter attempt ceiling | Tunable |
| `AI_RELEVANCE_BASE_URL` | `shared base URL` | HTTP(S) base URL | Relevance-only host | Internal |
| `AI_RELEVANCE_API_KEY` | `shared API key` | Protected model host API key | Relevance-only credential | Secret |
| `AI_RELEVANCE_MODEL_ID` | `shared model ID` | Nonblank model ID | Relevance-only model | Tunable |
| `AI_RELEVANCE_PATH` | `/v1/relevance` | Relative endpoint path starting with / | Relevance route | Internal |
| `AI_PROPOSAL_BASE_URL` | `shared base URL` | HTTP(S) base URL | Proposal-only host | Internal |
| `AI_PROPOSAL_API_KEY` | `shared API key` | Protected model host API key | Proposal-only credential | Secret |
| `AI_PROPOSAL_MODEL_ID` | `shared model ID` | Nonblank model ID | Proposal-only model | Tunable |
| `AI_PROPOSAL_PATH` | `/v1/proposals` | Relative endpoint path starting with / | Proposal route | Internal |
| `ASEC_EVAL_SET_PATH` | `unset` | Protected dataset path outside Git, required absent an explicit dataset argument | Evaluation input from approved masked dataset | Internal |

#### Standalone model service

Process environment for `python -m model_service serve` (legacy Linux model unit reads its configured environment file). Validate with `M` and local test startup. Restart model service to apply. Source is the standalone model operator. Keep the service dormant in managed deployment.

| Key | Default | Format or requirement | Purpose | Sensitivity |
|---|---|---|---|---|
| `MODEL_SERVICE_MODE` | `fake` | fake or ollama | Backend selection | Tunable |
| `MODEL_SERVICE_HOST` | `127.0.0.1` | Bind address | Model service listener address | Tunable |
| `MODEL_SERVICE_PORT` | `9000` | Integer 0–65535, 0 means ephemeral | Model service listener port | Tunable |
| `MODEL_SERVICE_API_KEY` | `unset` | Protected shared request key | Optional model service authentication | Secret |
| `MODEL_SERVICE_PROMPT_VERSION` | `prompt-v2` | prompt-v followed by digits and optional letters/digits/periods/underscores/hyphens | Selects versioned prompt files | Tunable |
| `MODEL_SERVICE_OLLAMA_URL` | `http://127.0.0.1:11434` | Ollama base URL | Local model host | Internal |
| `MODEL_SERVICE_OLLAMA_MODEL` | `qwen2.5:3b` | Installed Ollama model name or tag | Upstream model | Tunable |
| `MODEL_SERVICE_OLLAMA_NUM_CTX` | `4096` | Positive integer | Upstream context tokens | Tunable |
| `MODEL_SERVICE_OLLAMA_NUM_PREDICT` | `1024` | Positive integer | Upstream output-token cap | Tunable |
| `MODEL_SERVICE_OLLAMA_KEEP_ALIVE` | `5m` | Ollama duration string | How long the loaded model is kept resident | Tunable |
| `MODEL_SERVICE_OLLAMA_TIMEOUT_SECONDS` | `60` | Positive finite seconds | Ollama request timeout | Tunable |
| `MODEL_SERVICE_FAKE_MODEL_ID` | `fake-model` | Nonblank identifier | Fake-mode provenance | Internal |
| `MODEL_SERVICE_MAX_BODY_BYTES` | `262144` | Positive integer bytes | Request body limit | Tunable |
