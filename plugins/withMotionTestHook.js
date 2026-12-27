// Emulator test build only (EXPO_PUBLIC_SAMPLE_DATA=1): lets the CI walkthrough simulate the phone
// sensing "driving started", because an emulator has no real movement to sense. The release
// build never has this flag, so the app ignores such test messages there.
const { withAndroidManifest, AndroidConfig } = require('expo/config-plugins');

module.exports = function withMotionTestHook(config) {
  if (process.env.EXPO_PUBLIC_SAMPLE_DATA !== '1') return config;
  return withAndroidManifest(config, (c) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(c.modResults);
    AndroidConfig.Manifest.addMetaDataItemToMainApplication(app, 'app.roadlesstravelled.MOTION_TEST_HOOK', 'true');
    app.$['android:usesCleartextTraffic'] = 'true'; // the walkthrough's throwaway server is plain http on the same computer
    return c;
  });
};
