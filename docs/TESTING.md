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

The Android integration tests launch an isolated backend with simulated notification delivery. For the optional loopback sandbox, use `python -m backend test-setup --root <private-synthetic-directory>` and the generated profile. Use the profile only with its synthetic database, loopback binding and simulated delivery. `android-config --to <new-file>` exports the debug configuration. The internal debug APK uses `assembleSyntheticDebug` with `ASEC_ANDROID_CONFIG` pointing at that export. See [the SRS](SRS.md) for the conditions of the Android debug exception.
