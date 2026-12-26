# Android release build and signing

| Build | Gradle task | Package and installed label | Signing |
|---|---|---|---|
| Synthetic | assembleSyntheticDebug | com.asec.app.debug · ASEC Synthetic | Repository debug key |
| Staging | assembleStagingRelease | com.asec.app.staging · ASEC Staging | Persistent staging key |
| Production | assembleProductionRelease | com.asec.app · ASEC | Existing production key |

Synthetic uses Metro and ADB reverse for the loopback sandbox. Staging and production embed a JavaScript bundle and use HTTPS. The packages can coexist. Production updates retain the previous signing identity and require an appropriate version code.

## Build on Windows

Use Node 24, Java 17, the repository wrapper's Gradle 9.4.1, Android SDK platform 37, build-tools 37.0.0, NDK 27.1.12297006, and the committed package lock. Android targets API 36 and supports API 24 or newer. From the checkout, run the following in PowerShell.

```powershell
Set-Location D:\ASEC
npm --prefix app ci
if ($LASTEXITCODE -ne 0) { throw 'npm ci failed.' }
$asec = '.\deploy\windows\Invoke-Asec.ps1'
& $asec -Environment testing -Action Build -ShortPath -Offline -Abi arm64-v8a
& $asec -Environment staging -Action Build -ShortPath -Offline -CompileOnly
& $asec -Environment production -Action Build -ShortPath -Offline
```

Use -Offline when the Gradle distribution and dependencies are already cached. The wrapper creates a fresh Android export before starting Gradle and removes its temporary drive alias in a finally block. Release builds default to armeabi-v7a, arm64-v8a, x86 and x86_64. Remove the explicit ABI override to build synthetic for all four.

The wrapper copies successful outputs to the selected profile's artifacts directory. The campus build uses asec-staging.apk. The compile-only build uses asec-staging-compile-only.apk, a reserved .invalid HTTPS URL, and no Firebase configuration. It verifies release compilation with the staging signer. Build again without -CompileOnly after staging Firebase and HTTPS are configured.

Production Android compilation uses public HTTPS, Firebase and OAuth settings plus local signing. The backend service-account JSON and database readiness are checked by the backend's doctor and startup commands. They are separate prerequisites for operating the compiled app.

## Signing and versioning

The production build compares the signer to the existing production certificate and to the Android OAuth registration in google-services.json. It reads the four asecReleaseStoreFile, asecReleaseStorePassword, asecReleaseKeyAlias and asecReleaseKeyPassword properties from Gradle's user properties file or their existing ASEC_RELEASE_* environment overrides. Keep the keystore outside the repository.

Staging reads signing.properties beside its deployment.toml. Its keys are storeFile, storePassword, keyAlias and keyPassword. The persistent local keystore is D:\ASEC-Local\deployments\asec-staging\asec-staging.p12. A verified local backup of both files is under D:\ASEC-Local\private-backups\asec-staging-signing. The staging build rejects the production certificate.

Keep encrypted signing backups under owner control. **If the signing key is lost, users must uninstall and reinstall to move to an APK signed by a replacement key.** If an owner starts a new deployment without a key, keytool -genkeypair prompts for passwords because none are passed on the command line. Preserve both existing ASEC keys.

Set versionName and versionCode in app/android/release-version.properties. For a distributed update, increment the release version code before building and record the package, signer and checksum.

## Verify and install

Choose the APK from the environment's artifacts folder. Discover the installed SDK build-tools rather than assuming a path exists.

```powershell
$sdk = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { $env:ANDROID_SDK_ROOT }
$tools = Get-ChildItem (Join-Path $sdk 'build-tools') -Directory |
    Where-Object { Test-Path (Join-Path $_.FullName 'apksigner.bat') } |
    Sort-Object { [version]$_.Name } -Descending |
    Select-Object -First 1 -ExpandProperty FullName
$apk = 'D:\ASEC-Local\deployments\fest2027\artifacts\asec-production.apk'
& (Join-Path $tools 'apksigner.bat') verify --print-certs $apk
if ($LASTEXITCODE -ne 0) { throw 'APK signature verification failed.' }
& (Join-Path $tools 'aapt2.exe') dump badging $apk
if ($LASTEXITCODE -ne 0) { throw 'APK metadata verification failed.' }
& (Join-Path $tools 'aapt2.exe') dump xmltree $apk --file AndroidManifest.xml
if ($LASTEXITCODE -ne 0) { throw 'APK manifest verification failed.' }
Get-FileHash -Algorithm SHA256 -LiteralPath $apk
```

For release builds check that debuggable and the debug network overlay are absent, cleartext is false, and assets/index.android.bundle is present. All variants must omit CALL_PHONE. Scan ZIP entry names and contents for known backend credentials, signing material and private JSON before distributing an artifact. On a phone verify the installed label, package coexistence, and native dialer behavior. Test Google sign-in and notifications against the corresponding working deployment.

## Local build verification

The December 27 build produced version 1.0, code 2 for all three packages. APK signatures, manifests, native architectures and scans for known local credentials passed. Both release APKs contain the JavaScript bundle. The synthetic APK targets arm64-v8a. Both release APKs include armeabi-v7a, arm64-v8a, x86 and x86_64.

| APK in the selected profile's artifacts directory | SHA-256 |
|---|---|
| asec-testing.apk | `8983f9f186cd7e56973f4f57a0cc53f15d0dbf8507cd287a4373110a8e0dc64d` |
| asec-staging-compile-only.apk | `4de1469665f08752caa129db6c72e143f556c2c76bc1b5e8634245b09a89ea69` |
| asec-production.apk | `318d3f5e84f04b1a6503fdeb66c4a1b401a8d825f162b020b239b654718e8d7c` |

Physical-device and live-provider acceptance are pending. Production backend validation requires its server-side Firebase credential and database selection. Campus staging requires its own HTTPS host and registered Firebase project.

## Distribution notes

Give volunteers only the verified APK through an owner-approved private distribution channel. Tell them the release name and code. A later update must be signed by the same keystore; otherwise Android requires uninstall/reinstall and uninstalling removes app-local state. Keep the previous APK and the owner’s secure key backup until the new version has been checked on a phone. No store listing or automated publishing is configured by this repository.

## Release-freeze checklist

This is an owner-run checklist, not evidence that release is ready. Record UTC date, responsible person and redacted evidence for every row. Any `PENDING` or `FAIL` blocks freeze sign-off.

| Check | Status | Date (UTC) | Responsible person | Evidence |
|---|---|---|---|---|
| Owner-signed APK passes `apksigner verify --print-certs`; package, version name, version code, certificate fingerprint, release manifest with `usesCleartextTraffic=false`, and APK SHA-256 are recorded. | PENDING | | | |
| A second Android phone completes the dry run using the same APK; recompute/confirm its SHA-256 and record phone model/Android version and smoke-test result. | PENDING | | | |
| Disposable synthetic backup/restore drill completes with all database-using processes stopped, restore to a new path and service verification. Never restore over the live database. | PENDING | | | |
| Production hostname, HTTPS certificate and external `https://<production-hostname>/readyz` check are verified. | PENDING | | | |
| Firebase and Discord credentials remain untouched during preparation. Never read, print, or copy credential values into this record. | PENDING | | | |
| API compatibility is confirmed: backend changes are additive; existing response field names, types and meanings remain; app tolerates unknown additional fields. | PENDING | | | |
| Backend full suite, Linux `systemd-analyze verify`, deployed Caddy check and full-history secret scan have recorded outcomes. | PENDING | | | |
| Owner has filled actual event, API/database, delivery and release primary/backup contacts and recorded who to call. | PENDING | | | |

Freeze production code, schema, configuration and dependency changes before the event readiness review and throughout the event window. Only the event lead may approve an emergency exception, with reason, tested backup, rollback owner and verification plan recorded. Release decision stays `PENDING` until all applicable checks pass. This checklist does not itself perform any phone, backup, host, credential or secret-scan verification.

### Contacts and evidence

The owner must fill these fields with actual contacts; no names or numbers are prefilled. Keep completed contact details in the approved access-controlled location.

| Responsibility | Primary contact name | Primary phone / call channel | Backup contact name | Backup phone / call channel |
|---|---|---|---|---|
| Event lead / freeze authority | | | | |
| API and database operator | | | | |
| Worker and delivery operator | | | | |
| Release owner | | | | |
| Communications contact | | | | |
