# ASEC Android app

ASEC uses React Native. Use Node 24 and the pinned npm lockfile. The Android tooling in this checkout uses Gradle 9.4.1, JDK 17, SDK/build-tools 37 and NDK 27.1.12297006. Synthetic, staging and production use `com.asec.app.debug`, `com.asec.app.staging` and `com.asec.app`, respectively.

## Offline on one phone

Follow [the single-phone sandbox setup](../docs/TESTING.md#single-phone-synthetic-sandbox). It creates one disposable backend, exports public settings, and uses ADB reverse for the backend (`8765`) and Metro (`8081`). Debug HTTP is limited to `http://localhost:8765` and requires the explicitly selected synthetic configuration. Choose a roster person and enter the development secret at runtime. Switching identities signs out and resets the app's session and navigation state.

Use the Windows wrapper to export configuration and run Metro. For a direct build with a fresh synthetic export in `ASEC_ANDROID_CONFIG`, run `npm run build:android` on Windows or `./gradlew assembleSyntheticDebug` from `android` on Linux. The Gradle APK output is under `android/app/build/outputs/apk/synthetic/debug/`.

## Deployed app

Generate settings from the intended deployment with `python -m backend --profile <profile> android-config --to <new-file>`. Set `ASEC_ANDROID_CONFIG` to that file for `assembleStagingRelease` or `assembleProductionRelease`, or let the Windows wrapper export it. Releases contain their JavaScript bundle. Gradle uses the matching external Firebase Android file. The backend service account and auth secrets stay in the deployment directory. See [deployment](../docs/DEPLOYMENT.md) and [release signing](../docs/RELEASE.md).

The optional local mock API binds to loopback and accepts Google sessions only when tests inject a verifier. To test role workflows from a phone, use the synthetic backend. Session tokens are held in Android Keystore-backed storage and scoped to the configured deployment. Server-provided `/me` supplies role, membership, phone onboarding state and festival name.

## Checks

```powershell
npm ci
npm run typecheck
npm run lint
npm test -- --runInBand
npm run test:integration
```

The integration test creates its own synthetic SQLite database, starts a loopback API, starts simulated delivery while API is active, and drives the real TypeScript clients. It checks assignment, claims, approval, notification read state and session revocation. Use `npm run test:integration -- --record` to regenerate the redacted API fixture from observed responses. `ASEC_INTEGRATION_PYTHON` optionally selects Python 3.12 with the project's backend dependencies.

`npm run check:deps` is the optional lockfile provenance check and contacts the npm registry. Android debug builds and the offline integration test use no Firebase, Discord or AI credentials.
