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
// Is the newest upload ready for private testers? VALID + IN_BETA_TESTING / READY_FOR_BETA_TESTING means yes
if (app.data[0]) {
  const id = app.data[0].id;
  const builds = await get(`/v1/builds?filter[app]=${id}&sort=-uploadedDate&limit=5`);
  say('Uploaded builds', builds, ` | found: ${builds.data.length}`);
  for (const b of builds.data) {
    const beta = await get(`/v1/builds/${b.id}/buildBetaDetail`);
    const a = beta.data.attributes || {};
    console.log(`  build ${b.attributes.version}: ${b.attributes.processingState}, internal testing ${a.internalBuildState || 'unknown'}, outside testing ${a.externalBuildState || 'unknown'}, encryption question ${b.attributes.usesNonExemptEncryption === false ? 'answered' : 'NOT answered'}`);
  }
  const groups = await get(`/v1/betaGroups?filter[app]=${id}&limit=20`);
  say('Tester groups', groups, ` | internal: ${groups.data.filter((g) => g.attributes.isInternalGroup).length}, external: ${groups.data.filter((g) => !g.attributes.isInternalGroup).length}`);
}
