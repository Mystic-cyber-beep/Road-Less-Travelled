// Extends app.json so CI can stamp each build with an increasing build number
// (Android only installs an update if its versionCode is not lower; iPhone builds get one too).
// The visible version (Android versionName, iPhone short version) matches the release file:
// RoadLessTravelled-1.0.<build>.apk shows "1.0.<build>" in the phone's App info and in Profile.
module.exports = ({ config }) => {
  const build = Number(process.env.RLT_BUILD_NUMBER || 0);
  const version = build > 0 ? `1.0.${build}` : config.version;
  return {
    ...config,
    version,
    android: { ...config.android, versionCode: build > 0 ? build : config.android.versionCode },
    ios: { ...config.ios, buildNumber: build > 0 ? String(build) : config.ios?.buildNumber },
    extra: { ...config.extra, buildNumber: build || null, commit: process.env.GITHUB_SHA || null },
  };
};
