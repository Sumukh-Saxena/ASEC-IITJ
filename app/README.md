# ASEC Android app

Use the React Native toolchain in [Android release](../docs/RELEASE.md). Build the signed `com.asec.app` APK through the Windows wrapper. Follow the [owner guide](../docs/OWNER_GUIDE.md) to install and verify it in Testing. Development-only tooling is documented in [Testing](../docs/TESTING.md).

```powershell
npm --prefix app run typecheck
npm --prefix app run lint
npm --prefix app run test:integration
npm --prefix app test -- --runInBand
```
