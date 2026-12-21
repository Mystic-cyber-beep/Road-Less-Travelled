#!/usr/bin/env node
/**
 * Sets up Road Less Travelled's own free Supabase project, end to end, through Supabase's
 * Management API:
 *
 *   1. finds the project named "Road-Less-Travelled" (or the one given with --ref). Only with
 *      --create does it create one (Sydney, FREE-plan organisation only). It never changes
 *      or deletes any other project;
 *   2. waits for it to start, then installs supabase/schema.sql (tables, row-level security,
 *      family functions, private photo storage);
 *   3. runs the privacy tests (supabase/tests/rls_test.sql) on the real server inside a
 *      transaction that is rolled back, so they leave nothing behind;
 *   4. configures sign-up: email + password, minimum 8 characters, no confirmation email
 *      (Supabase's free email service only delivers to the project owner's own address);
 *   5. writes the project URL and public client key into src/config/server.ts so the app
 *      works without anyone typing server details.
 *
 * Needs a Supabase personal access token: SUPABASE_ACCESS_TOKEN, or (in Claude's cloud
 * environment) one saved for api.supabase.com, which the network proxy adds itself.
 *
 *   node scripts/supabase-setup.mjs [--ref <project-ref>] [--create [--org <slug>]] [--dry-run]
 */
import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const API = process.env.SUPABASE_API_URL || 'https://api.supabase.com/v1'; // override only for testing
const NAME = 'road-less-travelled';
const REGION = 'ap-southeast-2'; // Sydney: closest to South Australia
const args = process.argv.slice(2);
const argOrg = args.includes('--org') ? args[args.indexOf('--org') + 1] : null;
const dryRun = args.includes('--dry-run');
const argRef = args.includes('--ref') ? args[args.indexOf('--ref') + 1] : null;
// Only ever creates a project when asked to; by default it works on the existing one.
const allowCreate = args.includes('--create');
const token = process.env.SUPABASE_ACCESS_TOKEN || 'added-by-network-proxy';

const log = (...a) => console.log('•', ...a);
function fail(msg) {
  console.error('\n✖ ' + msg);
  process.exit(1);
}

async function api(method, path, body) {
  const res = await fetch(API + path, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  if (!res.ok) {
    const err = new Error(`${method} ${path} → ${res.status}: ${typeof json === 'string' ? json : JSON.stringify(json)}`);
    err.status = res.status;
    throw err;
  }
  return json;
}

const sql = (ref, query) => api('POST', `/projects/${ref}/database/query`, { query });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function findOrCreateProject() {
  if (argRef) {
    const p = await api('GET', `/projects/${argRef}`);
    log(`Using project "${p.name}" (${argRef}).`);
    return { ref: argRef, created: false };
  }
  const projects = await api('GET', '/projects');
  const norm = (n) => String(n).toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const mine = projects.filter((p) => norm(p.name) === NAME);
  log(`Your account has ${projects.length} Supabase project(s); only "${NAME}" will be used.`);
  if (mine.length > 1) fail(`More than one project is named "${NAME}". Rename or delete the extra one first.`);
  if (mine.length === 1) {
    log(`Found existing project "${mine[0].name}" (${mine[0].id}).`);
    return { ref: mine[0].id, created: false };
  }
  if (!allowCreate) fail(`No project named "${NAME}" is visible to this token. Nothing was created (run with --create to let the script create one).`);

  const orgs = await api('GET', '/organizations');
  if (!orgs.length) fail('This Supabase account has no organisation. Create one (free) in the Supabase dashboard first.');
  const detailed = [];
  for (const o of orgs) detailed.push({ ...o, ...(await api('GET', `/organizations/${o.slug ?? o.id}`).catch(() => ({}))) });
  let org = argOrg ? detailed.find((o) => o.slug === argOrg || o.id === argOrg || o.name === argOrg) : null;
  if (argOrg && !org) fail(`No organisation "${argOrg}".`);
  if (!org) {
    const free = detailed.filter((o) => o.plan === 'free');
    if (free.length === 0) {
      fail(
        'None of your Supabase organisations is on the free plan. A project in a paid organisation costs money, ' +
          'so nothing was created. Create a free organisation in the Supabase dashboard and run this again.',
      );
    }
    if (free.length > 1) fail(`Several free organisations: ${free.map((o) => o.slug ?? o.id).join(', ')}. Choose one with --org <slug>.`);
    org = free[0];
  }
  if (org.plan && org.plan !== 'free') fail(`Organisation "${org.name}" is on the "${org.plan}" plan; refusing to add a project that would be billed.`);
  log(`Creating "${NAME}" in organisation "${org.name}" (free plan), region Sydney…`);
  if (dryRun) {
    log('(dry run: stopping before creating anything)');
    process.exit(0);
  }
  const dbPass = randomBytes(24).toString('base64url');
  // keep the database password on this machine only, outside git
  const secretDir = join(ROOT, 'supabase', '.secrets');
  mkdirSync(secretDir, { recursive: true });
  writeFileSync(join(secretDir, 'db-password.txt'), dbPass + '\n', { mode: 0o600 });
  let created;
  try {
    created = await api('POST', '/projects', { name: NAME, organization_slug: org.slug ?? org.id, region: REGION, db_pass: dbPass });
  } catch (e) {
    if (e.status !== 400 && e.status !== 422) throw e;
    created = await api('POST', '/projects', { name: NAME, organization_id: org.slug ?? org.id, region: REGION, db_pass: dbPass });
  }
  log(`Created project ${created.id}. The database password is saved in supabase/.secrets/db-password.txt (not in git).`);
  return { ref: created.id, created: true };
}

async function waitHealthy(ref) {
  for (let i = 0; i < 90; i++) {
    const p = await api('GET', `/projects/${ref}`);
    if (p.status === 'ACTIVE_HEALTHY') return;
    if (p.status === 'INACTIVE' || p.status === 'PAUSED') {
      log('Project is paused; restoring it…');
      await api('POST', `/projects/${ref}/restore`, {}).catch(() => {});
    }
    if (i % 6 === 0) log(`Waiting for the project to start (${p.status})…`);
    await sleep(10_000);
  }
  fail('The project did not start within 15 minutes. Check the Supabase dashboard, then run this again.');
}

async function installSchema(ref) {
  log('Installing tables, row-level security, family functions and photo storage…');
  const schema = readFileSync(join(ROOT, 'supabase', 'schema.sql'), 'utf8');
  for (let i = 0; ; i++) {
    try {
      await sql(ref, schema);
      break;
    } catch (e) {
      // the database can refuse connections for a minute after the project reports healthy
      if (i >= 5) throw e;
      await sleep(15_000);
    }
  }
  const rows = await sql(ref, `
    select c.relname as table, c.relrowsecurity as rls,
           (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname) as policies
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' order by 1`);
  for (const r of rows) {
    if (!r.rls) fail(`Row-level security is OFF for table ${r.table}.`);
    log(`  ${r.table}: row-level security on, ${r.policies} polic${Number(r.policies) === 1 ? 'y' : 'ies'}`);
  }
  const bucket = await sql(ref, `select public from storage.buckets where id = 'photos'`);
  if (!bucket.length || bucket[0].public) fail('The photos bucket is missing or public.');
  log('  photos storage: private');
}

async function runPrivacyTests(ref) {
  log('Running the privacy tests on the real server (inside a transaction that is rolled back)…');
  let t = readFileSync(join(ROOT, 'supabase', 'tests', 'rls_test.sql'), 'utf8')
    .split('\n')
    .filter((l) => !l.startsWith('\\'))
    .join('\n');
  t = `begin;\n${t}\nrollback;`;
  try {
    await sql(ref, t);
  } catch (e) {
    fail(`Privacy test failed on the server: ${e.message}`);
  }
  // each of the 26 checks raises an error if it fails, so getting here means all passed
  const left = await sql(ref, `select count(*)::int as n from auth.users where email like '%@example.com'`);
  if (left[0].n !== 0) fail('Test users were left behind.');
  log('  all privacy checks passed; nothing was left behind');
}

async function configureAuth(ref) {
  log('Configuring sign-up (email + password, at least 8 characters, no confirmation email)…');
  let current = null;
  try {
    current = await api('GET', `/projects/${ref}/config/auth`);
  } catch {}
  if (current) log(`  now: sign-up ${current.disable_signup ? 'OFF' : 'on'}, confirmation emails ${current.mailer_autoconfirm ? 'off' : 'ON'}, min password ${current.password_min_length}`);
  await api('PATCH', `/projects/${ref}/config/auth`, {
    disable_signup: false,
    external_email_enabled: true,
    mailer_autoconfirm: true,
    password_min_length: 8,
    site_url: 'roadlesstravelled://',
    uri_allow_list: 'roadlesstravelled://**',
  });
}

async function clientKey(ref) {
  // The public client key is listed without `reveal` (which only secret keys need).
  const keys = await api('GET', `/projects/${ref}/api-keys`);
  const legacy = keys.find((k) => k.name === 'anon' && k.api_key);
  const publishable = keys.find((k) => k.type === 'publishable' && k.api_key?.startsWith('sb_publishable_'));
  const k = legacy ?? publishable;
  if (!k) fail('Could not read the project’s public client key.');
  // Safety: never build anything but the public key into the app.
  if (k.api_key.startsWith('eyJ')) {
    const role = JSON.parse(Buffer.from(k.api_key.split('.')[1], 'base64url').toString()).role;
    if (role !== 'anon') fail(`Refusing to use a key with role "${role}".`);
  } else if (!k.api_key.startsWith('sb_publishable_')) fail('Unexpected key type.');
  return k.api_key;
}

function writeConfig(url, key) {
  const file = join(ROOT, 'src', 'config', 'server.ts');
  const src = readFileSync(file, 'utf8');
  const out = src.replace(
    /export const BUILT_IN_SERVER[\s\S]*$/,
    `export const BUILT_IN_SERVER: { url: string; anonKey: string } | null = {\n  url: ${JSON.stringify(url)},\n  anonKey: ${JSON.stringify(key)},\n};\n`,
  );
  writeFileSync(file, out);
  log(`Wrote the server address and public key into src/config/server.ts.`);
}

/** For the optional weekly backup: the IPv4 "session pooler" connection string (GitHub's runners have no IPv6). */
async function saveBackupConnection(ref) {
  let pw = '';
  try {
    pw = readFileSync(join(ROOT, 'supabase', '.secrets', 'db-password.txt'), 'utf8').trim();
  } catch {}
  try {
    const cfg = await api('GET', `/projects/${ref}/config/database/pooler`);
    const session = (Array.isArray(cfg) ? cfg : [cfg]).find((c) => c.pool_mode === 'session') ?? (Array.isArray(cfg) ? cfg[0] : cfg);
    const host = session.db_host, user = session.db_user ?? `postgres.${ref}`;
    const conn = `postgresql://${user}:${pw ? encodeURIComponent(pw) : '[YOUR-DATABASE-PASSWORD]'}@${host}:5432/${session.db_name ?? 'postgres'}`;
    mkdirSync(join(ROOT, 'supabase', '.secrets'), { recursive: true });
    writeFileSync(join(ROOT, 'supabase', '.secrets', 'backup-db-url.txt'), conn + '\n', { mode: 0o600 });
    log('Saved the backup connection string in supabase/.secrets/backup-db-url.txt (not in git).');
  } catch (e) {
    log(`(Could not read the pooler settings for backups: ${e.message})`);
  }
}

const { ref } = await findOrCreateProject();
await waitHealthy(ref);
await installSchema(ref);
await runPrivacyTests(ref);
try {
  await configureAuth(ref);
} catch (e) {
  if (e.status !== 403) throw e;
  log('  ⚠ This token may not change sign-up settings. In the dashboard: Authentication → Sign In / Providers → Email:');
  log('    turn OFF "Confirm email" (Supabase\'s free email service only reaches the project owner), then Save.');
}
const url = `https://${ref}.supabase.co`;
writeConfig(url, await clientKey(ref));
await saveBackupConnection(ref);
console.log(`\n✔ Road Less Travelled server ready: ${url}`);
