const fs = require('fs');

describe('Android release instructions', () => {
  const packageJson = JSON.parse(fs.readFileSync('package.json', 'utf8'));
  const releaseGuide = fs.readFileSync('../docs/RELEASE.md', 'utf8');

  it('uses explicit Gradle build variants', () => {
    expect(packageJson.scripts['build:android']).toMatch(/assembleSyntheticDebug/);
    expect(packageJson.scripts['build:android:staging']).toMatch(/assembleStagingRelease/);
    expect(packageJson.scripts['build:android:release']).toMatch(/assembleProductionRelease/);
    const gradle = fs.readFileSync('android/app/build.gradle', 'utf8');
    expect(gradle).toMatch(/variant\.enable = selection != null/);
    expect(gradle).toMatch(/signing\.properties/);
    expect(gradle).toMatch(/fingerprints\[1\] == productionSha256/);
  });

  it('normalizes Metro root when Gradle launches through a Windows drive alias', () => {
    const metroConfig = fs.readFileSync('metro.config.js', 'utf8');
    expect(metroConfig).toMatch(/realpathSync\.native\(__dirname\)/);
    expect(metroConfig).toMatch(/projectRoot/);
    expect(metroConfig).toMatch(/const watchFolders =.*__dirname/);
  });

  it('documents prompted key creation and the loss/reinstall warning', () => {
    expect(releaseGuide).toMatch(/keytool -genkeypair/);
    expect(releaseGuide).toMatch(/prompts for passwords because none are passed on the command line/i);
    expect(releaseGuide).toMatch(/signing key is lost[\s\S]*uninstall and reinstall/i);
  });
});
