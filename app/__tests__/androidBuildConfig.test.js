const fs = require('fs');
const os = require('os');
const path = require('path');
const { createHash } = require('crypto');
const { validateAndroidBuild } = require('../scripts/ensure-local-config');

const hash = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const signer = 'a'.repeat(40);
const webClient = '123-config.apps.googleusercontent.com';

describe('managed Android build configuration', () => {
  let root;
  let settings;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'asec-build-test-'));
    const profilePath = path.join(root, 'deployment.toml');
    fs.writeFileSync(profilePath, '[festival]\nenvironment = "production"\n');
    const googleServicesPath = path.join(root, 'google-services.json');
    fs.writeFileSync(googleServicesPath, JSON.stringify({
      project_info: { project_id: 'asec-test' },
      client: [{
        client_info: { android_client_info: { package_name: 'com.asec.app' } },
        oauth_client: [
          { client_type: 3, client_id: webClient },
          { client_type: 1, android_info: { package_name: 'com.asec.app', certificate_hash: signer } },
        ],
      }],
    }));
    settings = {
      environment: 'release',
      applicationId: 'com.asec.app',
      testing: false,
      notifications: 'fcm',
      apiBaseUrl: 'https://release.example.edu',
      profilePath,
      profileSha256: hash(profilePath),
      googleServicesPath,
      googleServicesSha256: hash(googleServicesPath),
      firebaseProjectId: 'asec-test',
      googleWebClientId: webClient,
    };
  });

  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

  it('exports only public runtime settings for the selected production signer', () => {
    expect(validateAndroidBuild(settings, { environment: 'release', signer })).toEqual({
      apiBaseUrl: settings.apiBaseUrl, googleWebClientId: webClient,
    });
  });

  it.each([
    [{ applicationId: 'com.asec.app.staging' }, 'package'],
    [{ apiBaseUrl: 'http://release.example.edu' }, 'HTTPS'],
    [{ identities: [] }, 'synthetic'],
    [{ googleWebClientId: 'other.apps.googleusercontent.com' }, 'Firebase'],
    [{ notifications: 'simulated' }, 'notification'],
  ])('rejects inconsistent release settings %j', (fields, reason) => {
    expect(() => validateAndroidBuild({ ...settings, ...fields }, {
      environment: 'release', signer,
    })).toThrow(new RegExp(reason, 'i'));
  });

  it('rejects the wrong environment, signer or stale profile', () => {
    expect(() => validateAndroidBuild(settings, { environment: 'staging', signer })).toThrow(/environment/);
    expect(() => validateAndroidBuild(settings, {
      environment: 'release', signer: 'b'.repeat(40),
    })).toThrow(/certificate/);
    fs.appendFileSync(settings.profilePath, '# edited after export');
    expect(() => validateAndroidBuild(settings, { environment: 'release', signer })).toThrow(/stale/);
  });

  it('rejects stale Firebase files even when the edited file remains valid JSON', () => {
    fs.appendFileSync(settings.googleServicesPath, '\n');
    expect(() => validateAndroidBuild(settings, { environment: 'release', signer })).toThrow(/stale/);
  });

  it('redacts malformed provider content even when it is bound to the export', () => {
    fs.writeFileSync(settings.googleServicesPath, 'opaque-sensitive-fixture');
    settings.googleServicesSha256 = hash(settings.googleServicesPath);
    expect(() => validateAndroidBuild(settings, { environment: 'release', signer }))
      .toThrow(/^Firebase Android file must be a JSON object\.$/);
  });

  it('rejects a stale shared provider configuration', () => {
    const sharedConfigPath = path.join(root, 'providers.toml');
    fs.writeFileSync(sharedConfigPath, '[backend]\n');
    const sharedConfigSha256 = hash(sharedConfigPath);
    fs.appendFileSync(sharedConfigPath, '# edited after export');
    expect(() => validateAndroidBuild(
      { ...settings, sharedConfigPath, sharedConfigSha256 },
      { environment: 'release', signer },
    )).toThrow(/stale/);
  });
});
