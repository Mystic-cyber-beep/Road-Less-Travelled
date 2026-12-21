// Extends app.json so CI can stamp each APK with an increasing build number
// (Android only installs an update if its versionCode is not lower).
module.exports = ({ config }) => {
  const build = Number(process.env.RLT_BUILD_NUMBER || 0);
  return {
    ...config,
    android: { ...config.android, versionCode: build > 0 ? build : config.android.versionCode },
    extra: { ...config.extra, buildNumber: build || null, commit: process.env.GITHUB_SHA || null },
  };
};
