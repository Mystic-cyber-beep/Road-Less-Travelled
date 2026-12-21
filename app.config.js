// Extends app.json so CI can stamp each APK with an increasing build number
// (Android only installs an update if its versionCode is not lower; iPhone builds get one too).
module.exports = ({ config }) => {
  const build = Number(process.env.RLT_BUILD_NUMBER || 0);
  return {
    ...config,
    android: { ...config.android, versionCode: build > 0 ? build : config.android.versionCode },
    ios: { ...config.ios, buildNumber: build > 0 ? String(build) : config.ios?.buildNumber },
    extra: { ...config.extra, buildNumber: build || null, commit: process.env.GITHUB_SHA || null },
  };
};
