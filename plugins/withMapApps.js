// Lets the app ask the phone one thing: is Waze installed? (services/navigation.ts), so a missing app gets
// a plain answer instead of a dead web page. Android 11+ hides other apps unless they are named here.
const { withAndroidManifest, withInfoPlist } = require('expo/config-plugins');
module.exports = function withMapApps(config) {
  config = withInfoPlist(config, (c) => {
    c.modResults.LSApplicationQueriesSchemes = [...new Set([...(c.modResults.LSApplicationQueriesSchemes ?? []), 'waze'])];
    return c;
  });
  return withAndroidManifest(config, (c) => {
    const m = c.modResults.manifest;
    m.queries = m.queries ?? [];
    if (!JSON.stringify(m.queries).includes('"waze"')) m.queries.push({ intent: [{ action: [{ $: { 'android:name': 'android.intent.action.VIEW' } }], data: [{ $: { 'android:scheme': 'waze' } }] }] });
    return c;
  });
};
