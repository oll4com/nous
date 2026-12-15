// @ts-check
const { AndroidConfig, withAndroidManifest } = require('expo/config-plugins');

const SERVICE = 'com.wireguard.android.backend.GoBackend$VpnService';

/**
 * The tunnel library's AAR already declares GoBackend's VpnService; this plugin writes it into the app's own manifest too, so the
 * prebuild shows what runs as Nous's VPN and a library update that drops it cannot silently remove the tunnel.
 * @type {import('expo/config-plugins').ConfigPlugin}
 */
const withNousWireguard = (config) =>
  withAndroidManifest(config, (mod) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(mod.modResults);
    app.service = (app.service ?? []).filter((entry) => entry.$['android:name'] !== SERVICE);
    app.service.push({
      $: { 'android:name': SERVICE, 'android:exported': 'false', 'android:permission': 'android.permission.BIND_VPN_SERVICE' },
      'intent-filter': [{ action: [{ $: { 'android:name': 'android.net.VpnService' } }] }],
    });
    return mod;
  });

module.exports = withNousWireguard;
