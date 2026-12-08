// The race between the two of you: the first to GOAL program sessions wins a
// Guinness, paid by the other, at a bar the winner chooses. When a race is won,
// the next one starts right away; past races stay in the results.
//
// Sessions count in the order they are saved. A session dated before the
// current race started does not count, so logging old workouts can't win it.

export const RACE = {
  start: '2026-12-07', // the first race counts sessions from this date
  goal: 10,
  prize: "a Guinness from the other, at a bar of the winner's choosing",
};

// entries: [{ person, date, day_key, created_at }] for everyone.
// Returns every race, the last one still running: { no, start, counts, log, winner, wonAt }.
export function runRaces(entries, people, programKeys, { start, goal } = RACE) {
  const sessions = entries
    .filter((e) => programKeys.includes(e.day_key) && people.includes(e.person) && e.date >= start)
    .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
  const fresh = (no, from) => ({ no, start: from, counts: Object.fromEntries(people.map((p) => [p, 0])), log: [], winner: null, wonAt: null });
  const races = [];
  let cur = fresh(1, start);
  for (const e of sessions) {
    if (e.date < cur.start) continue;
    cur.counts[e.person]++;
    cur.log.push(e);
    if (cur.counts[e.person] >= goal) {
      cur.winner = e.person;
      cur.wonAt = e.created_at;
      races.push(cur);
      cur = fresh(cur.no + 1, e.date);
    }
  }
  races.push(cur);
  return races;
}

// Team Guinness: alongside the race, a week (Monday to Sunday) is a team week when both of you log
// at least TEAM.goal program sessions in it. Every TEAM.pintEvery team weeks in a row, you have earned
// a Guinness together. Weeks count from the week the first race started.
export const TEAM = { goal: 4, pintEvery: 4 };

// The Monday of an ISO date's week, as an ISO date. Works on the date alone, so time zones don't matter.
export function mondayOf(iso) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

// entries: [{ person, date, day_key }]. today: ISO date.
// Returns { weeks: [{ start, counts, done }] oldest first (the current week last), current, streak, best }.
// The streak runs up to last week, plus this week once it is done, so an unfinished week never breaks it.
export function teamWeeks(entries, people, programKeys, today, { start, goal } = { start: RACE.start, goal: TEAM.goal }) {
  const first = mondayOf(start);
  const now = mondayOf(today);
  const weeks = [];
  for (let d = new Date(`${first}T00:00:00Z`); d.toISOString().slice(0, 10) <= now; d.setUTCDate(d.getUTCDate() + 7)) {
    weeks.push({ start: d.toISOString().slice(0, 10), counts: Object.fromEntries(people.map((p) => [p, 0])), done: false });
  }
  const at = new Map(weeks.map((w) => [w.start, w]));
  for (const e of entries) {
    if (!programKeys.includes(e.day_key) || !people.includes(e.person) || e.date < start) continue;
    const w = at.get(mondayOf(e.date));
    if (w) w.counts[e.person]++;
  }
  let run = 0;
  let best = 0;
  for (const w of weeks) {
    w.done = people.every((p) => w.counts[p] >= goal);
    run = w.done ? run + 1 : 0;
    best = Math.max(best, run);
  }
  const current = weeks.at(-1);
  let streak = 0;
  for (let i = weeks.length - (current.done ? 1 : 2); i >= 0 && weeks[i].done; i--) streak++;
  return { weeks, current, streak, best };
}
