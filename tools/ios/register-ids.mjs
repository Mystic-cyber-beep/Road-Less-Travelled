// Registers the app's bundle IDs with Apple (App Store Connect API), so the founder can pick
// app.roadlesstravelled when creating the app entry. Safe to run again: existing IDs are kept.
// Reads the key from the environment (ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_P8); never prints it.
// The App Group itself (group.app.roadlesstravelled) cannot be created through the API: Xcode's
// automatic signing registers and assigns it during the signed TestFlight build.
import crypto from 'node:crypto';

const { ASC_KEY_ID: kid, ASC_ISSUER_ID: iss, ASC_KEY_P8: p8 } = process.env;
if (!kid || !iss || !p8) { console.error('Missing ASC_KEY_ID, ASC_ISSUER_ID or ASC_KEY_P8'); process.exit(1); }

const b64 = (o) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');
function token() {
  const now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: 'ES256', kid, typ: 'JWT' });
  const body = b64({ iss, iat: now, exp: now + 15 * 60, aud: 'appstoreconnect-v1' });
  const sig = crypto.sign('sha256', Buffer.from(`${head}.${body}`), { key: p8, dsaEncoding: 'ieee-p1363' });
  return `${head}.${body}.${sig.toString('base64url')}`;
}
async function api(path, init = {}) {
  const r = await fetch(`https://api.appstoreconnect.apple.com${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json' },
  });
  const text = await r.text();
  const json = text ? JSON.parse(text) : {};
  if (!r.ok) {
    const why = (json.errors || []).map((e) => `${e.title}: ${e.detail}`).join('; ');
    throw new Error(`${init.method || 'GET'} ${path.split('?')[0]} → HTTP ${r.status} ${why}`);
  }
  return json;
}

const IDS = [
  { identifier: 'app.roadlesstravelled', name: 'Road Less Travelled' },
  { identifier: 'app.roadlesstravelled.widgets', name: 'Road Less Travelled Widgets' },
];

for (const { identifier, name } of IDS) {
  const found = await api(`/v1/bundleIds?filter[identifier]=${encodeURIComponent(identifier)}&limit=5`);
  let id = (found.data || []).find((d) => d.attributes.identifier === identifier)?.id;
  if (id) console.log(`${identifier}: already registered`);
  else {
    const made = await api('/v1/bundleIds', {
      method: 'POST',
      body: JSON.stringify({ data: { type: 'bundleIds', attributes: { identifier, name, platform: 'IOS' } } }),
    });
    id = made.data.id;
    console.log(`${identifier}: registered`);
  }
  const caps = await api(`/v1/bundleIds/${id}/bundleIdCapabilities`);
  if ((caps.data || []).some((c) => c.attributes.capabilityType === 'APP_GROUPS')) console.log(`${identifier}: App Groups already on`);
  else {
    await api('/v1/bundleIdCapabilities', {
      method: 'POST',
      body: JSON.stringify({
        data: {
          type: 'bundleIdCapabilities',
          attributes: { capabilityType: 'APP_GROUPS' },
          relationships: { bundleId: { data: { type: 'bundleIds', id } } },
        },
      }),
    });
    console.log(`${identifier}: App Groups switched on`);
  }
}
console.log('Done. The founder can now create the app entry in App Store Connect with bundle ID app.roadlesstravelled.');
