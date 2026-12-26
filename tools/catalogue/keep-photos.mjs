#!/usr/bin/env node
/**
 * A rebuild must never lose a photo: the photo step has a time limit and Commons can refuse
 * requests, so a fresh build can find fewer photos than the last one. This carries every photo
 * of the previous catalogue over to the same destination in the new one (matched by id or any
 * alias), keeping the new build's lead photo first and never listing a file twice.
 *
 *   node tools/catalogue/keep-photos.mjs <previous catalogue.json> <new catalogue.json>
 * The new file is rewritten in place; a line of counts is printed.
 */
import fs from 'node:fs';

const [prevFile, nextFile, reviewsFile = new URL('./reviews.json', import.meta.url).pathname] = process.argv.slice(2);
if (!prevFile || !nextFile) { console.error('usage: keep-photos.mjs <previous> <new>'); process.exit(2); }
const prev = JSON.parse(fs.readFileSync(prevFile, 'utf8'));
const next = JSON.parse(fs.readFileSync(nextFile, 'utf8'));
const reviews = JSON.parse(fs.readFileSync(reviewsFile, 'utf8')).reviews ?? {};
const ids = (e) => [e.id, ...(e.aliases ?? [])];
const norm = (f) => f.replace(/_/g, ' ').toLowerCase();
/** a file a person turned down for this place (or all its photos) never comes back */
const rejected = (e, file) => ids(e).some((id) => { const r = reviews[id]; return r && (r.photo === 'reject' || r.place === 'reject' || Object.entries(r.photos ?? {}).some(([f, v]) => v === 'reject' && norm(f) === norm(file))); });
const photosOf = (e) => [...(e.photo ? [e.photo] : []), ...(e.more ?? [])];
const old = new Map();
for (const e of prev.places ?? []) if (photosOf(e).length) for (const id of ids(e)) if (!old.has(id)) old.set(id, e);

let places = 0, photos = 0, gained = 0;
for (const e of next.places ?? []) {
  const was = ids(e).map((id) => old.get(id)).find(Boolean);
  if (!was) continue;
  const now = photosOf(e);
  const seen = new Set(now.map((p) => p.file));
  // a person's rejection in the new build wins: only add files the new build didn't consider
  const add = photosOf(was).filter((p) => !seen.has(p.file) && !rejected(e, p.file));
  if (!add.length) continue;
  const list = [...now, ...add];
  delete e.photo; delete e.more;
  e.photo = list[0];
  if (list.length > 1) e.more = list.slice(1);
  places++; photos += add.length; if (!now.length) gained++;
}
// one destination per photo file: where the previous build had it, else its own item before a nearby find
const owner = new Map();
for (const e of prev.places ?? []) for (const p of photosOf(e)) if (!owner.has(norm(p.file))) owner.set(norm(p.file), e.id);
const holders = new Map();
for (const e of next.places ?? []) for (const p of photosOf(e)) holders.set(norm(p.file), [...(holders.get(norm(p.file)) ?? []), e]);
const rank = (e, f) => { const l = photosOf(e); const i = l.findIndex((p) => norm(p.file) === f); return (l[i].match === 'item' ? 0 : 2) + (i === 0 ? 0 : 1); };
let dropped = 0;
for (const [f, hs] of holders) {
  const uniq = [...new Set(hs)];
  if (uniq.length < 2) continue;
  const prevId = owner.get(f);
  const keep = uniq.find((e) => ids(e).includes(prevId)) ?? [...uniq].sort((a, b) => rank(a, f) - rank(b, f))[0];
  for (const e of uniq) {
    if (e === keep) continue;
    const list = photosOf(e).filter((p) => norm(p.file) !== f);
    delete e.photo; delete e.more;
    if (list[0]) e.photo = list[0];
    if (list.length > 1) e.more = list.slice(1);
    dropped++;
  }
}
fs.writeFileSync(nextFile, JSON.stringify(next));
console.log(`kept from the previous build: ${photos} photos on ${places} places (${gained} would have had none); ${dropped} copies of a photo already on another place removed`);
