// Android 12+ data extraction rules that keep everything on the phone (brief asevt:2u5OP9UFM0AQ, review A1 follow-up): on some phones Android
// ignores allowBackup=false for device-to-device transfer, so every domain is excluded from both cloud backup and device transfer.
// allowBackup=false (app.json) and secure-store's fullBackupContent stay for Android 11 and lower.
const fs = require('fs');
const path = require('path');
const { AndroidConfig, withAndroidManifest, withDangerousMod, withGradleProperties } = require('expo/config-plugins');

const DOMAINS = ['root', 'file', 'database', 'sharedpref', 'external', 'device_root', 'device_file', 'device_database', 'device_sharedpref'];
const excludes = DOMAINS.map((domain) => `    <exclude domain="${domain}" path="." />`).join('\n');
const RULES = `<?xml version="1.0" encoding="utf-8"?>
<data-extraction-rules>
  <cloud-backup>
${excludes}
  </cloud-backup>
  <device-transfer>
${excludes}
  </device-transfer>
</data-extraction-rules>
`;

module.exports = (config) => {
  config = withDangerousMod(config, ['android', async (mod) => {
    const dir = path.join(mod.modRequest.platformProjectRoot, 'app', 'src', 'main', 'res', 'xml');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'data_extraction_rules.xml'), RULES);
    return mod;
  }]);
  // MASVS L2 CODE-1 (operator, asevt:Eh35DCKNihMo): Android 10 is the floor (TLS 1.3 by default, file-based encryption, BiometricPrompt, scoped storage).
  config = withGradleProperties(config, (mod) => {
    mod.modResults = mod.modResults.filter((item) => !(item.type === 'property' && item.key === 'android.minSdkVersion'));
    mod.modResults.push({ type: 'property', key: 'android.minSdkVersion', value: '29' });
    // Native libraries compressed in the APK (13/11: stored they made it 69 MiB, over the 64 MiB one answer Nous 0.2.37 takes from Shared).
    mod.modResults = mod.modResults.filter((item) => !(item.type === 'property' && item.key === 'expo.useLegacyPackaging'));
    mod.modResults.push({ type: 'property', key: 'expo.useLegacyPackaging', value: 'true' });
    return mod;
  });
  return withAndroidManifest(config, (mod) => {
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(mod.modResults);
    application.$['android:dataExtractionRules'] = '@xml/data_extraction_rules';
    // Whichever of this and expo-secure-store runs first, Android 11 and lower keep secure-store's rules (the file ships in its library).
    application.$['android:fullBackupContent'] ??= '@xml/secure_store_backup_rules';
    // MASVS L2 NETWORK-1: targetSdk 28+ refuses cleartext only on Android 9+; Android 7-8.1 (minSdk 24) permits it unless the manifest says so.
    application.$['android:usesCleartextTraffic'] = 'false';
    // MASVS L2 PRIVACY-1: Firebase makes no FCM token at start for every install; push.ts asks for one only once notifications are on.
    AndroidConfig.Manifest.addMetaDataItemToMainApplication(application, 'firebase_messaging_auto_init_enabled', 'false');
    return mod;
  });
};
