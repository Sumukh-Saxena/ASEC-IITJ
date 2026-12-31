# Android release build and signing

Testing and Production install the same signed `com.asec.app` release APK. Gradle builds a bundled release with the existing production key. The synthetic debug variant is available internally for developer testing.

## Build

Use Node 24, Java 17, the repository Gradle wrapper, SDK platform and build-tools 37, and NDK 27.1.12297006. Install dependencies with the committed lockfile.

```powershell
Set-Location D:\ASEC
npm --prefix app ci
.\deploy\windows\Invoke-Asec.ps1 -Environment Testing -Action Build -ShortPath
```

Use `-Offline` when dependencies are cached. The wrapper creates a fresh public client export and verifies the package, version, manifest, certificate and bundled JavaScript before copying the result to `D:\ASEC-Local\artifacts\asec-release.apk`. It prints the SHA-256 checksum. Firebase server credentials and the live backend are independent of the release build. Use the APK from an already verified build unless the embedded client settings or Android code changed.

## Signing and versioning

The wrapper’s Gradle build compares the SHA-256 fingerprint against the existing production certificate and checks that the SHA-1 matches the Firebase Android OAuth client. Keep the keystore external and use the current `asecReleaseStoreFile`, `asecReleaseStorePassword`, `asecReleaseKeyAlias`, and `asecReleaseKeyPassword` in the Gradle user properties file, or their existing `ASEC_RELEASE_*` overrides. Keep encrypted backups under owner control.

If the signing key is lost, users must uninstall and reinstall to move to an APK signed with a replacement. For an installation without an existing key, `keytool -genkeypair` prompts for passwords because none are passed on the command line. ASEC already has a signing identity. This release keeps it.

Set the Android version name and code in [`app/android/release-version.properties`](../app/android/release-version.properties). Match the version name in `app/package.json` and the two root-package version entries in `app/package-lock.json` so Settings shows the installed version. For distribution, increment the code above the highest distributed APK and keep the package and signing identity. See [festival appearance](FESTIVAL_APPEARANCE.md) to configure the default before building.

## Independent verification

Run `apksigner verify --print-certs`, `aapt2 dump badging`, and `aapt2 dump xmltree <apk> --file AndroidManifest.xml` with the installed SDK tools. Confirm `com.asec.app`, the intended version code, the pinned certificate, `usesCleartextTraffic=false`, and absence of the debuggable flag and `CALL_PHONE`. Check `assets/index.android.bundle` is present and use `Get-FileHash -Algorithm SHA256 -LiteralPath <apk>` after transferring the file. Record provider and phone acceptance separately in the [owner workflow](OWNER_GUIDE.md).

## Production release freeze

The owner runs these checks and records the UTC date, responsible person and redacted evidence. Mark each row PASS, FAIL or PENDING. Freeze approval requires a recorded PASS on every applicable check.

| Check | Status | Date (UTC) | Responsible person | Evidence |
|---|---|---|---|---|
| Verify the owner-signed APK with `apksigner verify --print-certs`. Record package, version name, version code, signer, manifest cleartext setting and SHA-256. | PENDING | | | |
| A second Android phone completes the dry run using the same APK. Record the checksum and phone smoke-test result. | PENDING | | | |
| Verify a disposable backup restore to a new path with all database-using processes stopped. Never restore over the live database. | PENDING | | | |
| Verify the Production hostname, HTTPS certificate and external `/readyz`. | PENDING | | | |
| Confirm the existing Firebase and Discord credentials are valid and restricted to authorized operators. Record the provider checks with credential values redacted. | PENDING | | | |
| Verify that backend changes are additive. Confirm that API field names, types and meanings are preserved and the client tolerates unknown additional fields. | PENDING | | | |
| Record the backend suite, Android checks, service manager and deployed proxy verification, and secret scan results. | PENDING | | | |
| Record the actual event, API/database, delivery and release contacts so the operators know who to call. | PENDING | | | |

The owner must fill the contact names and call channels in an access-controlled copy.

| Responsibility | Primary contact name | Primary call channel | Backup contact name | Backup call channel |
|---|---|---|---|---|
| Event lead and freeze authority | | | | |
| API and database operator | | | | |
| Notification delivery operator | | | | |
| Release owner | | | | |
| Communications contact | | | | |

Freeze Production code, schema, configuration and dependencies before the event readiness review. An emergency exception requires event lead approval and a reason, tested backup, rollback owner, and verification plan.
