# Managed deployment

Each festival edition has an independent database and protected configuration. Use `D:\ASEC` for source and `D:\ASEC-Local` for configuration and operational data. Select every managed backend command with `--profile`. The backend reads the selected TOML and its sibling `secrets.env`. It rejects ambient overrides for profile-owned keys.

```text
D:\ASEC\
  backend\  app\  deploy\  docs\  tests\
D:\ASEC-Local\
  shared\firebase\
  deployments\<festival-edition-id>\
    deployment.toml  secrets.env  data\  roster\  backups\  logs\
  testing\
    deployment.toml  secrets.env  android-debug.json  data\  backups\  logs\
```

## New edition

Use the [profile example](../deploy/deployment.toml.example) and the [private settings example](../deploy/secrets.env.example) for the complete managed schema. The legacy environment example describes the standalone service and tooling settings. Keep those settings out of managed `secrets.env`.

```powershell
Set-Location D:\ASEC
$python = 'D:\ASEC\.venv\Scripts\python.exe'
$edition = 'my-fest-2027'
$localRoot = 'D:\ASEC-Local'
$deploymentRoot = Join-Path $localRoot "deployments\$edition"
$profile = Join-Path $deploymentRoot 'deployment.toml'
& $python -m backend deployment-init --root $localRoot --id $edition
```

`deployment-init` adds `deployments\<edition>` beneath the supplied base. Choose a new edition ID for every festival. Configure the scaffolded profile using [the example](../deploy/deployment.toml.example).

| Setting | Field or protected location |
|---|---|
| Festival name and edition | `[festival].name` and `[festival].id` in `deployment.toml` |
| Environment and institute sign-in | `[festival].environment`, `allowed_email_domain` and `timezone` |
| Backend HTTPS address | `[backend].public_url`. Use a valid TLS certificate and reverse proxy. Keep `host = "127.0.0.1"` behind a local proxy. |
| Database and backups | `[database].path` and `[database].backup_directory`. Relative paths resolve from the profile directory. |
| Firebase and Google OAuth | `[firebase].project_id`, `google_web_client_id`, and `client_config`. Place the matching public Android `google-services.json` under `shared\firebase` or an edition-specific protected path. Configure the package and app signing SHA fingerprints in the intended Firebase project, and enable Google as a sign-in provider. |
| Firebase server credentials | `[firebase].service_account` points to a protected server credential file. The app export uses public settings. |
| Notifications | `[modules].notifications = "fcm"` uses the selected Firebase project and service credential. Simulated delivery is for the testing profile only. |
| Discord | Set `[discord].enabled`, `guild_id`, `client_id` and `public_key` when enabling Discord. Add `DISCORD_BOT_TOKEN` and `DISCORD_CLIENT_SECRET` to the protected sibling `secrets.env`. |
| Proxy policy and rate limits | Set `[policy].trusted_proxy_cidrs` to the actual proxy path. Keep the generated `API_RATE_LIMIT_HMAC_KEY` in `secrets.env`. |
| Retention and notice | Set the approved `[policy]` retention and privacy notice fields for the edition. |
| Dormant modules | Keep `[modules].ai = false` and `dev_login = false` in deployed environments. |

Give the service account access to the profile, credentials and its operational directories. Restrict the credentials and real roster files to authorized operators. Use distinct profiles, databases and provider settings for testing, staging and production.

### Local environment inventory

All paths in the table are relative to the indicated root. Use a fresh generated Android JSON filename for each export.

| Setting | Testing under `D:\ASEC-Local\testing` | Staging under `D:\ASEC-Local\deployments\asec-staging` | Production under `D:\ASEC-Local\deployments\fest2027` |
|---|---|---|---|
| Authoritative settings | `deployment.toml`, `secrets.env` | `deployment.toml`, `secrets.env` | `deployment.toml`, `secrets.env` |
| Database | `data\test.db` | `data\asec.db`, intended destination | `data\asec.db`, intended destination pending confirmation of the existing database |
| Android export | `android-debug.json` or a fresh equivalent | Export to `android-release.json` | Export to `android-release.json` |
| Backend address | `http://localhost:8765` via ADB reverse | Public HTTPS address pending, internal bind `127.0.0.1:8766` | Recovered public HTTPS address in the profile, internal bind `127.0.0.1:8765` |
| Firebase client | None | `firebase\google-services.json`, pending staging registration | `firebase\google-services.json`, recovered and matched to the profile |
| Firebase server | None | `firebase\service-account.json`, pending staging credentials | `firebase\service-account.json`, pending matching existing credentials |
| Notifications | Simulated | FCM, staging project | FCM, production project |
| Discord | Disabled | Disabled, optional isolated staging application and guild | Disabled, original bot token retained privately |
| Roster | Synthetic records seeded in the database | `roster\` for consenting test participants | `roster\` for protected festival inputs |
| Backups and logs | `backups\`, `logs\asec.log` | `backups\`, `logs\asec.log` | `backups\`, `logs\asec.log` |
| Signing | Repository debug key | Separate non-production key pending | Existing external Gradle user properties and protected release keystore |

The original `D:\ASEC\.env` is a legacy record. Managed commands do not source it. A byte-for-byte private backup is at `D:\ASEC-Local\private-backups\fest2027.legacy.env`. Maintain the production Android Firebase client file under the production deployment directory. The ignored historical copy under `app\android\app` is preserved. The managed Gradle build selects the client file in the Android export.

### Legacy migration reference

| Legacy key | Managed destination | Recovery |
|---|---|---|
| `ASEC_PRODUCTION` | `deployment.toml` → `festival.environment` | Production selection recovered. The loader also enables production security guards for staging. |
| `ASEC_DB_PATH` | `deployment.toml` → `database.path` | Original field was empty. Confirm the actual database with its owner before pointing the profile at it or initializing a fresh database. |
| `FESTIVAL_ID` | `deployment.toml` → `festival.id` | Recovered. |
| `FEST_NAME` | `deployment.toml` → `festival.name` | Recovered. |
| `ALLOWED_EMAIL_DOMAIN` | `deployment.toml` → `festival.allowed_email_domain` | Recovered for production. Staging uses the same institute sign-in policy with a separate roster. |
| `FIREBASE_PROJECT_ID`, `FCM_PROJECT_ID` | `deployment.toml` → `firebase.project_id` | Both matched the production client file. A managed profile uses one Firebase project for verification and delivery. |
| `PUBLIC_BASE_URL` | `deployment.toml` → `backend.public_url` | HTTPS value recovered. Hosting and certificate availability require live verification. |
| `API_RATE_LIMIT_HMAC_KEY` | `secrets.env` → `API_RATE_LIMIT_HMAC_KEY` | Existing production and testing keys preserved. A separate staging key was created. |
| `API_TRUSTED_PROXY_CIDRS` | `deployment.toml` → `policy.trusted_proxy_cidrs` | Recovered for production. Confirm it against the proxy before activation. |
| `DISCORD_GUILD_ID`, `DISCORD_CLIENT_ID`, `DISCORD_PUBLIC_KEY` | `deployment.toml` → `discord.guild_id`, `discord.client_id`, `discord.public_key` | Original fields were empty. Required only if Discord is enabled. Obtain the guild ID from the target server and the application ID and public key from the Discord Developer Portal. |
| `DISCORD_BOT_TOKEN`, `DISCORD_CLIENT_SECRET` | `secrets.env` → same names | Bot token recovered. Client secret was empty. Obtain the existing application's OAuth client secret from its protected records if Discord is needed. |

The managed FCM sender requires the project-matched service-account JSON explicitly selected by `firebase.service_account`. Google application-default user credentials, metadata credentials and the legacy Linux `FCM_SERVICE_ACCOUNT_FILE` wrapper do not supply that field. If the existing matching private file cannot be located, the Firebase project owner must provide an approved credential for the protected path. Keep all server credentials outside the Android configuration.

### Settings and lifecycle

| File or key group | When changes take effect |
|---|---|
| `festival.*`, `database.*`, `logging.*` and `policy.*` | Restart the API and delivery worker that use the profile. A database path change also needs a matching edition identity. Re-export and rebuild the synthetic APK if its exported festival metadata or identities change. |
| `backend.host`, `backend.port`, `backend.allow_non_loopback` | Restart the API and update the reverse proxy when applicable. |
| `backend.public_url` | Restart the API, update TLS/routing, regenerate Android settings and rebuild. Update Discord endpoint and redirect URLs if enabled. |
| `firebase.project_id`, `firebase.google_web_client_id`, `firebase.client_config` | Regenerate Android settings and rebuild. Restart API and delivery when the selected project changes. A package or signing certificate change requires Android registration and a refreshed client file for that environment. |
| `firebase.service_account`, `modules.notifications` | Restart the delivery worker and restart the API after a managed profile change. The service account stays on the backend. |
| `modules.dev_login`, `ASEC_DEV_LOGIN_SECRET`, `API_RATE_LIMIT_HMAC_KEY` | Restart the API. The dev login secret stays in `secrets.env`. |
| `discord.*`, `DISCORD_BOT_TOKEN`, `DISCORD_CLIENT_SECRET` | Restart the API and any Discord-consuming process. Re-register the guild command when enabling it or targeting a different application or guild. |
| `ASEC_ANDROID_CONFIG` | Required for managed Android builds. Point it to the fresh JSON export from the selected profile. |
| `ASEC_RELEASE_STORE_FILE`, `ASEC_RELEASE_STORE_PASSWORD`, `ASEC_RELEASE_KEY_ALIAS`, `ASEC_RELEASE_KEY_PASSWORD` | Required for release builds. Their external Gradle properties are `asecReleaseStoreFile`, `asecReleaseStorePassword`, `asecReleaseKeyAlias`, and `asecReleaseKeyPassword`. Rebuild for signing changes. Preserve the production signing identity for updates. |
| `versionName`, `versionCode` | Required in `app\android\release-version.properties`. Rebuild after a version change. |

### Provider registration and build readiness

Synthetic builds use `com.asec.app.debug` and have no Firebase project. Production uses the recovered `com.asec.app` registration and its existing signing identity. In the production Firebase Console, use **Project settings → Service accounts** to identify the matching project and approved server account. First locate an existing protected copy of the service-account JSON. If none can be recovered, the project owner must approve a new private key for an account authorized to send FCM messages. Place the file at `D:\ASEC-Local\deployments\fest2027\firebase\service-account.json` and restrict access to the backend operator and service account.

For staging, use a separate Firebase project and enable **Authentication → Sign-in method → Google**. Under **Project settings → Your apps**, register Android package `com.asec.app.staging` and add the staging signer's SHA-1 `60:AF:0D:EC:C1:E6:1A:D2:7A:8C:5E:03:08:79:8A:E8:38:4F:79:F1` and SHA-256 `E2:1D:E7:BA:04:22:AA:13:3C:84:4C:B1:74:B9:2D:59:0F:D2:65:48:CF:D5:5F:87:72:25:81:76:DF:E2:FF:55`. The Android OAuth client must pair that package and SHA-1. Download the refreshed client JSON to `D:\ASEC-Local\deployments\asec-staging\firebase\google-services.json`. Set `firebase.project_id` and `firebase.google_web_client_id` in the staging profile to the project and its web OAuth client from the matching Android configuration. Place the staging FCM service-account JSON beside the client file as `service-account.json`. Configure `backend.public_url` with an HTTPS hostname reachable by volunteer phones and send traffic through the proxy to the staging bind port 8766.

The Android export checks the public settings independently of backend credentials. It binds the output to the source profile and Firebase file hashes. Gradle checks the selected package, environment and signing certificate before bundling. The staging `--compile-only` export uses a reserved `.invalid` URL and contains no Firebase settings. Backend `doctor`, live provider verification and physical acceptance are separate readiness checks.

The loader also refuses a Firebase project shared by staging and production profiles under the same managed deployment root. Keep the projects separate when deploying to different hosts. [Firebase Google Sign-In configuration](https://firebase.google.com/docs/auth/android/google-signin), [FCM HTTP v1 credentials](https://firebase.google.com/docs/cloud-messaging/send/v1-api).

After configuring the profile:

```powershell
& $python -m backend --profile $profile db-init
& $python -m backend --profile $profile doctor
& $python -m backend --profile $profile db-status
```

Load real verticals and roster as described in [Database](DATABASE.md), then follow [Operations](OPERATIONS.md) and [Android release](RELEASE.md).

## Optional Discord

Configure the Discord application interaction endpoint at `https://<configured-hostname>/discord/interactions` and its OAuth redirect URL at `https://<configured-hostname>/auth/discord/callback`. Use the configured guild and the same app ID as the managed profile. Register the guild command after the owner enables and verifies the application.

```powershell
Set-Location D:\ASEC
& $python scripts/register_discord_commands.py --profile $profile
```

The API serves the linking and interaction routes. The standard managed startup consists of API and delivery. Live Discord ingestion and the AI pipeline remain dormant in this deployment.

## Switching editions

Stop the current API, delivery and scheduled database users using [Operations](OPERATIONS.md). Use the ID of an independently initialized edition.

```powershell
Set-Location D:\ASEC
$python = 'D:\ASEC\.venv\Scripts\python.exe'
$edition = Read-Host 'Enter the initialized festival edition ID'
$deploymentRoot = "D:\ASEC-Local\deployments\$edition"
$profile = Join-Path $deploymentRoot 'deployment.toml'
& $python -m backend --profile $profile db-status
& $python -m backend --profile $profile doctor
$env:ASEC_ANDROID_CONFIG = Join-Path $deploymentRoot ('android-release-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.json')
& $python -m backend --profile $profile android-config --to $env:ASEC_ANDROID_CONFIG
```

Confirm the edition in `db-status` and the intended HTTPS endpoint and Firebase project in the Android export. Start both services with that same profile, build the corresponding Android release, and verify sign-in and notification routing. Keep the former edition's profile, database and verified backups together. For an existing installation upgrade, use the database guide before starting either service.

For the synthetic rehearsal, the debug app uses http://localhost:8765 via ADB reverse and the verified synthetic database. Do not start an AI worker for normal deployment.
