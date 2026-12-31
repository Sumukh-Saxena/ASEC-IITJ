# Deployment configuration reference

Follow the [owner guide](OWNER_GUIDE.md) for the setup sequence. Both operational modes use these files under one configurable private root. The Windows wrapper defaults to `D:\ASEC-Local` and accepts `-LocalRoot`. Production defaults to edition `fest2027`; `-Edition` selects the approved festival edition.

| Location under the private root | Purpose |
|---|---|
| `shared/providers.toml` | HTTPS endpoint, bind, trusted proxy addresses, Firebase and Discord application settings |
| `shared/secrets.env` | Shared Discord bot token and OAuth client secret |
| `shared/firebase/google-services.json` | Public Android Firebase settings from the existing project |
| `shared/firebase/service-account.json` | Private FCM credential for that project |
| `deployments/testing/deployment.toml` | Testing festival identity, private guild and storage settings |
| `deployments/fest2027/deployment.toml` | Production festival identity, actual guild and storage settings |
| `deployments/<edition>/secrets.env` | Generated or recovered rate-limit key for that edition |
| `deployments/<edition>/{data,backups,roster,logs}` | Mode-specific database, verified backups, roster inputs and restricted logs |
| `artifacts/asec-release.apk` | Verifiable signed APK for the same embedded client configuration |

## Shared settings

| Field | Status and format |
|---|---|
| `backend.public_url` | Required HTTPS base URL, including any public reverse proxy port or path where applicable. Both Discord endpoint URLs and the APK use this URL. |
| `backend.host`, `backend.port` | Default `127.0.0.1` and `8765`. Set `allow_non_loopback = true` only for an explicitly protected private upstream bind. |
| `backend.trusted_proxy_cidrs` | Only the sources that can legitimately set forwarded client addresses. Use `127.0.0.1/32` for the default local proxy. TLS termination, DNS and certificate renewal are host setup. |
| `firebase.project_id` | Existing Firebase project ID. It must match the client and server JSON. |
| `firebase.google_web_client_id` | Google OAuth type 3 Web client ID ending in `.apps.googleusercontent.com`. It must match the app entry in the client JSON. |
| `firebase.client_config`, `firebase.service_account` | Required paths relative to the shared file or absolute. Use the existing project, `com.asec.app` Firebase app, Google provider and certificate registration. |
| `discord.client_id`, `discord.public_key` | Discord application's decimal ID and 64 hexadecimal character verification key. |
| `DISCORD_BOT_TOKEN`, `DISCORD_CLIENT_SECRET` | Required secrets in shared `secrets.env`. One literal `KEY=VALUE` per line, with optional matching quotes. Enter directly in the protected file. |
| Discord provider settings | Register `/auth/discord/callback` in OAuth2 Redirects and `/discord/interactions` as the Interactions Endpoint URL, both on the shared HTTPS URL. Install with `bot` and `applications.commands` in the selected guild. Linking requests only `identify` and checks guild membership through the bot. |

[Firebase setup](https://firebase.google.com/docs/auth/android/google-signin), [FCM API](https://firebase.google.com/docs/cloud-messaging/send/v1-api), [Discord application setup](https://docs.discord.com/developers/quick-start/getting-started).

## Mode-specific settings

| Field | Status and format |
|---|---|
| `festival.id`, `festival.name` | Required edition identity and human-readable name. The ID uses 1–64 lowercase letters, digits, dots, underscores, or hyphens and begins with a letter or digit. Keep the ID stable after database creation. |
| `festival.environment`, `festival.shared_config` | `testing` or `production`, and `../../shared/providers.toml` when using the default directory structure. |
| `festival.timezone`, `festival.allowed_email_domain` | Required IANA time zone and bare institute domain. The scaffold uses `Asia/Kolkata`. Use the domain for the selected roster’s Google accounts. |
| `database.path`, `database.backup_directory` | Required paths, relative to the mode file or absolute. Scaffolding uses `data/asec.db` and `backups`. Never select the other mode’s database or backups. |
| `discord.guild_id` | Required decimal guild ID unique to the mode. The Production value can be supplied when Production is prepared. |
| `logging.directory`, `logging.level` | Defaults `logs` and `INFO`. Keep operational logs private. |
| `policy.privacy_notice_file`, `policy.privacy_notice_version` | Optional configuration pair. Use the approved UTF-8 notice and its version when configuring consent. Review before collecting participant data. |
| `policy.festival_end_date`, `policy.retention_months` | Optional ISO date and whole months. The default is three months after the declared end date (DR-07). |
| `API_RATE_LIMIT_HMAC_KEY` | Required in the mode’s `secrets.env`. Generated on initialization, individually per mode. Preserve an existing valid key when migrating the same mode. |
| `modules` | Leave empty for operational use. FCM is selected, development authentication is disabled, and AI stays dormant. |

Managed services derive the internal backend variables from these settings. Runtime defaults for SQLite, auth and session lifetime, request limits, idempotency, FCO timing, pagination, notification retries, Discord transport and readiness are defined in [backend/config.py](../backend/config.py). The environment-based workbench commands cover internal tests and engineering utilities. The AI, source polling and proposal configuration are dormant and need no provider keys.

Testing and Production are the operational modes. The database reader recognizes historical staging identities for backup inspection. New profiles use the two modes above. The loopback Android sandbox is an isolated synthetic Testing profile.

## Browser provider setup

The current public web entry point is [ASEC Web](https://sumukh.tailbd2a58.ts.net/app/). Its path is `/app/` under `backend.public_url`; Testing and Production share the configured origin and run one mode at a time. The browser uses the same backend and SQLite database as Android within the selected mode.

1. **Google Cloud → Google Auth Platform → Clients.** In the existing project, select or create a Web application OAuth client. Keep the Android client registration and signing fingerprints. Add `https://sumukh.tailbd2a58.ts.net` as an authorized JavaScript origin and `https://sumukh.tailbd2a58.ts.net/app/auth/google/callback` as an authorized redirect URI. Put the web client ID in `[web].google_client_id` and put its client secret in the protected shared `secrets.env` as `ASEC_WEB_GOOGLE_CLIENT_SECRET`. If a separate web client is used, authorize it as a Google provider client in the same Firebase Authentication project.
2. **Firebase Console → Project settings → General.** Register a Web app in the existing project. Copy its `apiKey`, `appId`, and `messagingSenderId` to `[web].firebase_api_key`, `[web].firebase_app_id`, and `[web].firebase_sender_id`. Under **Authentication → Settings → Authorized domains**, add `sumukh.tailbd2a58.ts.net`. Keep the Google provider enabled.
3. **Firebase Console → Project settings → Cloud Messaging → Web configuration → Web Push certificates.** Generate or select the project VAPID key pair and put the **public** key in `[web].firebase_vapid_key`. In the same Google Cloud project enable the **FCM Registration API** if needed. The existing worker uses the existing FCM HTTP v1 credential. Browser push settings remain unavailable until all three web push fields are supplied.
4. **Discord Developer Portal → existing application → OAuth2 → Redirects.** Keep the Android callback `https://sumukh.tailbd2a58.ts.net/auth/discord/callback` and add the browser callback `https://sumukh.tailbd2a58.ts.net/app/auth/discord/callback`. The browser confirmation stays within the installed app's scope and is bound to the active browser session. Keep `https://sumukh.tailbd2a58.ts.net/discord/interactions` as the Interactions Endpoint URL.
5. Put the web provider values in shared `providers.toml` using [providers.toml.example](../deploy/providers.toml.example). Set `dist = "../../artifacts/web"` under `[web]` in the selected edition's `deployment.toml` when using the default directory layout. Run `BuildWeb` then `Start` for that edition. The wrapper checks the PWA manifest over the backend's public HTTPS origin during startup. The HTML shell and immutable assets are served only under `/app/`.

### Testing behind a separate HTTPS proxy

Keep the existing `[backend].public_url` for the Android API, Android Discord OAuth callback, and Discord interactions. Keep the public Firebase SDK values in shared `[web]` and put the following settings in **Testing's** `deployment.toml`. Use the actual proxy alias and a path to the local web build on the selected host.

```toml
[web]
dist = "../../artifacts/web"
public_url = "https://testing-browser.example"
proxy_path = "/_asec_testing_web"
```

Configure a catch-all external rewrite at the proxy to `<backend.public_url><proxy_path>/:path*`. The prefix is served only by the edition that enables it. Leave it out of Production. Forward cookies and the browser's original `Origin` header, honor upstream cache directives, and leave CDN caching off for private responses. The backend checks the configured browser origin and never uses forwarded host headers to choose OAuth callbacks.

Add the proxy's HTTPS origin and `/app/auth/google/callback` to the Google web OAuth client. Add the bare hostname to Firebase Authentication's authorized domains and `https://<proxy-host>/app/auth/discord/callback` to the existing Discord OAuth redirects. Keep the existing Android callback and Discord Interactions Endpoint URL. Store the selected Google web client's secret as `ASEC_WEB_GOOGLE_CLIENT_SECRET` in shared `secrets.env`. The app shell and readiness endpoints can be checked while that secret is pending. Browser Google sign-in requires it.

### Controlled migration for existing deployments

Migration `0055_web_sessions_and_push.sql` adds optional session links to Discord OAuth states and push endpoints and records terminal delivery outcomes per endpoint. The existing Android session and endpoint fields remain valid. Apply separately to each selected deployment under the normal maintenance procedure, with services stopped. The following example is for Testing.

```powershell
.\deploy\windows\Invoke-Asec.ps1 -Environment testing -Action Stop
.\deploy\windows\Invoke-Asec.ps1 -Environment testing -Action Backup
.\deploy\windows\Invoke-Asec.ps1 -Environment testing -Action Migrate -DryRun
.\deploy\windows\Invoke-Asec.ps1 -Environment testing -Action Migrate
.\deploy\windows\Invoke-Asec.ps1 -Environment testing -Action DatabaseStatus
.\deploy\windows\Invoke-Asec.ps1 -Environment testing -Action BuildWeb
.\deploy\windows\Invoke-Asec.ps1 -Environment testing -Action Start
```

For Production use the actual production edition, with `-AllowProduction` on the actions that require it. Verify the backup and migration output before starting the upgraded services. The installed web shell caches public static assets only. Foreground and background push depend on the browser and permission, with physical iPhone delivery requiring a separate acceptance run. The current transport is FCM Web under EIR-04.

## Move to another machine

1. Stop the active mode, produce a verified backup, and record its database identity, migration state, proxy configuration, and service account permissions. Preserve the original.
2. Install the same repository revision and Python dependencies on the new host. Copy the private root securely, including the mode profiles, databases or verified backups, rosters, notices, rate-limit keys and shared credentials. For a cold copy, ensure all SQLite writers are stopped and include any outstanding SQLite sidecar files. Alternatively, restore to a fresh path using the [managed recovery procedure](DATABASE.md).
3. Restrict the new private root to the service operator. Preserve relative paths or update absolute paths for the new host. Use `-LocalRoot` on Windows. On Linux, point both service overrides at the same selected profile and permit the service account to read the shared directory.
4. Move the HTTPS route for the same hostname to the new host. For a `.ts.net` URL, coordinate the device name and Funnel in the same tailnet before taking the old route down. Verify TLS and connectivity from an external network. Update the Discord callback and interaction URLs only if the public URL changes.
5. Run configuration validation, database status and HTTPS health. Start only the selected mode and verify sign-in, FCM and Discord. Reuse the existing APK if the embedded hostname and Firebase client settings are unchanged. For a future Android build on the new machine, transfer the existing signing identity securely and set its external Gradle properties there.
6. For a proxied Testing edition, build or transfer the web artifacts and set the edition's `web.dist` path. Point the external rewrite at the new reachable backend and the same Testing-only `web.proxy_path`. Keep `web.public_url` and the corresponding provider registrations if retaining the browser hostname. On Windows use the managed wrapper. On Linux set the edition's profile path in the managed service overrides described in [Operations](OPERATIONS.md). Verify readiness at both hostnames, the PWA manifest and worker, and a protected API response with `Cache-Control: no-store`.
