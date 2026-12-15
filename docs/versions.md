# Versions and signing

Plan clipboard:3ehZgZQhxvio, step 4 (2026-10-27).

## Version scheme

- One version, `MAJOR.MINOR.PATCH`, in `app.json` (`expo.version`) and `package.json`; `npm run version -- <x.y.z | patch | minor |
  major>` (scripts/bump-version.mjs) changes both and adds the version's heading to CHANGELOG.md.
- The Android `versionCode` is computed in `app.config.js`: `MAJOR × 10000 + MINOR × 100 + PATCH` (0.2.0 → 200, 0.2.1 → 201,
  1.0.0 → 10000). MINOR and PATCH stay under 100, so a newer version always has the higher code and installs over the older one.
  0.1.0 had none (Expo's default 1).
- PATCH: fixes; MINOR: a brief's new views or features; MAJOR: when the operator publishes it (not before: no store, no publishing).
- Like SpaceApp Android (`0.1.N`, `versionCode = 100 + N`), the scheme is readable from the code alone; unlike it, nothing is
  bumped by hand in more than one file.

## FCM config

`google-services.json` for `com.oll4.spaceapp.nous` (Firebase project spaceapp-mobile, app id
`1:1026322729779:android:aeba649d59ca847e04cc46`, created 2026-10-27 through the Firebase Management API with SpaceApp's FCM service
account) lives outside the repository, mode 600: `~/agent-workspace/android-setup/google-services-nous.secret.json`, or the path in
`NOUS_GOOGLE_SERVICES_JSON`. `app.config.js` adds it to the build only when it is there (`extra.fcm`); without it the app builds
with local notifications only. SpaceApp's server needs no change: it pushes with the same project's service account.

## Release key

- A new key for this app only, made 2026-10-27: PKCS12, RSA 2048, alias `nous`, valid until 2056-10-19,
  `CN=Nous, OU=SpaceApp, O=oll4.com`.
  - SHA-1 `43:98:4E:81:CE:31:58:E2:A1:19:04:F8:DB:9A:AF:6D:A2:D0:30:F0`
  - SHA-256 `FD:45:81:C0:14:54:02:52:39:4C:80:A0:58:44:04:B0:28:46:D2:37:95:62:AA:FD:1E:3E:3C:9F:E3:14:BE:B6`
- In the operator's Vault (space_vault_key_list): "com.oll4.spaceapp.nous Android release keystore password (alias nous)" and
  "com.oll4.spaceapp.nous Android release keystore, PKCS12 base64". The keystore file is also at
  `~/agent-workspace/android-setup/nous-release.keystore` (mode 600, useless without the password). Never in the repository.
- App Studio's builder signed with the Android debug keystore only, so 0.2.0 was first built debug-signed (installs over 0.1.0).
  Nous decided (2026-10-27) to give the builder a release mode; it shipped to stable (promote q-20261027-185354-d108) and
  `space_appstudio_build_apk {dir, signing: "release"}` builds this app signed with the key above: the key is installed from the
  Vault for apksigner and deleted right after. 0.2.0 release-signed: artifact:P4LTIjM-kgdr (signer SHA-256 fd4581c0…beb6, v2+v3).
  From here on build release-signed.
- Switching an installed app from the debug key to this key is not an update: Android refuses an APK signed by another key over the
  installed one. The first release-signed build needs the debug-signed app uninstalled once (its offline copy and settings go
  with it); every later release-signed build updates in place.
