// Sends the Fitness Tracker's push notifications. The database calls it after each new workout
// ({"kind":"workout"}) and once a day ({"kind":"nudge"}). It reads the database itself and only sends
// what hasn't been sent yet, so calling it again, or by anyone, never sends anything twice.
// {"kind":"test","person":"Lasse"} sends a test message, only to phones that turned notifications on
// within the last 30 minutes, to check a new setup.
//
// Needs one secret in Supabase: VAPID_PRIVATE_KEY (Edge Functions → Secrets).
// Turn OFF "Verify JWT" for this function, because the database calls it without a login.

import webpush from 'npm:web-push@3.6.7';
import { createClient } from 'npm:@supabase/supabase-js@2';

const PEOPLE = ['Lasse', 'Audrius'];
// Program days that count in the race (weigh-ins don't), with the names used in messages.
const DAYS: Record<string, string> = { U1: 'Upper One', L1: 'Lower + Core', C: 'Cardio Day', U2: 'Upper Two', L2: 'Lower + Core' };
// Keep in step with js/race.js.
const RACE = { start: '2026-12-07', goal: 10 };
const TEAM = { goal: 4, pintEvery: 4 };
// Exercises without records (minutes, not weight or reps). Keep in step with the cardio ones in js/program.js.
const CARDIO = ['Cardio bike', 'Treadmill', 'Rowing machine', 'Cross trainer', 'Stair climber'];
const APP = 'https://surrenderat20.github.io/fitness-tracker/';
const VAPID_PUBLIC_KEY = 'BOjMYbOcus6j1HJyWic68mkfR_Lu0gAO8wqXf_HhWjAEPbJ8GYc4VlXV7RNQfYybp7DPyAvw39fCM2F__-j3rVw';
const NUDGE_AFTER_DAYS = 3;

// The database's own key when Supabase provides it; the app's public key also works, as the app has no login.
const DB_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || Deno.env.get('SUPABASE_ANON_KEY') || '';
const sb = createClient(Deno.env.get('SUPABASE_URL') ?? '', DB_KEY);
let vapidReady = false;
function setUp() {
  if (vapidReady) return;
  const key = (Deno.env.get('VAPID_PRIVATE_KEY') ?? '').trim();
  if (!key) throw new Error('The secret VAPID_PRIVATE_KEY is missing (Edge Functions → Secrets).');
  webpush.setVapidDetails(APP, VAPID_PUBLIC_KEY, key);
  vapidReady = true;
}

type Set = { exercise: string; weight_kg: number | null; reps: number | null };
type Workout = { id: string; person: string; date: string; day_key: string; note?: string | null; created_at: string; notified_at: string | null; sets: Set[] };
type Race = { no: number; start: string; counts: Record<string, number>; winner: string | null; wonAt: string | null };

const other = (p: string) => PEOPLE.find((x) => x !== p) ?? '';
const t = (s: string) => Date.parse(s);

// Same rules as js/race.js: first to RACE.goal program sessions; the next race starts the day it was won.
function runRaces(entries: Workout[]): Race[] {
  const sessions = entries
    .filter((e) => e.day_key in DAYS && PEOPLE.includes(e.person) && e.date >= RACE.start)
    .sort((a, b) => t(a.created_at) - t(b.created_at));
  const fresh = (no: number, start: string): Race => ({ no, start, counts: Object.fromEntries(PEOPLE.map((p) => [p, 0])), winner: null, wonAt: null });
  const races: Race[] = [];
  let cur = fresh(1, RACE.start);
  for (const e of sessions) {
    if (e.date < cur.start) continue;
    cur.counts[e.person]++;
    if (cur.counts[e.person] >= RACE.goal) {
      cur.winner = e.person;
      cur.wonAt = e.created_at;
      races.push(cur);
      cur = fresh(cur.no + 1, e.date);
    }
  }
  races.push(cur);
  return races;
}

// Records, as in the app: an exercise's best set (heavier, or as heavy with more reps; reps only when
// there is no weight) beats every earlier session of that person. The first time is not a record.
function beats(a: Set, b: Set | null) {
  if (!b) return true;
  if (a.weight_kg != null && b.weight_kg != null) return a.weight_kg > b.weight_kg || (a.weight_kg === b.weight_kg && a.reps! > b.reps!);
  return a.reps! > b.reps!;
}
function topSet(sets: Set[]) {
  let best: Set | null = null;
  for (const s of sets) if (s.reps != null && beats(s, best)) best = s;
  return best;
}
const kg = (n: number) => String(Math.round(n * 100) / 100);
const setText = (s: Set) => (s.weight_kg != null ? `${kg(s.weight_kg)} kg × ${s.reps}` : `${s.reps} reps`);
function recordsIn(w: Workout, all: Workout[]) {
  const earlier = all.filter((x) => x.person === w.person && x.id !== w.id && t(x.created_at) < t(w.created_at));
  const out: string[] = [];
  for (const name of new Set((w.sets ?? []).map((s) => s.exercise))) {
    if (CARDIO.includes(name)) continue;
    const top = topSet(w.sets.filter((s) => s.exercise === name));
    const prev = topSet(earlier.flatMap((x) => (x.sets ?? []).filter((s) => s.exercise === name)));
    if (top && prev && beats(top, prev)) out.push(`${name} ${setText(top)}`);
  }
  return out;
}

// Team Guinness, as in js/race.js: both reach TEAM.goal program sessions in the same Monday–Sunday week.
function mondayOf(iso: string) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}
function teamWeek(entries: Workout[], date: string) {
  const counts: Record<string, number> = Object.fromEntries(PEOPLE.map((p) => [p, 0]));
  const byWeek = new Map<string, Record<string, number>>();
  for (const e of entries) {
    if (!(e.day_key in DAYS) || !PEOPLE.includes(e.person) || e.date < RACE.start) continue;
    const m = mondayOf(e.date);
    if (!byWeek.has(m)) byWeek.set(m, Object.fromEntries(PEOPLE.map((p) => [p, 0])));
    byWeek.get(m)![e.person]++;
  }
  const done = (m: string) => PEOPLE.every((p) => (byWeek.get(m)?.[p] ?? 0) >= TEAM.goal);
  const week = mondayOf(date);
  Object.assign(counts, byWeek.get(week) ?? {});
  // Team weeks in a row up to and including this one.
  let streak = 0;
  const d = new Date(`${week}T00:00:00Z`);
  while (done(d.toISOString().slice(0, 10))) {
    streak++;
    d.setUTCDate(d.getUTCDate() - 7);
  }
  return { week, counts, done: done(week), streak };
}

function standing(race: Race, you: string) {
  const a = race.counts[you];
  const b = race.counts[other(you)];
  if (a + b === 0) return `Race ${race.no} has just started: nobody has scored yet.`;
  if (a === b) return `All square at ${a}–${b}.`;
  return a > b ? `You lead ${a}–${b}.` : `${other(you)} leads ${b}–${a}.`;
}

async function send(person: string, msg: Record<string, string>, only = (_s: any) => true) {
  const { data: subs } = await sb.from('push_subscriptions').select('*').eq('person', person);
  const sent: string[] = [];
  for (const s of (subs ?? []).filter(only)) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(msg), { TTL: 6 * 3600 });
      sent.push(s.endpoint);
    } catch (err: any) {
      // The phone dropped the subscription (app removed, permission withdrawn): forget it.
      if (err?.statusCode === 404 || err?.statusCode === 410) await sb.from('push_subscriptions').delete().eq('endpoint', s.endpoint);
      else console.error(err);
    }
  }
  return sent;
}

// "Audrius scored: Upper One, with a new PR" to the other one, for each workout not yet announced, with
// the records, the race score and the team week. When a workout completes the team week, both are told.
async function announce(all: Workout[]) {
  const fresh = all.filter((w) => !w.notified_at).sort((a, b) => t(a.created_at) - t(b.created_at));
  for (const w of fresh) {
    // Claim it first, so two calls at once never announce the same workout twice.
    const { data: claimed } = await sb.from('workouts').update({ notified_at: new Date().toISOString() }).eq('id', w.id).is('notified_at', null).select('id');
    if (!claimed?.length || !(w.day_key in DAYS) || w.date < RACE.start || !PEOPLE.includes(w.person)) continue;
    const upTo = all.filter((x) => t(x.created_at) <= t(w.created_at));
    const races = runRaces(upTo);
    const won = races.find((r) => r.wonAt === w.created_at && r.winner === w.person);
    const them = other(w.person);
    const prs = recordsIn(w, all);
    // The note written with the workout ("First of two today") leads the message, in its own words.
    const noteLine = w.note?.trim() ? `“${w.note.trim()}”` : '';
    const prLine = prs.length ? `${prs.length === 1 ? 'New PR' : `${prs.length} new PRs`}: ${prs.join(', ')}.` : '';
    const team = teamWeek(upTo, w.date);
    const before = teamWeek(upTo.filter((x) => x.id !== w.id), w.date);
    const teamDone = team.done && !before.done;
    // Who is still short of the team week, said to the other one.
    const teamLine = teamDone
      ? ''
      : team.counts[them] < TEAM.goal
        ? `Team week: you need ${TEAM.goal - team.counts[them]} more by Sunday.`
        : team.counts[w.person] < TEAM.goal
          ? `Team week: ${w.person} needs ${TEAM.goal - team.counts[w.person]} more.`
          : '';
    const msg = won
      ? {
          title: `${w.person} won race ${won.no}, ${won.counts[w.person]}–${won.counts[them]}`,
          body: [noteLine, `You owe ${w.person} a Guinness, at a bar ${w.person} picks.`, prLine].filter(Boolean).join(' '),
        }
      : {
          title: `${w.person} scored: ${DAYS[w.day_key]}${prs.length ? (prs.length === 1 ? ', with a new PR' : `, with ${prs.length} new PRs`) : ''}`,
          body: [noteLine, prLine, standing(races.at(-1)!, them), teamLine].filter(Boolean).join(' '),
        };
    await send(them, { ...msg, tag: `race-${w.id}`, url: './#race' });
    if (teamDone) {
      const pint = team.streak % TEAM.pintEvery === 0;
      const body = `You both trained ${TEAM.goal} times this week. ${team.streak} team ${team.streak === 1 ? 'week' : 'weeks'} in a row.${
        pint ? ' That earns a Guinness together.' : ` ${TEAM.pintEvery - (team.streak % TEAM.pintEvery)} more for a Guinness together.`
      }`;
      for (const p of PEOPLE) await send(p, { title: 'Team week done', body, tag: `team-${team.week}`, url: './#race' });
    }
  }
}

// Once a day: whoever has gone NUDGE_AFTER_DAYS without a session gets a nudge (at most one a day).
async function nudge(all: Workout[]) {
  const now = Date.now();
  const cur = runRaces(all).at(-1)!;
  for (const p of PEOPLE) {
    const last = Math.max(t(RACE.start), ...all.filter((w) => w.person === p && w.day_key in DAYS).map((w) => t(w.created_at)));
    const days = Math.floor((now - last) / 86400000);
    if (days < NUDGE_AFTER_DAYS) continue;
    const sent = await send(
      p,
      { title: `${days} days since your last session`, body: standing(cur, p), tag: 'nudge', url: './#race' },
      (s) => !s.last_nudged_at || now - t(s.last_nudged_at) > 20 * 3600 * 1000
    );
    if (sent.length) await sb.from('push_subscriptions').update({ last_nudged_at: new Date().toISOString() }).in('endpoint', sent);
  }
}

async function test(person: string) {
  const recent = (s: any) => Date.now() - t(s.created_at) < 30 * 60 * 1000;
  return send(person, { title: 'Notifications work', body: `This phone gets the race news for ${person}.`, tag: 'test', url: './#race' }, recent);
}

Deno.serve(async (req) => {
  try {
    setUp();
    const { kind, person } = await req.json().catch(() => ({}));
    if (kind === 'test') {
      if (!PEOPLE.includes(person)) return Response.json({ error: 'person must be one of ' + PEOPLE.join(', ') }, { status: 400 });
      return Response.json({ ok: true, sent: (await test(person)).length });
    }
    const COLS = 'id, person, date, day_key, created_at, notified_at, sets(exercise, weight_kg, reps)';
    const read = async () => {
      let { data, error } = await sb.from('workouts').select(`note, ${COLS}`);
      // Before supabase/workout-note.sql has run there is no note column: read without it.
      if (error?.message.includes('note')) ({ data, error } = await sb.from('workouts').select(COLS));
      if (error) throw new Error(`Reading workouts: ${error.message}`);
      return data as Workout[];
    };
    let data = await read();
    // The app saves a workout's sets just after the workout itself, so give them a moment to arrive.
    if (kind !== 'nudge' && data.some((w) => !w.notified_at)) {
      await new Promise((r) => setTimeout(r, 6000));
      data = await read();
    }
    if (kind === 'nudge') await nudge(data);
    else await announce(data);
    return Response.json({ ok: true });
  } catch (err: any) {
    console.error(err);
    return Response.json({ error: String(err?.message ?? err) }, { status: 500 });
  }
});
