// Extends app.json so CI can stamp each build with an increasing build number
// (Android only installs an update if its versionCode is not lower; iPhone builds get one too).
// The visible version (Android versionName, iPhone short version) matches the release file:
// RoadLessTravelled-1.0.<build>.apk shows "1.0.<build>" in the phone's App info and in Profile.
module.exports = ({ config }) => {
  const build = Number(process.env.RLT_BUILD_NUMBER || 0);
  const version = build > 0 ? `1.0.${build}` : config.version;
  const live = liveTest(process.env);
  return {
    ...config,
    version,
    android: { ...config.android, versionCode: build > 0 ? build : config.android.versionCode },
    ios: { ...config.ios, buildNumber: build > 0 ? String(build) : config.ios?.buildNumber },
    extra: { ...config.extra, buildNumber: build || null, commit: process.env.GITHUB_SHA || null, ...(live ? { liveTest: live } : {}) },
  };
};

// The private live-sharing test (src/config/liveTest.ts, docs/LIVE_TWO_PHONE_TEST.md). Normal and store
// builds set neither value and are unchanged. A build given a wrong one stops here instead of going out.
function liveTest(env) {
  const url = env.EXPO_PUBLIC_LIVE_TEST_URL, key = env.EXPO_PUBLIC_LIVE_TEST_KEY;
  if (!url && !key && env.RLT_LIVE_TEST !== '1') return null;
  const stop = (why) => { throw new Error(`Live test build stopped: ${why}`); };
  if (env.RLT_LIVE_TEST !== '1' || !url || !key) stop('it needs RLT_LIVE_TEST=1, EXPO_PUBLIC_LIVE_TEST_URL and EXPO_PUBLIC_LIVE_TEST_KEY together');
  if (env.EXPO_PUBLIC_SAMPLE_DATA === '1') stop('no sample data in a build for real phones');
  const ref = (/^https:\/\/([a-z0-9]{20})\.supabase\.co\/?$/.exec(url) || [])[1];
  if (!ref) stop('the address must be https://<project>.supabase.co');
  const family = require('fs').readFileSync(require('path').join(__dirname, 'src/config/server.ts'), 'utf8');
  if (!/url: "https:\/\/[a-z0-9]{20}\.supabase\.co"/.test(family)) stop('the family server’s address can’t be read, so it can’t be ruled out');
  if (family.includes(ref)) stop('that is the family’s own server');
  if (!/^sb_publishable_[\w-]+$/.test(key)) {
    let c = {};
    try { c = JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString()); } catch {}
    if (c.role !== 'anon') stop('only the project’s PUBLIC key may be built in');
    if (c.ref !== ref) stop('the key belongs to a different project');
  }
  return ref;
}
