# Operations

## Windows operations

Follow the [owner guide](OWNER_GUIDE.md) for the operational wrapper. Select the same mode for the API and delivery process, and stop both before switching. Each mode’s `logging.directory` holds `asec.log` and the service logs. `Validate` checks configuration, while `Health` checks the selected database and public HTTPS readiness.

## Foreground PowerShell services

Use the same Testing or Production profile in both terminals. This example uses Testing.

### API

```powershell
Set-Location D:\ASEC
$python = 'D:\ASEC\.venv\Scripts\python.exe'
$profile = 'D:\ASEC-Local\deployments\testing\deployment.toml'
& $python -m backend --profile $profile doctor
& $python -m backend --profile $profile db-status
& $python -m backend --profile $profile serve-api
```

### Delivery

```powershell
Set-Location D:\ASEC
$python = 'D:\ASEC\.venv\Scripts\python.exe'
$profile = 'D:\ASEC-Local\deployments\testing\deployment.toml'
& $python -m backend --profile $profile deliver
```

Stop either foreground process with **Ctrl+C** in its terminal. Run one delivery process per database. Follow [Deployment](DEPLOYMENT.md) to configure Discord linking and interactions.

## Windows scheduled tasks

Run from an elevated PowerShell as the host operator. Replace the account with the dedicated service account, which needs permission to run Python, read the selected profile and credentials, and write that edition's operational data.

```powershell
Set-Location D:\ASEC
$profile = 'D:\ASEC-Local\deployments\testing\deployment.toml'
$serviceAccount = Read-Host 'Enter the dedicated Windows service account'
.\deploy\windows\Register-AsecTasks.ps1 -ServiceAccount $serviceAccount -InstallDirectory 'D:\ASEC' -Profile $profile

Start-ScheduledTask -TaskName 'ASEC-serve-api'
Start-ScheduledTask -TaskName 'ASEC-deliver'
Get-ScheduledTask -TaskName 'ASEC-serve-api','ASEC-deliver'
Get-ScheduledTaskInfo -TaskName 'ASEC-serve-api'
Get-ScheduledTaskInfo -TaskName 'ASEC-deliver'

Stop-ScheduledTask -TaskName 'ASEC-deliver'
Stop-ScheduledTask -TaskName 'ASEC-serve-api'
```

To restart, stop both, then run the same two start commands with API first. For an edition switch, stop both and review their current definitions. After selecting and verifying the replacement profile, unregister the two stopped tasks with the operator confirmation, then run the registration and startup commands above with the replacement `$profile`.

```powershell
Get-ScheduledTask -TaskName 'ASEC-serve-api','ASEC-deliver' | Select-Object TaskName,State,Actions
Unregister-ScheduledTask -TaskName 'ASEC-deliver' -Confirm
Unregister-ScheduledTask -TaskName 'ASEC-serve-api' -Confirm
```

Keep both editions' data directories.

## Linux systemd

Install the source with its Python environment at `/opt/asec`, create the restricted `asec` service account, and place the edition profile at `/etc/asec/deployment.toml` and set `festival.shared_config` to the protected shared provider file. The base units allow write access to `/var/lib/asec` and `/var/backups/asec`. Configure writable operational directories beneath those paths and give the service account the correct permissions.

```bash
cd /opt/asec
sudo install -m 0644 deploy/linux/asec-api.service deploy/linux/asec-deliver.service /etc/systemd/system/
sudo install -D -m 0644 deploy/linux/managed/asec-api.conf /etc/systemd/system/asec-api.service.d/managed.conf
sudo install -D -m 0644 deploy/linux/managed/asec-deliver.conf /etc/systemd/system/asec-deliver.service.d/managed.conf
sudo systemctl daemon-reload
sudo systemd-analyze verify asec-api.service asec-deliver.service
sudo -u asec /opt/asec/.venv/bin/python -m backend --profile /etc/asec/deployment.toml doctor
sudo -u asec /opt/asec/.venv/bin/python -m backend --profile /etc/asec/deployment.toml db-status
sudo systemctl enable --now asec-api.service asec-deliver.service
sudo systemctl status asec-api.service asec-deliver.service
sudo journalctl -u asec-api.service -u asec-deliver.service -n 50
sudo systemctl restart asec-api.service asec-deliver.service
sudo systemctl stop asec-deliver.service asec-api.service
```

To disable automatic startup, use `sudo systemctl disable --now asec-deliver.service asec-api.service`. The managed drop-ins replace the legacy environment-file commands. Point both units at the same selected profile when switching editions. Keep the dormant model service and cleanup timer disabled.

## Readiness and recovery

Review the [Caddy example](../deploy/Caddyfile.example). Verify that the public reverse proxy terminates HTTPS, sets HSTS, and forwards only the expected headers. From a client network check the configured host:

```powershell
$publicUrl = Read-Host 'Enter the configured HTTPS base URL'
Invoke-WebRequest "$($publicUrl.TrimEnd('/'))/readyz"
```

Backups, migration and restore to a new path are in [Database](DATABASE.md). After a managed import, review the recovered data, verify the new instance and start the API with delivery still paused. An authorized Admin explicitly resumes delivery through the protected system API. Use an Admin session token obtained through the authorized sign-in flow. Enter it in the protected prompt and keep the terminal output free of the token.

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

Run `db-status` again, start delivery, and verify readiness, sign-in and notification delivery for the selected edition. Keep the old profile and data available for comparison until the operator verifies the recovered service.

## Refresh the Testing Discord command

From the checked-out release, run the guild registration against the managed Testing profile.

```powershell
.\.venv\Scripts\python.exe -m scripts.register_discord_commands --profile D:\ASEC-Local\deployments\testing\deployment.toml
```

The Testing guild should show `description`, `assignees`, `people`, `vertical` and `source_vertical` in that order. `vertical` selects the receiving vertical. Multi-vertical AHs and Heads choose `source_vertical` from their own memberships. FCOs use `vertical` only, and FCs provide explicit assignees with neither vertical set.

## Troubleshooting

| Symptom | First checks |
|---|---|
| API does not start | Selected profile, service permissions, `doctor`, bind address, pending migrations and port ownership. |
| Sign-in rejected | Google provider, institute domain and roster mapping. For sandbox, confirm the verified synthetic profile and loopback connection. |
| Notifications remain pending | Confirm delivery runs once on the same database, check `delivery_paused` and inspect sanitized provider health. |
| App reaches wrong edition | Check which mode owns the endpoint and its selected database. Both modes use the same APK when their shared client settings match. |
| Discord interactions fail | Confirm selected guild and application, callback/interaction routes, and provider configuration. |
| Backup or migration fails | Stop writers, preserve the source and backup, and recover to a fresh path. |

Record the edition ID, responsible operator, service health, backup path and recovery owner in the deployment record. Keep credentials and roster values out of diagnostics.

Verify a deployment switch with both services on the selected profile. Never replace a live database with an unverified copy.
