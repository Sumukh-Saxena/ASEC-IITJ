type FileSystem = {
  existsSync(filePath: string): boolean;
  readFileSync(filePath: string, encoding: 'utf8'): string;
};
type PathApi = { join(...parts: string[]): string };

const fs = jest.requireActual<FileSystem>('fs');
const path = jest.requireActual<PathApi>('path');
const androidRoot = path.join('android');
const appGradle = fs.readFileSync(path.join(androidRoot, 'app', 'build.gradle'), 'utf8');
const versionFile = path.join(androidRoot, 'release-version.properties');
const buildTypes = appGradle.match(/buildTypes\s*\{([\s\S]*?)\n\}/)?.[1];

describe('Android release configuration', () => {
  it('sources release signing only from external properties or environment variables', () => {
    expect(appGradle).toMatch(/ASEC_RELEASE_STORE_FILE/);
    expect(appGradle).toMatch(/ASEC_RELEASE_STORE_PASSWORD/);
    expect(appGradle).toMatch(/ASEC_RELEASE_KEY_ALIAS/);
    expect(appGradle).toMatch(/ASEC_RELEASE_KEY_PASSWORD/);
  });

  it('fails closed for release and never selects the debug signer', () => {
    const releaseBlock = buildTypes?.match(/release\s*\{([\s\S]*?)\n\s{8}\}/)?.[1];
    expect(releaseBlock).toBeDefined();
    expect(releaseBlock).toMatch(/signingConfigs\.release/);
    expect(releaseBlock).not.toMatch(/signingConfigs\.debug/);
    expect(appGradle).toMatch(/Release signing is not configured/);
  });

  it('keeps Android version name and code together in a non-secret source', () => {
    expect(fs.existsSync(versionFile)).toBe(true);
    const version = fs.readFileSync(versionFile, 'utf8');
    expect(version).toMatch(/^versionCode=[1-9][0-9]*$/m);
    expect(version).toMatch(/^versionName=\d+\.\d+(?:\.\d+)?$/m);
    expect(appGradle).toMatch(/release-version\.properties/);
  });

  it('keeps debug signing available and release cleartext disabled', () => {
    const debugBlock = buildTypes?.match(/debug\s*\{([\s\S]*?)\n\s{8}\}/)?.[1];
    expect(debugBlock).toMatch(/signingConfigs\.debug/);
    const manifest = fs.readFileSync(
      path.join(androidRoot, 'app', 'src', 'main', 'AndroidManifest.xml'),
      'utf8',
    );
    expect(manifest).toMatch(/usesCleartextTraffic="false"/);
  });

  it('uses explicit Gradle build variants and pins the production fingerprint', () => {
    const { scripts } = JSON.parse(fs.readFileSync('package.json', 'utf8'));
    expect(scripts['build:android']).toMatch(/assembleSyntheticDebug/);
    expect(scripts['build:android:staging']).toBeUndefined();
    expect(scripts['build:android:release']).toMatch(/assembleProductionRelease/);
    expect(appGradle).toMatch(/variant\.enable = selection != null/);
    expect(appGradle).toMatch(/gradle\.properties/);
    expect(appGradle).toMatch(/fingerprints\[1\] != productionSha256/);
  });

  it('normalizes the Metro root for a Windows drive alias', () => {
    const metroConfig = fs.readFileSync('metro.config.js', 'utf8');
    expect(metroConfig).toMatch(/realpathSync\.native\(__dirname\)/);
    expect(metroConfig).toMatch(/projectRoot/);
    expect(metroConfig).toMatch(/const watchFolders =.*__dirname/);
  });

  it('documents prompted key creation and the loss and reinstall warning', () => {
    const releaseGuide = fs.readFileSync('../docs/RELEASE.md', 'utf8');
    expect(releaseGuide).toMatch(/keytool -genkeypair/);
    expect(releaseGuide).toMatch(/prompts for passwords because none are passed on the command line/i);
    expect(releaseGuide).toMatch(/signing key is lost[\s\S]*uninstall and reinstall/i);
  });
});
