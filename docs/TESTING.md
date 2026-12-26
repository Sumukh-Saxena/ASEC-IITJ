# Testing and verification

Use synthetic identities and an isolated database for local rehearsals. The integration suite starts its own backend and uses simulated delivery. It requires no live Firebase, Discord, FCM or AI service.

## Automated checks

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

Run `& $python -m backend openapi` after API contract changes, then repeat the check. See the [README](../README.md) for dependency installation.

## Single-phone synthetic sandbox

Use an authorized USB debugging connection. Start the local backend and simulated delivery, then run Metro in a separate terminal. Android's synthetic package is independent of existing staging and production installations.

```powershell
$asec = '.\deploy\windows\Invoke-Asec.ps1'
& $asec -Environment testing -Action Health
& $asec -Environment testing -Action Start -AdbReverse
& $asec -Environment testing -Action Build -ShortPath -Offline -Abi arm64-v8a
& $asec -Environment testing -Action Install
# Keep the following command running in its own terminal.
& $asec -Environment testing -Action Metro
```

The build command exports fresh public settings from the verified synthetic database. Use ADB's device serial with -Serial if more than one phone is connected. Select an appropriate ABI or omit -Abi for a multi-ABI APK.

## Acceptance rehearsal

| Role | Selector name | Synthetic roll number |
|---|---|---|
| FC | Synthetic Festival Chief | `fake-FULL-FC` |
| FCO | Synthetic Festival Coordinator 01 | `fake-FULL-FCO-01` |
| Head | Synthetic PR Head | `fake-FULL-HEAD-PR` |
| AH | Synthetic PR AH 01 | `fake-FULL-AH-PR-01` |
| Volunteer | Synthetic PR Volunteer 01-01 | `fake-FULL-VOL-PR-01-01` |
| Receiving Head and AH | Synthetic ATS Head and Synthetic ATS AH 01 | `fake-FULL-HEAD-ATS`, `fake-FULL-AH-ATS-01` |
| Missing phone | Synthetic ATS Volunteer 01-02 | `fake-FULL-VOL-ATS-01-02` |
| Admin | Synthetic Festival Admin | `fake-FULL-ADMIN` |

1. Sign in as the FC.
2. Open **Create task**, select **Synthetic PR Head**, and assign a uniquely named rehearsal task.
3. Sign out and select the PR Head. In **Incoming tasks**, find the same task and confirm the FC is shown as assigner.
4. Accept the assignment. Open **Delegate work**, select **Synthetic PR AH 01**, and confirm.
5. Sign in as PR AH 01 and open the task in **Incoming tasks**.
6. Accept the delegated work and delegate it to **Synthetic PR Volunteer 01-01**.
7. Sign in as that volunteer and open **My tasks**.
8. Accept, start, and complete the delegated assignment.
9. Switch back through the AH and Head. Open **Delegated tasks**, verify the completed child, then explicitly start and complete each leader's own responsibility in that order.
10. Sign in as the FC and verify from **Created tasks** that the same task retains its original Head assignment and shows the downstream progress.
11. Open **Notifications** at each step and verify the assignment, delegation, and progress notices reach the intended recipients.
12. Open **Organization directory** as the FC and as the FCO. Select each vertical and follow its Head → AH → volunteer paths. Verify the shared AH and shared volunteer through PR and LOG.
13. Open an AH or volunteer by name. Verify **Assigned tasks** appears above **Team members** and that the view supplies no task mutation controls.
14. Tap the separate circular phone action beside PR AH 01. Verify the native dialer opens with the saved number and return without placing the call.
15. In ATS, open Volunteer 01-02 before adding any phone. Verify **No number yet** and no dial action.
16. As PR AH 01, create a cross-vertical request directed to ATS. Check that it stays pending.
17. Check the ATS Head and ATS AH inboxes for the approval notice.
18. Check the FCO inbox for the absence of an ordinary approval notice for this request.
19. As PR AH 01, open the pending request from **Created tasks**, choose **Escalate to FCO**, and submit a title and reason.
20. Sign in as the FCO. Open the escalation notice and use **Decide approval request**, or confirm that the escalated request appears in **Approvals**.
21. Decide from one eligible account. Switch to another eligible account and confirm the recorded outcome is final for ordinary decisions. For a denial override, use a second request, deny it as a receiving leader, explicitly escalate from the creator view, and supply a reason in the FCO escalation. The API concurrency tests cover simultaneous decisions.
22. As the FCO, choose **Assign vertical task**, select PR and explicitly assign a task to the PR Head. Confirm it appears in the Head's incoming list.
23. As the FCO, verify **Created tasks** shows that task and its assignees. Edit, reassign, and cancel an unfinished task. Verify the Head cannot manage those fields, and can accept and delegate a separately assigned task.

Repeat with the FC assigning the FCO, who delegates through a Head and AH, to exercise the longer path.

## Stop and reset the sandbox

Stop Metro with Ctrl+C. Stop the wrapper's local processes and remove USB forwarding before a reset.

```powershell
$asec = '.\deploy\windows\Invoke-Asec.ps1'
& $asec -Environment testing -Action Stop -AdbReverse
& $asec -Environment testing -Action DatabaseStatus
$edition = Read-Host 'Enter the verified synthetic edition ID'
& $asec -Environment testing -Action Reset -ConfirmEdition $edition
```

Reset recreates the synthetic roster. Rebuild or refresh Metro's Android export after identity changes. Older schemas require the guarded migration procedure before reset.

## Campus staging

Use the staging release APK made without -CompileOnly, a shared HTTPS backend and a roster of consenting participants. Install the same checksum-verified APK on each phone. Disconnect USB and test on campus Wi-Fi and cellular data. The phones need neither Metro nor ADB reverse.

1. Verify Google sign-in on a recognized and an unrecognized institute account. Verify app restart and session restore on each device.
2. Use independent users to assign, accept, start and complete the same task. Include FC → Head → AH → volunteer delegation and verify history and status as each legitimate role.
3. Open a cross-vertical approval on two devices and submit competing decisions. Confirm the backend records one outcome and both phones converge after refresh. Exercise explicit escalation, then verify the FCO's authority and the recorded audit trail.
4. Receive notification deliveries while foregrounded, backgrounded and locked. Verify notification permission, delayed delivery, tap navigation, device restart, and the recipient's in-app inbox. Record handset model and Android version.
5. Repeat with airplane mode, a Wi-Fi-to-cellular handover and a slow request. Interrupt a task write, reconnect, refresh the task state, then use the screen's retry when offered. Verify one server-side result and inspect the history. Confirm how the screen handles a competing update based on stale information.
6. Restart the staging API and delivery services during the rehearsal. Confirm saved state, pending delivery and subsequent requests. Verify the native dialer opens without placing a call.

The HTTP client times out and surfaces network errors. Read paths that opt into retry may repeat transient failures. Writes depend on the screen's retry flow and server idempotency. The app has no durable offline mutation queue or automatic offline synchronization. Screen refresh observes current backend state after reconnection. FCM delivery timing while backgrounded or locked depends on the device and network and requires physical verification.
