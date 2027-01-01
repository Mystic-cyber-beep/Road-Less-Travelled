// "Share → Road Less Travelled" on Android: the app appears in the share sheet for text and links
// (a Google Maps place, an Instagram reel, a blog). The shared text arrives as the deep link
// roadlesstravelled://add-link?text=…, which the Save to Road Less Travelled screen reads. Nothing
// is fetched from the link; the text is capped at 12,000 characters (a whole drive can be inside a link: src/core/sharedDrive.ts).
const { withAndroidManifest, withMainActivity } = require('expo/config-plugins');

const MARK = '// rlt-share-intent';

function withShareFilter(config) {
  return withAndroidManifest(config, (c) => {
    const app = c.modResults.manifest.application?.[0];
    const main = app?.activity?.find((a) => a.$['android:name'] === '.MainActivity');
    if (!main) throw new Error('withShareIntent: MainActivity not found in AndroidManifest.xml');
    main['intent-filter'] = main['intent-filter'] ?? [];
    const has = main['intent-filter'].some((f) => f.action?.some((a) => a.$['android:name'] === 'android.intent.action.SEND'));
    if (!has) {
      main['intent-filter'].push({
        action: [{ $: { 'android:name': 'android.intent.action.SEND' } }],
        category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }],
        data: [{ $: { 'android:mimeType': 'text/plain' } }],
      });
    }
    return c;
  });
}

const KOTLIN_HELPER = `
  ${MARK}: a shared text or link becomes the deep link to the Save screen
  private fun rltShareToView(i: android.content.Intent?): android.content.Intent? {
    if (i == null || i.action != android.content.Intent.ACTION_SEND) return i
    val text = listOfNotNull(i.getStringExtra(android.content.Intent.EXTRA_TEXT), i.getStringExtra(android.content.Intent.EXTRA_SUBJECT))
      .joinToString("\\n").trim().take(12000)
    if (text.isEmpty()) return i
    val uri = android.net.Uri.parse("roadlesstravelled://add-link").buildUpon().appendQueryParameter("text", text).build()
    return android.content.Intent(android.content.Intent.ACTION_VIEW, uri).setPackage(packageName)
  }

  override fun onNewIntent(intent: android.content.Intent) {
    val next = rltShareToView(intent) ?: intent
    setIntent(next)
    super.onNewIntent(next)
  }
`;

function withShareActivity(config) {
  return withMainActivity(config, (c) => {
    let src = c.modResults.contents;
    if (c.modResults.language !== 'kt') throw new Error('withShareIntent: expected a Kotlin MainActivity');
    if (src.includes(MARK)) return c;
    if (/override fun onNewIntent/.test(src)) throw new Error('withShareIntent: MainActivity already overrides onNewIntent; merge by hand');
    // before the activity is created: swap the SEND intent for the deep link
    const created = src.replace(/(override fun onCreate\(savedInstanceState: Bundle\?\) \{\n)/, `$1    rltShareToView(intent)?.let { setIntent(it) } ${MARK}\n`);
    if (created === src) throw new Error('withShareIntent: onCreate not found in MainActivity');
    src = created.replace(/\n}\s*$/, `\n${KOTLIN_HELPER}}\n`);
    c.modResults.contents = src;
    return c;
  });
}

module.exports = function withShareIntent(config) {
  return withShareActivity(withShareFilter(config));
};
