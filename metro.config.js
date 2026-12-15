// Sentry's serializer writes one debug ID into the bundle and its source map, so a Hermes stack maps back to the source.
const { getSentryExpoConfig } = require('@sentry/react-native/metro');

module.exports = getSentryExpoConfig(__dirname);
