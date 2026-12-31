# Developer testing and verification

Use the [owner guide](OWNER_GUIDE.md) for single-phone and group acceptance on the release APK. The commands below use internal developer tooling.

```powershell
Set-Location D:\ASEC
$python = '.\.venv\Scripts\python.exe'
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

Run browser automation against the built client and a synthetic network fixture. CI runs the same build and both browser projects.

```powershell
npm --prefix app/web ci --legacy-peer-deps
Set-Location app/web
npx playwright install chromium webkit
npm run build
npm test
```

Backend browser tests use migrated isolated SQLite fixtures and both cookie and bearer credentials. The Playwright projects cover desktop Chromium and iPhone-sized WebKit. Verify live OAuth, Home Screen installation, and real iPhone push using the [owner guide checklist](OWNER_GUIDE.md).

The Android integration tests launch an isolated backend with simulated notification delivery. For the optional loopback sandbox, use `python -m backend test-setup --root <private-synthetic-directory>` and the generated profile. Use the profile only with its synthetic database, loopback binding and simulated delivery. `android-config --to <new-file>` exports the debug configuration. The internal debug APK uses `assembleSyntheticDebug` with `ASEC_ANDROID_CONFIG` pointing at that export. The app CI job provisions Temurin 17, SDK and build-tools 37, NDK 27.1.12297006, and CMake 3.22.1 on Ubuntu 24.04, then compiles the synthetic debug APK. See [the SRS](SRS.md) for the conditions of the Android debug exception and [Release](RELEASE.md) for signed APK verification.

The app lockfile overrides Firestore's transitive `@grpc/grpc-js` pin to 1.13.7. Check whether the override can be removed when updating React Native Firebase. [gRPC advisory](https://github.com/advisories/GHSA-f596-whhp-79r4)
