'use strict';

const fs = require('fs');
const path = require('path');
const { createHash } = require('crypto');

const packages = {
  testing: 'com.asec.app.debug',
  staging: 'com.asec.app.staging',
  production: 'com.asec.app',
};
const providerFields = [
  'firebaseProjectId', 'googleWebClientId', 'googleServicesPath', 'googleServicesSha256',
];

function readCurrent(file, digest, label) {
  if (typeof file !== 'string' || typeof digest !== 'string') {
    throw new Error(label + ' was not bound to the export.');
  }
  let contents;
  try {
    contents = fs.readFileSync(file);
  } catch {
    throw new Error(label + ' could not be read.');
  }
  if (createHash('sha256').update(contents).digest('hex') !== digest) {
    throw new Error(label + ' is stale. Export fresh Android settings.');
  }
  return contents;
}

function parseJson(contents, label) {
  try {
    const parsed = JSON.parse(contents);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed;
    }
  } catch {
    // The default parser error can quote private file contents.
  }
  throw new Error(label + ' must be a JSON object.');
}

function validateAndroidBuild(settings, { environment, signer, compileOnly = false }) {
  if (!Object.hasOwn(packages, environment) || settings.environment !== environment) {
    throw new Error('Android configuration does not match the selected environment.');
  }
  if (settings.applicationId !== packages[environment]) {
    throw new Error('Android configuration has the wrong application package.');
  }
  if (settings.compileOnly !== compileOnly) {
    throw new Error('Staging compile-only configuration requires explicit build selection.');
  }
  readCurrent(settings.profilePath, settings.profileSha256, 'Deployment profile');

  if (environment === 'testing') {
    if (compileOnly || settings.testing !== true || settings.apiBaseUrl !== 'http://localhost:8765' ||
        settings.notifications !== 'simulated' || !Array.isArray(settings.identities) ||
        settings.identities.some((entry) => !entry.rollNumber?.toLowerCase().startsWith('fake-')) ||
        providerFields.some((field) => Object.hasOwn(settings, field))) {
      throw new Error('Synthetic debug requires the loopback sandbox and simulated notifications.');
    }
    return {
      apiBaseUrl: settings.apiBaseUrl, testing: true, festivalName: settings.festivalName,
      festivalId: settings.festivalId, identities: settings.identities.map(
        ({ rollNumber, name, role, verticals }) => ({ rollNumber, name, role, verticals }),
      ),
    };
  }

  if (settings.testing !== false || ['identities', 'festivalName', 'festivalId'].some(
    (field) => Object.hasOwn(settings, field),
  )) {
    throw new Error('Release builds refuse synthetic configuration.');
  }
  if (compileOnly) {
    if (environment !== 'staging' || settings.apiBaseUrl !== 'https://asec-staging-compile.invalid' ||
        settings.notifications !== 'off' || providerFields.some((field) => Object.hasOwn(settings, field))) {
      throw new Error('Staging compile-only builds require an isolated URL and no provider configuration.');
    }
    return { apiBaseUrl: settings.apiBaseUrl };
  }

  let url;
  try {
    url = new URL(settings.apiBaseUrl);
  } catch {
    throw new Error('Deployed Android settings require an HTTPS endpoint.');
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash ||
      url.hostname.toLowerCase().replace(/\.$/, '').endsWith('.invalid')) {
    throw new Error('Deployed Android settings require an HTTPS endpoint.');
  }
  if (settings.notifications !== 'fcm') {
    throw new Error('Deployed Android settings require FCM notification routing.');
  }
  if (typeof settings.googleWebClientId !== 'string' ||
      !/^[a-zA-Z0-9-]+\.apps\.googleusercontent\.com$/.test(settings.googleWebClientId) ||
      !settings.firebaseProjectId) {
    throw new Error('Deployed Android settings require Firebase and Google OAuth.');
  }

  const firebase = parseJson(readCurrent(
    settings.googleServicesPath, settings.googleServicesSha256, 'Firebase Android file',
  ), 'Firebase Android file');
  const android = firebase.client?.find(
    (client) => client.client_info?.android_client_info?.package_name === settings.applicationId,
  );
  if (firebase.project_info?.project_id !== settings.firebaseProjectId ||
      !android?.oauth_client?.some(
        (client) => client.client_type === 3 && client.client_id === settings.googleWebClientId,
      )) {
    throw new Error('Android Firebase configuration does not match the profile.');
  }
  if (!signer || !android.oauth_client.some(
    (client) => client.client_type === 1 &&
      client.android_info?.package_name === settings.applicationId &&
      client.android_info?.certificate_hash?.replace(/:/g, '').toLowerCase() === signer,
  )) {
    throw new Error('Android OAuth registration does not match the release signing certificate.');
  }
  return { apiBaseUrl: settings.apiBaseUrl, googleWebClientId: settings.googleWebClientId };
}

function main() {
  const root = path.join(__dirname, '..', 'src');
  const local = path.join(root, 'config.local.ts');
  const generated = path.join(root, 'config.generated.ts');
  const profile = process.env.ASEC_ANDROID_CONFIG;
  const parameter = (name) => process.argv.find((value) => value.startsWith(name + '='))?.slice(name.length + 1);
  const environment = parameter('--environment');
  let content = 'export const ANDROID_SETTINGS = undefined;\n';
  if (profile) {
    const settings = parseJson(fs.readFileSync(profile, 'utf8'), 'Android settings');
    const publicSettings = validateAndroidBuild(settings, {
      environment: environment ?? 'testing',
      signer: parameter('--signer-sha1'),
      compileOnly: process.argv.includes('--compile-only'),
    });
    content = '// Generated from ASEC_ANDROID_CONFIG.\n' +
      'export const ANDROID_SETTINGS = ' + JSON.stringify(publicSettings, null, 2) + ';\n';
  } else if (environment || process.argv.includes('--release')) {
    throw new Error('Android builds require fresh ASEC_ANDROID_CONFIG for the selected variant.');
  }

  if (profile || !fs.existsSync(generated)) {
    if (!fs.existsSync(generated) || fs.readFileSync(generated, 'utf8') !== content) {
      fs.writeFileSync(generated, content);
    }
  }
  if (!fs.existsSync(local)) {
    fs.copyFileSync(path.join(root, 'config.local.example.ts'), local);
  }
}

if (require.main === module) {
  main();
}
module.exports = { validateAndroidBuild };
