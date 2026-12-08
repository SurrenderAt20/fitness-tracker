// Backup and restore for the Fitness Tracker's Supabase project. Node 20+, no packages.
//
//   node backup/supabase-backup.mjs backup  <dir>            copy every table and photo into <dir>
//   node backup/supabase-backup.mjs restore <dir>            show what a restore would put back
//   node backup/supabase-backup.mjs restore <dir> --apply    put back what is missing: workouts (with
//                                                            their sets), pints and photos. Never changes
//                                                            or deletes what is still there.
//
// Needs SUPABASE_URL and SUPABASE_KEY (the publishable key from js/config.js) in the environment.
// The backup also calls keep_awake() (supabase/heartbeat.sql), so the free project never pauses.
//
// <dir> gets data/<table>.json (exact copy, used by restore), data/<table>.csv (opens in a spreadsheet)
// and photos/<path in the bucket>. Photos are only downloaded once and never removed from the backup.

import { mkdir, readFile, writeFile, readdir, access } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';

// In restore order: a set points to its workout.
const TABLES = [
  { name: 'workouts', key: 'id' },
  { name: 'sets', key: 'id' },
  { name: 'pints', key: 'race_no', optional: true },
];
const BUCKET = 'checkins';
const PAGE = 1000;

const URL_ = (process.env.SUPABASE_URL ?? '').replace(/\/$/, '');
const KEY = process.env.SUPABASE_KEY ?? '';
if (!URL_ || !KEY) fail('Set SUPABASE_URL and SUPABASE_KEY first.');
const headers = { apikey: KEY, 'Content-Type': 'application/json' };

function fail(msg) {
  console.error(`::error::${msg}`);
  process.exit(1);
}
const warn = (msg) => console.log(`::warning::${msg}`);

async function call(path, init = {}) {
  const res = await fetch(`${URL_}${path}`, { ...init, headers: { ...headers, ...init.headers } });
  const text = await res.text();
  const body = text ? JSON.parse(text) : null;
  return { ok: res.ok, status: res.status, body };
}

/* ---------- reading ---------- */

async function readTable({ name, key, optional }) {
  const rows = [];
  for (let offset = 0; ; offset += PAGE) {
    const r = await call(`/rest/v1/${name}?select=*&order=${key}.asc&limit=${PAGE}&offset=${offset}`);
    if (!r.ok) {
      if (optional && (r.status === 404 || r.body?.code === 'PGRST205' || r.body?.code === '42P01')) return null;
      fail(`Couldn't read ${name}: ${r.status} ${JSON.stringify(r.body)}`);
    }
    rows.push(...r.body);
    if (r.body.length < PAGE) return rows;
  }
}

// Every file in the bucket, walking into folders.
async function listPhotos(prefix = '') {
  const out = [];
  for (let offset = 0; ; offset += PAGE) {
    const r = await call(`/storage/v1/object/list/${BUCKET}`, {
      method: 'POST',
      body: JSON.stringify({ prefix, limit: PAGE, offset, sortBy: { column: 'name', order: 'asc' } }),
    });
    if (!r.ok) fail(`Couldn't list photos in ${prefix || 'the bucket'}: ${r.status} ${JSON.stringify(r.body)}`);
    for (const item of r.body) {
      const path = prefix ? `${prefix}/${item.name}` : item.name;
      if (item.id === null) out.push(...(await listPhotos(path)));
      else if (!item.name.startsWith('.')) out.push(path);
    }
    if (r.body.length < PAGE) return out;
  }
}

/* ---------- files ---------- */

const exists = (p) => access(p).then(() => true, () => false);

async function put(path, data) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, data);
}

export function toCsv(rows) {
  if (!rows.length) return '';
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  const cell = (v) => {
    if (v == null) return '';
    const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.join(','), ...rows.map((r) => cols.map((c) => cell(r[c])).join(','))].join('\n') + '\n';
}

async function walk(dir) {
  if (!(await exists(dir))) return [];
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walk(p)));
    else out.push(p);
  }
  return out;
}

/* ---------- backup ---------- */

async function backup(dir) {
  const beat = await call('/rest/v1/rpc/keep_awake', { method: 'POST', body: '{}' });
  if (beat.ok) console.log(`Heartbeat written at ${beat.body}`);
  else warn(`No heartbeat (${beat.status}). Run supabase/heartbeat.sql in Supabase once to add it.`);

  for (const t of TABLES) {
    const rows = await readTable(t);
    if (rows === null) {
      console.log(`${t.name}: no such table, skipped`);
      continue;
    }
    await put(join(dir, 'data', `${t.name}.json`), JSON.stringify(rows, null, 2) + '\n');
    await put(join(dir, 'data', `${t.name}.csv`), toCsv(rows));
    console.log(`${t.name}: ${rows.length} rows`);
  }

  const photos = await listPhotos();
  let fetched = 0;
  for (const path of photos) {
    const file = join(dir, 'photos', path);
    if (await exists(file)) continue;
    const res = await fetch(`${URL_}/storage/v1/object/public/${BUCKET}/${path.split('/').map(encodeURIComponent).join('/')}`);
    if (!res.ok) fail(`Couldn't download photo ${path}: ${res.status}`);
    await put(file, Buffer.from(await res.arrayBuffer()));
    fetched++;
  }
  console.log(`photos: ${photos.length} in Supabase, ${fetched} new downloaded`);
}

/* ---------- restore ---------- */

async function restore(dir, apply) {
  console.log(apply ? 'Restoring…' : 'Dry run. Nothing is changed; add --apply to restore.');
  const load = async (name) => {
    const file = join(dir, 'data', `${name}.json`);
    return (await exists(file)) ? JSON.parse(await readFile(file, 'utf8')) : [];
  };
  const live = async (t) => {
    const rows = await readTable({ ...t, optional: true });
    if (rows === null) fail(`${t.name} doesn't exist in Supabase. Run its setup script in supabase/ first.`);
    return new Set(rows.map((r) => String(r[t.key])));
  };
  const [W, S, P] = TABLES;

  // A workout that is still in Supabase is left exactly as it is, sets included; one that is gone comes
  // back whole. Edits made since the backup are never overwritten.
  const workouts = await load('workouts');
  const haveW = await live(W);
  const goneW = workouts.filter((w) => !haveW.has(String(w.id)));
  const goneIds = new Set(goneW.map((w) => String(w.id)));
  const sets = (await load('sets')).filter((s) => goneIds.has(String(s.workout_id)));
  const pints = await load('pints');
  const haveP = pints.length ? await live(P) : new Set();
  const goneP = pints.filter((p) => !haveP.has(String(p.race_no)));
  console.log(`workouts: ${workouts.length} in the backup, ${goneW.length} missing in Supabase (with ${sets.length} sets)`);
  console.log(`pints: ${pints.length} in the backup, ${goneP.length} missing in Supabase`);

  const root = join(dir, 'photos');
  const files = await walk(root);
  const inBucket = new Set(await listPhotos());
  const pathOf = (f) => relative(root, f).split('\\').join('/');
  const goneF = files.filter((f) => !inBucket.has(pathOf(f)));
  console.log(`photos: ${files.length} in the backup, ${goneF.length} missing in Supabase`);
  if (!apply) return;

  for (const [t, rows] of [[W, goneW], [S, sets], [P, goneP]]) {
    for (let i = 0; i < rows.length; i += 500) {
      const r = await call(`/rest/v1/${t.name}`, {
        method: 'POST',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify(rows.slice(i, i + 500)),
      });
      if (!r.ok) fail(`Couldn't restore ${t.name}: ${r.status} ${JSON.stringify(r.body)}`);
    }
  }
  for (const f of goneF) {
    const path = pathOf(f);
    const res = await fetch(`${URL_}/storage/v1/object/${BUCKET}/${path.split('/').map(encodeURIComponent).join('/')}`, {
      method: 'POST',
      headers: { apikey: KEY, 'Content-Type': 'image/jpeg' },
      body: await readFile(f),
    });
    if (!res.ok) fail(`Couldn't upload photo ${path}: ${res.status} ${await res.text()}`);
  }
  console.log('Restore done.');
}

/* ---------- main ---------- */

const [cmd, dir, flag] = process.argv.slice(2);
if (cmd === 'backup' && dir) await backup(dir);
else if (cmd === 'restore' && dir) await restore(dir, flag === '--apply');
else fail('Usage: supabase-backup.mjs backup <dir> | restore <dir> [--apply]');
