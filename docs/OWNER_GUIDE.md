# ASEC owner guide

Testing and Production share one HTTPS server, Firebase project, Discord application, and signed Android release. Each has its own database, roster, Discord guild, and rate-limit key. Run one mode at a time.

## 1. Configure the shared services

```powershell
Set-Location D:\ASEC
$asec = '.\deploy\windows\Invoke-Asec.ps1'
& $asec -Environment Testing -Action Initialize
```

On a new host this makes the protected configuration and generates the rate-limit key. A second invocation after configuration initializes the Testing database.

Use the public HTTPS hostname of the final server in `D:\ASEC-Local\shared\providers.toml`. Its proxy should terminate TLS and forward to `127.0.0.1:8765`. Check access from campus Wi-Fi, cellular data, and Discord.

In the [Firebase Console](https://console.firebase.google.com/), choose the existing project. Under **Authentication → Sign-in method**, verify Google is enabled. Under **Project settings → General → Your apps**, select `com.asec.app`, verify the release certificate fingerprints, and download `google-services.json`. Use the matching Web OAuth client ID. Save the public JSON in `shared\firebase` and the existing service-account JSON beside it as `service-account.json`. Verify Firebase Cloud Messaging API and the service account’s sending permissions in [Google Cloud Console](https://console.cloud.google.com/).

In the [Discord Developer Portal](https://discord.com/developers/applications), open the existing app. Put the Application ID and Public Key from **General Information** in the shared `[discord]` table, and put the bot token and OAuth client secret in shared `secrets.env`. Under **OAuth2 → Redirects**, register `<HTTPS URL>/auth/discord/callback`. When the backend is public, set **General Information → Interactions Endpoint URL** to `<HTTPS URL>/discord/interactions`. Install the bot in the private Testing guild with `bot` and `applications.commands` scopes. In Discord enable **User Settings → Advanced → Developer Mode**, then right-click the server and choose **Copy Server ID**. Put the decimal ID in `[discord].guild_id` in the Testing profile.

See the [configuration reference](DEPLOYMENT.md) for field formats, privacy and retention, and [Android release](RELEASE.md) for the existing signing configuration.

## 2. Initialize Testing

Use consenting institute accounts. Their Google emails must match their roster roll numbers under the configured domain. Eight accounts cover the role rehearsal across two verticals. Use one Admin, one FC and one FCO. Give each vertical a separate Head and AH, and set the AH to report to that Head. Add one Volunteer with a reporting line to the AH in each vertical where needed. Add a second Volunteer to test simultaneous claims or distinct volunteer recipients.

```powershell
$testing = 'D:\ASEC-Local\deployments\testing'
& $asec -Environment Testing -Action Validate
& $asec -Environment Testing -Action Initialize
& $asec -Environment Testing -Action RosterImport -Roster "$testing\roster\roster.csv" -Verticals "$testing\roster\verticals.csv"
& $asec -Environment Testing -Action DatabaseStatus
```

See [roster CSV formats](DATABASE.md).

## 3. Start Testing

```powershell
& $asec -Environment Testing -Action Start
& $asec -Environment Testing -Action Health
& .\.venv\Scripts\python.exe scripts/register_discord_commands.py --profile "$testing\deployment.toml"
```

Register the command after importing the verticals. Use the [Caddy example](../deploy/Caddyfile.example) or the approved HTTPS proxy for the host. On an authorized Windows Tailscale Funnel host, an administrator can run `tailscale funnel --bg http://127.0.0.1:8765`. Check HTTPS from cellular data as well as on the server.

## 4. Build and install the APK

```powershell
& $asec -Environment Testing -Action Build -ShortPath
```

Transfer `D:\ASEC-Local\artifacts\asec-release.apk` privately and open it to install normally. Verify the checksum before distributing it. Both modes use package `com.asec.app`. Rebuild after changing the embedded HTTPS endpoint, Firebase/Google client settings, or Android code.

To change the appearance bundled in the same release, edit `defaultTheme` in [`app/src/theme/festivalAppearance.ts`](../app/src/theme/festivalAppearance.ts) and rebuild with the command above. Put replacement presets and art through the [festival appearance checks](FESTIVAL_APPEARANCE.md) before distribution. On a handset, choose **Settings → Appearance → Reset to festival default** to verify the newly embedded default if a local preference already exists.

For an authorized USB-connected handset, install an upgrade with `adb install -r D:\ASEC-Local\artifacts\asec-release.apk`.

## 5. Verify with one phone

1. Sign in as each roster role in turn. Check the permitted views and operations. Sign out between accounts and check that the prior account’s tasks disappear.
2. Create, assign, accept, delegate, claim and complete tasks. Test a Head cross-vertical task and an AH approval request. Switch to an eligible approver for the decision. Explicitly escalate an eligible request and resolve it as FCO.
3. Connect Discord and use Discord on the laptop as a linked AH, Head or FCO to submit `/task`. Keep the phone signed in as the intended recipient. Check push while the app is open, in the background, and while locked. Verify that a roster user without Discord linking also receives push.
4. Open the native dialer from an authorized contact and check the number before dismissing it. Interrupt connectivity, reconnect, and verify that new requests work. Stop and start Testing and check saved work and notification recovery.

The laptop and one phone can test sequential role changes and individual pushes. Simultaneous receivers, overlapping sessions across phones, and approval races need additional devices or users.

For the workspace release, repeat the role navigation check with Isekai Shift, ASEC Classic, and Circuit. Try a small screen and increased Android display and font sizes. Verify that the keyboard leaves forms and submit controls usable, Back returns from a task or person to the prior list position, and tap targets open the intended destination or dialer. Test a notification tap from each app state, then switch a theme, restart, and reset it to the festival default. Verify the seventh version tap opens the Developer’s Log when enabled.

### Find the previous screens in the workspace

| Previous screen or entry point | Current entry point |
|---|---|
| Home | Volunteer opens **Tasks · Inbox**. AH opens **Tasks · Team · Inbox**. Head, FC, and FCO open **Tasks · Team · Overview · Inbox**. Admin opens **System · Inbox**. |
| My Tasks, Open Tasks, Created Tasks, Work List, Festival Tasks, Tasks from FC | **Tasks** shows the role’s assigned, open, created, and delegated work. Tap a row to open the appropriate detail. The list search covers the loaded results, and canonical work keeps its page controls. |
| Create Task, Assign Vertical Task, Assign Festival Task | **Tasks → Create Task** opens the existing workflow for the signed-in role. Verify explicit and open assignment, cross-vertical requests, and the existing recipient choices wherever eligible. |
| My Team, Organization Directory, Heads Directory, AH Contacts | **Team** opens the reporting hierarchy. A member page shows assigned tasks before subordinate members. AH management includes Add Volunteer, member removal and leave requests. |
| Vertical Overview, Festival Overview, Coordination | **Overview** shows authorized progress and scoped links. FCO can open cross-vertical tracking and escalations directly. |
| Approvals, Escalations, Leave Requests | **Inbox → Action required** opens the applicable queues. Approval and escalation history remains available. Confirm that a status change or reading an update does not substitute for an explicit decision. |
| Notifications, Announcements, Compose, Sent | **Inbox → Updates** and **Inbox → Announcements**. Verify unread counts independently of pending approvals, plus push deep links and authorized announcement composition. |
| Admin Dashboard, Settings, Discord and phone setup | **System** opens the Admin dashboard. Settings opens from the workspace header. Google sign-in, consent, optional Discord linking and volunteer phone entry precede the workspace when applicable. |

## 6. Verify with a small group

Install the same APK and use the same Testing roster and guild. Check push to multiple recipients, concurrent claims for a last place, and simultaneous decisions on one request. The competing operations should have one winner. Verify leadership delegation, cross-vertical coordination, and campus Wi-Fi, cellular, and network transitions.

## 7. Transition the same server to Production

Get explicit owner approval for any festival database changes. Sign out of Testing on the phones while Testing is available, dismiss its notifications, then stop and back it up. Archive the Testing database, backups, roster, and logs separately.

```powershell
& $asec -Environment Testing -Action Stop
& $asec -Environment Testing -Action Backup
```

Select the actual Production guild and database in `D:\ASEC-Local\deployments\fest2027\deployment.toml`. Initialize a new festival database only with `-Environment Production -Action Initialize -AllowProduction`. To use the existing festival database, verify identity and follow [migration and recovery](DATABASE.md) if needed.

```powershell
$production = 'D:\ASEC-Local\deployments\fest2027'
& $asec -Environment Production -Action Validate
& $asec -Environment Production -Action DatabaseStatus
& $asec -Environment Production -Action RosterImport -Roster "$production\roster\roster.csv" -Verticals "$production\roster\verticals.csv" -AllowProduction
& $asec -Environment Production -Action Start -AllowProduction
& $asec -Environment Production -Action Health
```

For a prepared Production database, `-Environment Production -Action Switch -AllowProduction` validates the destination, stops Testing, takes a verified Testing backup, and starts Production. Register the Production guild command with explicit owner authorization. Have authorized users reauthenticate and verify Google Sign-In, FCM and Discord using the existing APK. Testing sessions, device registrations and pending deliveries stay in their archived database. Keep its delivery process stopped.

## 8. Use ASEC on iPhone or desktop

Open [ASEC Web](https://sumukh.tailbd2a58.ts.net/app/) after the operator has enabled the web build. On iPhone, open the link in **Safari → Share → Add to Home Screen**, then launch ASEC from the Home Screen and sign in. On desktop, the browser's app menu offers installation where supported.

To receive browser push, open **Settings → Enable browser notifications** and allow permission. On iPhone, use the installed Home Screen app on iOS 16.4 or later. The Inbox is available even if push is unavailable or blocked. An offline banner indicates that the app shell can open and changes require a server connection. Reconnect before claiming, approving, or editing a task.

From `D:\ASEC`, build and start Testing using the same managed wrapper and shared provider configuration used by Android.

```powershell
.\deploy\windows\Invoke-Asec.ps1 -Environment testing -Action BuildWeb
.\deploy\windows\Invoke-Asec.ps1 -Environment testing -Action Start
```

Use the [browser provider setup and migration procedure](DEPLOYMENT.md) before enabling the first deployment. Appearance selection, reset, Developer's Log, and the three [festival presets](FESTIVAL_APPEARANCE.md) are shared with Android.

### Combined Android and iPhone acceptance

1. Install the signed Android build and install ASEC from Safari. Sign in with separate active institute accounts. Verify each role's tabs, optional Discord confirmation, volunteer phone onboarding and the three appearance presets on both platforms.
2. Assign a task from Android to an iPhone user and from iPhone to an Android user. Open each from the Inbox and exercise acceptance, rejection and completion. Include delegation, a cross-vertical request, and explicit FCO escalation.
3. With both platforms ready, claim a task with one vacancy at the same time. Repeat with two eligible leaders making competing decisions on an approval. Confirm one winner and matching task history in each case.
4. Sign in as the same person on both platforms. Enable browser notifications by tapping the Settings button. Verify push in the foreground and background, notification taps to the correct task, matching Inbox records, and sign-out isolation. Repeat after revoking browser permission and after switching browser accounts.
5. Verify desktop keyboard navigation and browser Back. On iPhone, verify reachability above the keyboard, safe areas in both orientations, an offline launch, a rejected offline write, reconnect, and the **Reload to update** notice after a new web build.
6. Record the Android build version, browser and iOS versions, and the outcome of each check. A Playwright WebKit run is separate from physical iPhone acceptance.

## 9. Maintain and back up

Use `DatabaseStatus`, `Health`, and `Backup` on the selected mode. Follow DR-07 for retention. Stop Testing before resetting it:

```powershell
& $asec -Environment Testing -Action Reset -ConfirmEdition testing
```

Reset verifies the database identity, makes a verified backup, and creates a fresh Testing database. Reimport the test roster, then have testers sign in again. Restore backups to a fresh path and verify the restored state before an authorized Admin resumes delivery. See [Operations](OPERATIONS.md).
