// Puts one uploaded build in the existing private outside-testers group and asks Apple for its beta review.
//   node beta-review.mjs <build number> <notes file>
// Not an App Store submission: it never makes a group, adds or lists a tester, or turns on a public link,
// and it stops if a group has one. Earlier approved builds stay as they are. Prints no names, emails or IDs.
import fs from 'node:fs';
import { api } from './asc.mjs';

const [number, notesFile] = process.argv.slice(2);
if (!/^\d+$/.test(number || '') || !notesFile) { console.error('usage: beta-review.mjs <build number> <notes file>'); process.exit(1); }
const stop = (m) => { console.log(`::error::${m}`); process.exit(1); };
const notes = fs.readFileSync(notesFile, 'utf8').trim();
if (!notes || notes.length > 4000) stop('The notes must be 1 to 4,000 characters');

const app = (await api('/v1/apps?filter[bundleId]=app.roadlesstravelled')).data[0] ?? stop('App entry not found');
const groups = (await api(`/v1/betaGroups?filter[app]=${app.id}&limit=50`)).data.filter((g) => !g.attributes.isInternalGroup);
if (groups.some((g) => g.attributes.publicLinkEnabled)) stop('A group has a public link switched on: nothing changed');
if (groups.length !== 1) stop(`Expected one outside group, found ${groups.length}: nothing changed`);

// Apple takes a while to process an upload
let build;
for (let i = 0; i < 40; i++) {
  build = (await api(`/v1/builds?filter[app]=${app.id}&filter[version]=${number}&limit=1`)).data[0];
  const s = build?.attributes.processingState ?? 'not there yet';
  console.log(`build ${number}: ${s}`);
  if (s === 'VALID') break;
  if (s === 'FAILED' || s === 'INVALID') stop('Apple could not use this build');
  await new Promise((r) => setTimeout(r, 45_000));
}
if (build?.attributes.processingState !== 'VALID') stop('Apple is still processing it. Run this again later');
if (build.attributes.usesNonExemptEncryption !== false) stop('The encryption question is not answered for this build');
const state = async () => (await api(`/v1/builds/${build.id}/buildBetaDetail`)).data.attributes.externalBuildState;
let now = await state();
console.log(`outside testing before: ${now}`);

if (now === 'READY_FOR_BETA_SUBMISSION') {
  const texts = (await api(`/v1/builds/${build.id}/betaBuildLocalizations`)).data;
  for (const t of texts) await api(`/v1/betaBuildLocalizations/${t.id}`, { method: 'PATCH', body: JSON.stringify({ data: { type: 'betaBuildLocalizations', id: t.id, attributes: { whatsNew: notes } } }) });
  if (!texts.length) await api('/v1/betaBuildLocalizations', { method: 'POST', body: JSON.stringify({ data: { type: 'betaBuildLocalizations', attributes: { locale: app.attributes.primaryLocale, whatsNew: notes }, relationships: { build: { data: { type: 'builds', id: build.id } } } } }) });
  await api(`/v1/betaGroups/${groups[0].id}/relationships/builds`, { method: 'POST', body: JSON.stringify({ data: [{ type: 'builds', id: build.id }] }) });
  console.log('Notes added, build put in the private outside group.');
  // adding it to a group can already send it for review
  if ((await state()) === 'READY_FOR_BETA_SUBMISSION') {
    await api('/v1/betaAppReviewSubmissions', { method: 'POST', body: JSON.stringify({ data: { type: 'betaAppReviewSubmissions', relationships: { build: { data: { type: 'builds', id: build.id } } } } }) });
  }
  now = await state();
} else console.log('Not waiting to be submitted, so nothing changed.');
console.log(`outside testing now: ${now}`);
