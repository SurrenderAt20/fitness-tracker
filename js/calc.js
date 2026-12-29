// The sums behind the Stats and Race tabs that need nothing from the page, so the summary for other
// apps (js/summary.js) gives the same numbers as the app.

const dateOf = (iso) => new Date(`${iso}T12:00:00Z`);
const shiftDays = (iso, n) => new Date(+dateOf(iso) + n * 864e5).toISOString().slice(0, 10);

// Records (PRs). A set beats another when it is heavier, or as heavy with more reps; for reps
// exercises, when it has more reps. Cardio has no records. Sets are in the database shape.
export function beats(type, a, b) {
  if (!b) return true;
  return type === 'weight' ? a.weight_kg > b.weight_kg || (a.weight_kg === b.weight_kg && a.reps > b.reps) : a.reps > b.reps;
}
export function topSet(type, sets) {
  let best = null;
  for (const s of sets) {
    if (s.reps == null || (type === 'weight' && s.weight_kg == null)) continue;
    if (beats(type, s, best)) best = s;
  }
  return best;
}

// Counts weeks in a row that pass `test`. The current week adds once it passes,
// but an unfinished current week never breaks the run. m: Map of Monday → what was done; thisWeek: its Monday.
export function weekRun(m, test, thisWeek) {
  let streak = test(m.get(thisWeek)) ? 1 : 0;
  for (let wk = shiftDays(thisWeek, -7); test(m.get(wk)); wk = shiftDays(wk, -7)) streak++;
  let best = 0;
  let run = 0;
  const first = [...m.keys()].sort()[0];
  if (first) {
    for (let wk = first; wk <= thisWeek; wk = shiftDays(wk, 7)) {
      run = test(m.get(wk)) ? run + 1 : 0;
      best = Math.max(best, run);
    }
  }
  return { streak, best };
}

// Body weight swings 1–2 kg with water and food. The trend smooths that out:
// each weigh-in moves it part of the way, more the longer since the last one (about a week's memory).
export function weightTrend(points) {
  let t = points[0].y;
  let prev = dateOf(points[0].x);
  return points.map((p, i) => {
    if (i) {
      const days = (dateOf(p.x) - prev) / 864e5;
      t += (1 - Math.exp(-days / 7)) * (p.y - t);
      prev = dateOf(p.x);
    }
    return { x: p.x, y: Math.round(t * 100) / 100 };
  });
}
// kg per week: a straight line fitted through the trend over the last 4 weeks.
export function weeklyRate(trend) {
  const end = dateOf(trend.at(-1).x);
  const pts = trend
    .map((p) => ({ d: (dateOf(p.x) - end) / 864e5, y: p.y }))
    .filter((p) => p.d >= -28);
  if (pts.length < 3 || -pts[0].d < 10) return null;
  const mx = pts.reduce((a, p) => a + p.d, 0) / pts.length;
  const my = pts.reduce((a, p) => a + p.y, 0) / pts.length;
  const cov = pts.reduce((a, p) => a + (p.d - mx) * (p.y - my), 0);
  const vx = pts.reduce((a, p) => a + (p.d - mx) ** 2, 0);
  return vx ? (cov / vx) * 7 : null;
}
