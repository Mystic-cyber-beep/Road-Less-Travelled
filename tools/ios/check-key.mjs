// Read-only check of what the App Store Connect key may do. Only sends GET requests, changes
// nothing, and prints status codes and Apple's error titles: never the key, names, emails or IDs.
import { iss, kid, p8, token } from './asc.mjs';

async function get(path) {
  const r = await fetch(`https://api.appstoreconnect.apple.com${path}`, { headers: { Authorization: `Bearer ${token()}` } });
  const text = await r.text();
  let json = {};
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  const why = (json.errors || []).map((e) => `${e.code}: ${e.title}`).join('; ');
  return { status: r.status, ok: r.ok, why, data: json.data || [] };
}
const say = (label, r, extra = '') => console.log(`${label}: HTTP ${r.status} ${r.why}${extra}`);

const team = process.env.APPLE_TEAM_ID || '';
const ids = await get('/v1/bundleIds?limit=50');
const mine = ids.data.filter((d) => d.attributes.identifier.startsWith('app.roadlesstravelled'));
say('App IDs', ids, ` | ours: ${mine.length}`);
for (const d of mine) console.log(`  ${d.attributes.identifier}: team ID secret ${d.attributes.seedId === team ? 'matches' : 'DOES NOT MATCH'}`);
console.log(`Team ID secret: ${team.length} characters, ${/^[A-Z0-9]{10}$/.test(team) ? 'normal format' : 'UNEXPECTED format (should be 10 capitals/digits)'}`);
console.log(`Key text: ${/\r/.test(p8) ? 'has Windows line ends' : 'plain line ends'}, ${p8.trim().split('\n').length} lines, ${p8 === p8.trim() ? 'no' : 'has'} stray space around it`);
for (const [n, v] of [['Key ID', kid], ['Issuer ID', iss]]) console.log(`${n}: ${v === v.trim() ? 'no stray space' : 'HAS STRAY SPACE'}`);
const app = await get('/v1/apps?filter[bundleId]=app.roadlesstravelled');
say('App entry', app, ` | found: ${app.data.length}`);
// Listing users is only allowed for an Admin key, and cloud signing needs an Admin key
const users = await get('/v1/users?limit=1');
say('Admin-only request', users, users.ok ? ' | key has Admin access' : ' | key is probably NOT Admin');
const certs = await get('/v1/certificates?limit=50');
say('Certificates', certs, ` | ${certs.data.map((c) => c.attributes.certificateType).join(', ') || 'none'}`);
const profiles = await get('/v1/profiles?limit=50');
say('Profiles', profiles, ` | ${profiles.data.map((p) => p.attributes.profileType).join(', ') || 'none'}`);
