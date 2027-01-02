// "Ask out loud" (src/services/ask.ts). OFF unless a build is made with EXPO_PUBLIC_ASK=1, and then only where directions are on and never in
// a version for the stores (the same rule as ASK in src/config/release.ts). Off, this hands the settings back untouched: app.json goes on
// blocking Android's microphone permission, the iPhone is given no reason to ask for one, and modules/rlt-ask builds to nothing there.
const { withAndroidManifest, withInfoPlist } = require('expo/config-plugins');

const MIC = 'android.permission.RECORD_AUDIO', EARS = 'android.speech.RecognitionService';
const askOn = (env = process.env) => env.EXPO_PUBLIC_ASK === '1' && env.EXPO_PUBLIC_NAVIGATION === '1' && env.EXPO_PUBLIC_STORE !== '1';
const WORDS = {
  NSMicrophoneUsageDescription: 'So you can ask for a place out loud. It only listens after you press the microphone button, and nothing you say is recorded or kept.',
  NSSpeechRecognitionUsageDescription: 'To understand the place you ask for. Your phone does this itself where it can; if it can’t, the app tells you first and you can say no.',
};

/** Android 11 and later: the app has to say it will look for the phone's own speech service before it can see it. */
const withEars = (config) => withAndroidManifest(config, (c) => {
  const m = c.modResults.manifest, q = (m.queries ??= [{}]);
  const had = q.some((x) => x.intent?.some((i) => i.action?.some((a) => a.$['android:name'] === EARS)));
  if (!had) (q[0].intent ??= []).push({ action: [{ $: { 'android:name': EARS } }] });
  // the photo picker is told never to have the microphone, and writes its own "remove" into the made file whatever the settings above say
  // (the practice Android, run 144). This runs after it, as it is listed before it in app.json: one plain line, and no "remove"
  m['uses-permission'] = [...(m['uses-permission'] ?? []).filter((x) => x.$['android:name'] !== MIC), { $: { 'android:name': MIC } }];
  return c;
});
const withWords = (config) => withInfoPlist(config, (c) => { Object.assign(c.modResults, WORDS); return c; });

module.exports = (config) => {
  if (!askOn()) return config;
  const a = config.android ?? {};
  const android = { ...a, permissions: [...new Set([...(a.permissions ?? []), MIC])], blockedPermissions: (a.blockedPermissions ?? []).filter((p) => p !== MIC) };
  return withEars(withWords({ ...config, android }));
};
Object.assign(module.exports, { askOn, MIC, EARS, WORDS });
