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
