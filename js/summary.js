// Everything another app wants to know, worked out from the workouts by the app's own rules.
// Used by supabase/functions/summary (see scripts/build-summary.mjs), not by the page itself.
import { PROGRAM, WEIGH_IN, ALTERNATIVES } from './program.js';
import { PEOPLE } from './config.js';
import { RACE, runRaces, TEAM, teamWeeks, mondayOf } from './race.js';
import { topSet, weekRun, weightTrend, weeklyRate } from './calc.js';

const KEYS = PROGRAM.days.map((d) => d.key);
const DAY_NAMES = Object.fromEntries([...PROGRAM.days, WEIGH_IN].map((d) => [d.key, d.headline.join(' ')]));
const EXERCISES = new Map([...Object.values(ALTERNATIVES).flat(), ...PROGRAM.days.flatMap((d) => d.exercises)].map((e) => [e.name, e]));
const typeOf = (name) => EXERCISES.get(name)?.type ?? 'weight';
const round = (n, d = 2) => (n == null ? null : Math.round(n * 10 ** d) / 10 ** d);
const other = (p) => PEOPLE.find((x) => x !== p);
const each = (fn) => Object.fromEntries(PEOPLE.map((p) => [p, fn(p)]));

// workouts: rows with their sets, pints: rows, today: ISO date where you live.
export function summarize({ workouts, pints, today }) {
  const all = [...workouts].sort((a, b) => b.date.localeCompare(a.date) || String(b.created_at).localeCompare(String(a.created_at)));
  const races = runRaces(all, PEOPLE, KEYS);
  const race = races.at(-1);
  const won = races.slice(0, -1);
  const paid = (r) => pints.some((x) => x.race_no === r.no && x.winner === r.winner);
  const [a, b] = PEOPLE;
  const team = teamWeeks(all, PEOPLE, KEYS, today);
  return {
    today,
    race: {
      no: race.no,
      since: race.start,
      goal: RACE.goal,
      score: race.counts,
      leader: race.counts[a] === race.counts[b] ? null : race.counts[a] > race.counts[b] ? a : b,
    },
    races_won: each((p) => won.filter((r) => r.winner === p).length),
    // Guinness not paid yet, oldest first.
    debts: won
      .filter((r) => !paid(r))
      .map((r) => ({ from: other(r.winner), to: r.winner, race_no: r.no, score: r.counts, won_on: r.wonAt.slice(0, 10) })),
    team_week: { goal: TEAM.goal, sessions: team.current.counts, done: team.current.done, streak: team.streak, best: team.best },
    people: each((p) => person(all.filter((w) => w.person === p), today)),
  };
}

// One person's numbers. ws: their workouts, newest first.
function person(ws, today) {
  const sessions = ws.filter((w) => KEYS.includes(w.day_key) && w.date <= today); // a weigh-in is not a session
  const weeks = new Map();
  for (const w of sessions) {
    const k = mondayOf(w.date);
    weeks.set(k, (weeks.get(k) ?? new Set()).add(w.day_key));
  }
  const monday = mondayOf(today);
  const done = KEYS.filter((k) => weeks.get(monday)?.has(k));
  const left = KEYS.filter((k) => !done.includes(k));
  const trained = weekRun(weeks, (s) => Boolean(s?.size), monday);
  const full = weekRun(weeks, (s) => Boolean(s) && KEYS.every((k) => s.has(k)), monday);
  const last = sessions[0];
  return {
    last_workout: last ? workout(last) : null,
    days_since_last: last ? Math.round((Date.parse(today) - Date.parse(last.date)) / 864e5) : null,
    week: { start: monday, sessions: sessions.filter((w) => mondayOf(w.date) === monday).length, done, left, next: left[0] ?? null },
    streak: { weeks: trained.streak, best: trained.best, full_weeks: full.streak, best_full_weeks: full.best },
    sessions: {
      month: sessions.filter((w) => w.date.startsWith(today.slice(0, 7))).length,
      year: sessions.filter((w) => w.date.startsWith(today.slice(0, 4))).length,
      total: sessions.length,
    },
    body_weight: bodyWeight(ws),
    records: records(ws),
  };
}

function workout(w) {
  const names = [...new Set(w.sets.map((s) => s.exercise))];
  return {
    date: w.date,
    start_time: w.start_time?.slice(0, 5) ?? null,
    day_key: w.day_key,
    name: DAY_NAMES[w.day_key] ?? w.day_key,
    note: w.note ?? null,
    exercises: names.map((name) => ({
      name,
      sets: w.sets
        .filter((s) => s.exercise === name)
        .sort((x, y) => x.set_no - y.set_no)
        .map((s) => (typeOf(name) === 'cardio' ? { minutes: s.reps } : typeOf(name) === 'reps' ? { reps: s.reps } : { weight_kg: s.weight_kg, reps: s.reps })),
    })),
  };
}

// The latest weigh-in, the smoothed trend (from 3 weigh-ins) and its kg per week (from about 10 days).
function bodyWeight(ws) {
  const byDate = new Map();
  for (const w of [...ws].reverse()) if (w.body_weight_kg != null) byDate.set(w.date, w.body_weight_kg);
  const points = [...byDate].map(([x, y]) => ({ x, y }));
  if (!points.length) return null;
  const trend = points.length >= 3 ? weightTrend(points) : null;
  return { kg: points.at(-1).y, date: points.at(-1).x, trend_kg: trend?.at(-1).y ?? null, kg_per_week: trend ? round(weeklyRate(trend)) : null };
}

// The best set of every exercise except cardio.
function records(ws) {
  const names = [...new Set(ws.flatMap((w) => w.sets.map((s) => s.exercise)))].filter((n) => typeOf(n) !== 'cardio').sort();
  return names.flatMap((name) => {
    const sets = ws.flatMap((w) => w.sets.filter((s) => s.exercise === name).map((s) => ({ ...s, date: w.date })));
    const top = topSet(typeOf(name), sets);
    return top ? [{ exercise: name, weight_kg: typeOf(name) === 'reps' ? null : top.weight_kg, reps: top.reps, date: top.date }] : [];
  });
}
