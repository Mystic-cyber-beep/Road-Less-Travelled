// App Store signing for one CI run, through the App Store Connect API (Xcode's own cloud signing is
// refused with this key, although the API accepts it).
//   node signing.mjs create <dir>   makes a distribution certificate and one profile per app ID
//   node signing.mjs cleanup <dir>  after a failed run, removes exactly what it made, nothing else
// The private key is made on the build machine, never leaves it and is gone with it. After an upload the
// certificate and profiles stay: Apple can call a build that is waiting for review invalid if its certificate
// is removed. A later run tidies up, keeping the newest earlier upload's (Apple allows only a few certificates).
// Only certificates used by this tool's own "RLT CI <run>" profiles are ever touched.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { api } from './asc.mjs';
import { outdated } from './outdated.mjs';

const [cmd, dir] = process.argv.slice(2);
if (!['create', 'cleanup'].includes(cmd) || !dir) { console.error('usage: signing.mjs create|cleanup <dir>'); process.exit(1); }
const stateFile = path.join(dir, 'made.json');
const GROUP = 'group.app.roadlesstravelled';
const IDS = ['app.roadlesstravelled', 'app.roadlesstravelled.widgets'];

if (cmd === 'cleanup') {
  if (fs.existsSync(path.join(dir, 'uploaded'))) { console.log('Uploaded: its certificate stays while Apple reviews the build.'); process.exit(0); }
  if (!fs.existsSync(stateFile)) { console.log('Nothing to remove.'); process.exit(0); }
  const made = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  let failed = 0;
  for (const p of [...made.profiles.map((id) => `/v1/profiles/${id}`), ...(made.cert ? [`/v1/certificates/${made.cert}`] : [])]) {
    try { await api(p, { method: 'DELETE' }); } catch (e) { failed++; console.log(`::warning::${e.message.replace(/\/[A-Z0-9]{8,}/g, '')}`); }
  }
  console.log(failed ? `${failed} temporary item(s) could not be removed` : 'Temporary certificate and profiles removed.');
  process.exit(0);
}

fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
const at = (f) => path.join(dir, f);
const made = { cert: null, profiles: [] };
const save = () => fs.writeFileSync(stateFile, JSON.stringify(made));
save();

const old = outdated((await api('/v1/profiles?limit=200&include=certificates')).data);
for (const p of [...old.profiles.map((id) => `/v1/profiles/${id}`), ...old.certs.map((id) => `/v1/certificates/${id}`)]) {
  try { await api(p, { method: 'DELETE' }); } catch (e) { console.log(`::warning::${e.message.replace(/\/[A-Z0-9]{8,}/g, '')}`); }
}

execFileSync('/usr/bin/openssl', ['req', '-new', '-newkey', 'rsa:2048', '-nodes', '-keyout', at('key.pem'), '-out', at('req.csr'), '-subj', '/CN=Road Less Travelled CI'], { stdio: 'pipe' });
const cert = await api('/v1/certificates', {
  method: 'POST',
  body: JSON.stringify({ data: { type: 'certificates', attributes: { certificateType: 'DISTRIBUTION', csrContent: fs.readFileSync(at('req.csr'), 'utf8') } } }),
});
made.cert = cert.data.id; save();
fs.writeFileSync(at('cert.cer'), Buffer.from(cert.data.attributes.certificateContent, 'base64'));
console.log('Temporary distribution certificate made.');

const found = (await api('/v1/bundleIds?limit=200')).data;
const missing = [];
for (const identifier of IDS) {
  const bundle = found.find((d) => d.attributes.identifier === identifier);
  if (!bundle) throw new Error(`${identifier} is not registered`);
  const p = await api('/v1/profiles', {
    method: 'POST',
    body: JSON.stringify({
      data: {
        type: 'profiles',
        attributes: { name: `RLT CI ${process.env.GITHUB_RUN_ID || 'local'} ${identifier}`, profileType: 'IOS_APP_STORE' },
        relationships: {
          bundleId: { data: { type: 'bundleIds', id: bundle.id } },
          certificates: { data: [{ type: 'certificates', id: made.cert }] },
        },
      },
    }),
  });
  made.profiles.push(p.data.id); save();
  const body = Buffer.from(p.data.attributes.profileContent, 'base64');
  fs.writeFileSync(at(`${p.data.attributes.uuid}.mobileprovision`), body);
  const ok = body.toString('latin1').includes(`<string>${GROUP}</string>`);
  if (!ok) missing.push(identifier);
  console.log(`${identifier}: App Store profile made, App Group ${ok ? 'included' : 'MISSING'}`);
}
if (missing.length) {
  console.log(`::error::The App Group ${GROUP} is not assigned to ${missing.join(' and ')} in the Apple Developer portal (Apple offers no API for it)`);
  process.exit(1);
}
