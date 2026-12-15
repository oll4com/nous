// app.json plus what is computed at build time (docs/versions.md):
// - android.versionCode from the version, MAJOR * 10000 + MINOR * 100 + PATCH (0.2.0 → 200), so a newer version always installs over an older one;
// - FCM only when the Firebase config for com.oll4.spaceapp.nous is on this computer (never in the repository): NOUS_GOOGLE_SERVICES_JSON, or
//   ~/agent-workspace/android-setup/google-services-nous.secret.json. Without it the build keeps the local notifications (extra.fcm false).
// - Sentry uploads the Hermes source maps and the R8 mapping only when SENTRY_AUTH_TOKEN is set (from ~/.config/space-sentry/auth-token,
//   never in the repository); without it the build skips the upload and still succeeds.
const { existsSync } = require('node:fs');
const { homedir } = require('node:os');
const { join } = require('node:path');

function versionCode(version) {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (!match) throw new Error(`expo.version ${version} is not MAJOR.MINOR.PATCH`);
  const [major, minor, patch] = match.slice(1).map(Number);
  if (minor > 99 || patch > 99) throw new Error(`expo.version ${version}: MINOR and PATCH stay under 100`);
  return major * 10_000 + minor * 100 + patch;
}

module.exports = ({ config }) => {
  const googleServices = process.env.NOUS_GOOGLE_SERVICES_JSON || join(homedir(), 'agent-workspace', 'android-setup', 'google-services-nous.secret.json');
  const fcm = existsSync(googleServices);
  return {
    ...config,
    android: { ...config.android, versionCode: versionCode(config.version), ...(fcm ? { googleServicesFile: googleServices } : {}) },
    plugins: config.plugins.map((plugin) => (Array.isArray(plugin) && plugin[0] === '@sentry/react-native/expo'
      ? [plugin[0], { ...plugin[1], disableAutoUpload: !process.env.SENTRY_AUTH_TOKEN }] : plugin)),
    extra: { ...config.extra, fcm },
  };
};
