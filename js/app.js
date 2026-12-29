// Load sibling files with the same version stamp as this one (see index.html),
// so an update is never mixed with old cached files.
const V = new URL(import.meta.url).search;
const { PROGRAM, WEIGH_IN, MUSCLES, ALTERNATIVES } = await import(`./program.js${V}`);
const { openChoice } = await import(`./choice.js${V}`);
const config = await import(`./config.js${V}`);
const { createStore, newId } = await import(`./store.js${V}`);
const { openPicker } = await import(`./picker.js${V}`);
const { takePhoto } = await import(`./camera.js${V}`);
const { PUREGYM_DK } = await import(`./puregym.js${V}`);
const { RACE, runRaces, TEAM, teamWeeks } = await import(`./race.js${V}`);
const { PEOPLE } = config;

const DAYS = [...PROGRAM.days, WEIGH_IN];
const PROGRAM_KEYS = PROGRAM.days.map((d) => d.key);
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmt = (v) => (v == null ? '' : String(Math.round(v * 100) / 100));
const isoOf = (d) => {
  const x = new Date(d);
  x.setMinutes(x.getMinutes() - x.getTimezoneOffset());
  return x.toISOString().slice(0, 10);
};
const todayISO = () => isoOf(new Date());
const dateOf = (iso) => new Date(`${iso}T12:00:00`);
const shiftDays = (iso, n) => {
  const d = dateOf(iso);
  d.setDate(d.getDate() + n);
  return isoOf(d);
};
const hhmm = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
// When a workout started: the time logged with it, or for older ones the time it was saved that day.
function timeOf(w) {
  if (w.start_time) return w.start_time.slice(0, 5);
  const c = w.created_at ? new Date(w.created_at) : null;
  return c && !Number.isNaN(+c) && isoOf(c) === w.date ? hhmm(c) : null;
}
const niceDate = (iso) => dateOf(iso).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const shortDate = (iso) => dateOf(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const dayByKey = (k) => DAYS.find((d) => d.key === k);
const dayName = (k) => dayByKey(k)?.name ?? k;

const ICON_CAMERA =
  '<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 8h3.2l1.8-2.6h7l1.8 2.6h3.2v11h-17z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><circle cx="12" cy="13.2" r="3.6" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>';
const ICON_PLUS =
  '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2v12M2 8h12" fill="none" stroke="currentColor" stroke-width="2.5"/></svg>';
const ICON_UP = '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M6 1.5l4.5 5H7.5v4h-3v-4H1.5z" fill="currentColor"/></svg>';
const ICON_STAR =
  '<svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l3 7 7.5.7-5.6 5 1.7 7.3L12 18.2 5.4 22l1.7-7.3-5.6-5L9 9z" fill="currentColor"/></svg>';
const ICON_CHECK =
  '<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M4 9.5l3.2 3L14 5.5" pathLength="1" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/* ---------- motion: answers to taps, never on its own ---------- */

const EASE = 'cubic-bezier(0.23, 1, 0.32, 1)';
// The current team colour (blue for Lasse, red for Audrius), for animations and the photo stamp.
const accent = (v = '--blue') => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// Web Animations with the app's ease-out. With reduced motion, movement is
// dropped and only opacity and colour changes are kept.
function play(el, frames, opts = {}) {
  if (!el?.animate) return null;
  if (reduceMotion()) {
    frames = frames
      .map(({ transform, ...rest }) => rest)
      .filter((f) => Object.keys(f).some((k) => k !== 'offset'));
    if (frames.length < 2) return null;
  }
  return el.animate(frames, { duration: 240, easing: EASE, fill: 'backwards', ...opts });
}

// Content arriving: fades in from a short distance, optionally one item after another.
function enter(els, { dx = 0, dy = 0, stagger = 0, duration = 260, max = 8 } = {}) {
  [...els].forEach((el, k) =>
    play(el, [{ opacity: 0, transform: `translate(${dx}px, ${dy}px)` }, { opacity: 1, transform: 'none' }], {
      duration,
      delay: Math.min(k, max) * stagger,
    })
  );
}

// A row opening: grows from 0 to its height. Height animates here because it
// happens once per tap and the content below has to move with it.
function expandIn(el) {
  if (!el) return;
  if (reduceMotion()) return play(el, [{ opacity: 0 }, { opacity: 1 }], { duration: 180 });
  el.style.overflow = 'hidden';
  const a = el.animate([{ height: '0px', opacity: 0 }, { height: `${el.scrollHeight}px`, opacity: 1 }], {
    duration: 280,
    easing: EASE,
  });
  a.onfinish = a.oncancel = () => (el.style.overflow = '');
  return a;
}
async function collapseOut(el) {
  if (!el || reduceMotion()) return;
  el.style.overflow = 'hidden';
  const a = el.animate([{ height: `${el.offsetHeight}px`, opacity: 1 }, { height: '0px', opacity: 0 }], {
    duration: 200,
    easing: EASE,
    fill: 'forwards',
  });
  await a.finished.catch(() => {});
}

/* ---------- exercise types: weight (kg × reps), reps (reps only), cardio (minutes) ---------- */

// Alternatives from the Swap list, each knowing its muscle group.
const ALT_LIST = Object.entries(ALTERNATIVES).flatMap(([muscle, list]) => list.map((e) => ({ ...e, muscle })));

function exDef(name) {
  for (const d of DAYS) {
    const e = d.exercises.find((x) => x.name === name);
    if (e) return e;
  }
  return ALT_LIST.find((e) => e.name === name) ?? null;
}
const muscleOf = (name) => exDef(name)?.muscle ?? null;
// Every exercise for a muscle group: the program's own first, then the alternatives.
const PROGRAM_EXERCISES = [...new Map(PROGRAM.days.flatMap((d) => d.exercises).map((e) => [e.name, e])).values()];
const ALL_EXERCISES = [...PROGRAM_EXERCISES, ...ALT_LIST];
const exercisesFor = (muscle) => ALL_EXERCISES.filter((e) => e.muscle === muscle);

// A form exercise for `name`, with sets from last time (cardio starts from its target).
function formExercise(name, date, excludeId, orig = name, dayKey = null) {
  // The day's own entry first: the same bike is 30 or 60 min depending on the day.
  const def = dayByKey(dayKey)?.exercises.find((e) => e.name === name) ?? exDef(name);
  const type = def?.type ?? 'weight';
  const last = lastSets(name, date, excludeId);
  const sets = last && type !== 'cardio' ? fromDb(last) : defaultSets(def);
  return { name, orig, type, note: def?.note, target: targetOf(def), sets, skipped: false };
}

// If this day was last logged with an alternative instead of the program's exercise, start with that again.
function lastSwap(dayKey, ex, date) {
  const w = state.workouts.find((x) => x.day_key === dayKey && x.date <= date && x.sets.length);
  const slot = w && slotsOf(w).find((x) => x.orig === ex.name);
  return slot && slot.name !== ex.name ? slot.name : null;
}
const typeOf = (name) => exDef(name)?.type ?? 'weight';
const unitOf = (type) => (type === 'weight' ? 'kg' : type === 'reps' ? 'reps' : 'min');
const targetOf = (def) => {
  if (!def) return '';
  if (def.type === 'cardio') return `${def.minutes} min`;
  return def.reps ? `${def.sets} × ${def.reps}` : `${def.sets} sets`;
};
// Cardio keeps its minutes in `reps`, so the database needs no extra column.
const defaultSets = (def) =>
  def?.type === 'cardio'
    ? [{ weight: null, reps: def.minutes ?? null }]
    : Array.from({ length: def?.sets ?? 3 }, () => ({ weight: null, reps: def?.reps ?? null }));
const setText = (type, weight, reps) => {
  if (type === 'cardio') return `${reps ?? '–'} min`;
  if (type === 'reps') return `${reps ?? '–'} reps`;
  return `${weight == null ? '–' : fmt(weight)} × ${reps ?? '–'}`;
};
const isComplete = (type, s) => (type === 'weight' ? s.weight != null && s.reps != null : s.reps != null);
const fromDb = (sets) => sets.map((s) => ({ weight: s.weight_kg, reps: s.reps }));

// One number per session: top weight for weight exercises, total reps or minutes otherwise.
function metric(type, sets) {
  const ok = sets.filter((s) => isComplete(type, s));
  if (!ok.length) return null;
  if (type === 'weight') return Math.max(...ok.map((s) => s.weight));
  return ok.reduce((a, s) => a + s.reps, 0);
}
const repsAt = (sets, w) => Math.max(0, ...sets.filter((s) => s.weight === w && s.reps != null).map((s) => s.reps));

/* ---------- state ---------- */

const savedPerson = localStorage.getItem('ft.person');
const state = {
  person: PEOPLE.includes(savedPerson) ? savedPerson : PEOPLE[0],
  tab: 'log',
  workouts: [], // newest first
  form: null,
  openId: null,
  statOpen: undefined, // undefined: open the first exercise; null: all closed
};
let store;

const viewLog = $('#view-log');
const viewHistory = $('#view-history');
const viewStats = $('#view-stats');
const viewRace = $('#view-race');

/* ---------- reading the logged data ---------- */

function exerciseOrder(dayKey, sets) {
  return slotsOf({ day_key: dayKey, sets }).map((x) => x.name);
}

// Which program exercise each swapped-in alternative replaced, saved on the phone where it was logged.
// An exercise added to the day points to itself, so it is never taken for a swap and stays on that day only.
const SWAPS = 'ft.swaps.v1';
const words = (n) => new Set(n.toLowerCase().match(/[a-z]+/g));
const overlap = (a, b) => [...words(a)].filter((x) => words(b).has(x)).length;

// The exercises of a saved workout in program order. A swapped-in alternative takes the place of the
// program exercise it replaced: as saved on this phone, or else the unlogged one of the same muscle
// group with the most similar name.
function slotsOf(w) {
  const logged = [...new Set(w.sets.map((s) => s.exercise))];
  const program = dayByKey(w.day_key)?.exercises ?? [];
  const extras = logged.filter((n) => !program.some((e) => e.name === n));
  const saved = (w.id && readJson(SWAPS, {})[w.id]) || {};
  const placed = new Map(); // program name → alternative
  const open = program.filter((e) => !logged.includes(e.name));
  for (const n of [...extras]) {
    const target = open.find((e) => e.name === saved[n]);
    if (target && !placed.has(target.name)) {
      placed.set(target.name, n);
      extras.splice(extras.indexOf(n), 1);
    }
  }
  for (const n of [...extras]) {
    if (saved[n]) continue; // added on top of the program, not a swap
    const fits = open.filter((e) => !placed.has(e.name) && muscleOf(n) && e.muscle === muscleOf(n));
    if (!fits.length) continue;
    const best = fits.reduce((a, b) => (overlap(n, b.name) > overlap(n, a.name) ? b : a));
    placed.set(best.name, n);
    extras.splice(extras.indexOf(n), 1);
  }
  const slots = program.map((e) => (placed.has(e.name) ? { name: placed.get(e.name), orig: e.name } : { name: e.name, orig: e.name }));
  return [...slots, ...extras.map((n) => ({ name: n, orig: n }))];
}

// Most recent sets for an exercise, before (or on) a date, ignoring one workout.
// Pass a day key to only look at that day (cardio is 30 or 60 min depending on the day).
function lastSets(exercise, date, excludeId, dayKey = null) {
  for (const w of state.workouts) {
    if (w.id === excludeId || w.date > date || (dayKey && w.day_key !== dayKey)) continue;
    const s = w.sets.filter((x) => x.exercise === exercise).sort((a, b) => a.set_no - b.set_no);
    if (s.length) return s;
  }
  return null;
}

// The last n logged sessions of an exercise before `date`, newest first.
function recentSessions(name, date, excludeId, n) {
  const out = [];
  for (const w of state.workouts) {
    if (out.length >= n) break;
    if (w.id === excludeId || w.date > date) continue;
    const s = w.sets.filter((x) => x.exercise === name).sort((a, b) => a.set_no - b.set_no);
    if (s.length) out.push(s);
  }
  return out;
}

// Double progression: once every set reaches the target reps at the same weight
// in two sessions in a row, go up one step. Otherwise stay and build reps.
function progression(name, date, excludeId) {
  const def = exDef(name);
  if (!def || typeOf(name) !== 'weight' || !def.reps || !def.sets) return null;
  const [last, prev] = recentSessions(name, date, excludeId, 2);
  if (!last) return null;
  const top = (sets) => Math.max(...sets.map((s) => s.weight_kg ?? 0));
  const hit = (sets, w) => sets.length >= def.sets && sets.every((s) => s.weight_kg === w && (s.reps ?? 0) >= def.reps);
  const w = top(last);
  if (!w) return null;
  const goal = `${def.sets} × ${def.reps}`;
  if (!hit(last, w)) return { kind: 'stay', weight: w, text: `Stay at ${fmt(w)} kg until you hit ${goal}` };
  if (!prev || !hit(prev, w)) return { kind: 'once', weight: w, text: `Hit ${goal} at ${fmt(w)} kg once more, then go up` };
  const step = def.step ?? (w < 12 ? 1 : 2.5);
  // Next step on the weight grid (26 kg → 27.5 kg), as dumbbells and plates come in steps.
  const next = Math.round((Math.floor(w / step + 1e-9) + 1) * step * 100) / 100;
  return { kind: 'up', weight: next, reps: def.reps, text: `Try ${fmt(next)} kg today` };
}

function bestBefore(name, type, date, excludeId) {
  let best = null;
  for (const w of state.workouts) {
    if (w.id === excludeId || w.date > date) continue;
    const s = w.sets.filter((x) => x.exercise === name);
    if (!s.length) continue;
    const m = metric(type, fromDb(s));
    if (m != null && (best == null || m > best)) best = m;
  }
  return best;
}

// Records (PRs). A set beats another when it is heavier, or as heavy with more reps; for reps
// exercises, when it has more reps. Cardio has no records. Sets are in the database shape.
function beats(type, a, b) {
  if (!b) return true;
  return type === 'weight' ? a.weight_kg > b.weight_kg || (a.weight_kg === b.weight_kg && a.reps > b.reps) : a.reps > b.reps;
}
function topSet(type, sets) {
  let best = null;
  for (const s of sets) {
    if (s.reps == null || (type === 'weight' && s.weight_kg == null)) continue;
    if (beats(type, s, best)) best = s;
  }
  return best;
}
// The records a workout set: each exercise whose best set beats every earlier session of that person.
// The first time an exercise is logged is not a record.
function recordsIn(w, history) {
  const earlier = history.filter(
    (x) => x.id !== w.id && (x.date < w.date || (x.date === w.date && String(x.created_at) < String(w.created_at)))
  );
  const out = [];
  for (const name of new Set(w.sets.map((s) => s.exercise))) {
    const type = typeOf(name);
    if (type === 'cardio') continue;
    const top = topSet(type, w.sets.filter((s) => s.exercise === name));
    const prev = topSet(type, earlier.flatMap((x) => x.sets.filter((s) => s.exercise === name)));
    if (top && prev && beats(type, top, prev)) out.push({ name, type, top, prev });
  }
  return out;
}
const recordText = (type, s) => (type === 'weight' ? `${fmt(s.weight_kg)} kg × ${s.reps}` : `${s.reps} reps`);

function lastBodyWeight() {
  return state.workouts.find((w) => w.body_weight_kg != null)?.body_weight_kg ?? null;
}

/* ---------- weeks and streaks: a week counts when all program days are logged Mon–Sun ---------- */

function weekStart(iso) {
  const d = dateOf(iso);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return isoOf(d);
}

function weekMap() {
  const m = new Map();
  for (const w of state.workouts) {
    if (!PROGRAM_KEYS.includes(w.day_key)) continue;
    const k = weekStart(w.date);
    if (!m.has(k)) m.set(k, new Set());
    m.get(k).add(w.day_key);
  }
  return m;
}
const isFullWeek = (set) => Boolean(set) && PROGRAM_KEYS.every((k) => set.has(k));
const doneInWeek = (iso) => weekMap().get(weekStart(iso)) ?? new Set();

// Counts weeks in a row that pass `test`. The current week adds once it passes,
// but an unfinished current week never breaks the run.
function weekRun(m, test) {
  const thisWeek = weekStart(todayISO());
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
const hasSession = (set) => Boolean(set?.size);

function streakInfo() {
  const m = weekMap();
  return {
    trained: weekRun(m, hasSession), // weeks with at least one session
    full: weekRun(m, isFullWeek), // weeks with every program session
    thisWeek: m.get(weekStart(todayISO())) ?? new Set(),
  };
}

// Today's session if there is one, otherwise the first one not done this week.
function suggestedDay(date) {
  const same = state.workouts.find((w) => w.date === date && PROGRAM_KEYS.includes(w.day_key));
  if (same) return same.day_key;
  const done = doneInWeek(date);
  return PROGRAM_KEYS.find((k) => !done.has(k)) ?? PROGRAM_KEYS[0];
}

/* ---------- drafts: an unsaved workout survives a reload or a locked phone ---------- */

const DRAFT = 'ft.draft.';
const draftKey = (date, dayKey) => `${DRAFT}${state.person}|${date}|${dayKey}`;
function saveDraft() {
  const f = state.form;
  if (!f?.dirty) return;
  localStorage.setItem(draftKey(f.date, f.dayKey), JSON.stringify({ ...f, savedAt: Date.now() }));
}
function loadDraft(date, dayKey) {
  try {
    return JSON.parse(localStorage.getItem(draftKey(date, dayKey)));
  } catch {
    return null;
  }
}
const clearDraft = (f) => localStorage.removeItem(draftKey(f.date, f.dayKey));
function pruneDrafts() {
  for (let i = localStorage.length - 1; i >= 0; i--) {
    const k = localStorage.key(i);
    if (!k?.startsWith(DRAFT)) continue;
    try {
      if (Date.now() - JSON.parse(localStorage.getItem(k)).savedAt > 3 * 864e5) localStorage.removeItem(k);
    } catch {
      localStorage.removeItem(k);
    }
  }
}

/* ---------- the log form ---------- */

function buildForm(date, dayKey) {
  const draft = loadDraft(date, dayKey);
  if (draft) return draft;
  const existing = state.workouts.find((w) => w.date === date && w.day_key === dayKey);
  if (existing) return formFromWorkout(existing);
  const day = dayByKey(dayKey);
  return {
    id: null,
    date,
    dayKey,
    time: null, // set when you start logging, or when saved
    note: '',
    bodyWeight: null,
    photoPath: null,
    checkinDist: null,
    checkinGym: null,
    exercises: day.exercises.map((ex) => {
      const swap = lastSwap(dayKey, ex, date);
      if (swap) return formExercise(swap, date, null, ex.name, dayKey);
      const last = lastSets(ex.name, date, null);
      // Cardio always starts from the day's target; the same bike is 30 or 60 min depending on the day.
      const sets = last && ex.type !== 'cardio' ? fromDb(last) : defaultSets(ex);
      return { name: ex.name, orig: ex.name, type: ex.type ?? 'weight', note: ex.note, target: targetOf(ex), sets, skipped: false };
    }),
  };
}

function formFromWorkout(w) {
  const day = dayByKey(w.day_key) ?? { exercises: [] };
  return {
    id: w.id,
    date: w.date,
    dayKey: w.day_key,
    time: timeOf(w),
    note: w.note ?? '',
    bodyWeight: w.body_weight_kg,
    photoPath: w.photo_path ?? null,
    // A workout still waiting in the outbox keeps its photo on the phone.
    photoData: w.pendingPhoto ?? undefined,
    checkinDist: w.checkin_distance_m ?? null,
    checkinGym: w.checkin_gym ?? null,
    exercises: slotsOf(w).map(({ name, orig }) => {
      const def = exDef(name);
      const logged = w.sets.filter((s) => s.exercise === name).sort((a, b) => a.set_no - b.set_no);
      // One that wasn't logged starts from last time's numbers if you add it back.
      const sets = logged.length ? fromDb(logged).map((s) => ({ ...s, done: true })) : formExercise(name, w.date, w.id, orig, w.day_key).sets;
      return { name, orig, type: typeOf(name), note: def?.note, target: targetOf(def), sets, skipped: !logged.length, added: !day.exercises.some((e) => e.name === orig) };
    }),
  };
}

function suggestHtml(ex, f, i) {
  if (f.id || ex.skipped) return '';
  const p = progression(ex.name, f.date, f.id);
  if (!p) return '';
  if (p.kind !== 'up') return `<p class="suggest">${esc(p.text)}</p>`;
  const applied = ex.sets.every((s) => s.weight === p.weight);
  return `<p class="suggest up">${ICON_UP}<span>${esc(p.text)}</span>${
    applied ? '<em>Set</em>' : `<button type="button" class="suggest-use" data-act="suggest" data-i="${i}">Use</button>`
  }</p>`;
}

function gainChip(ex, f) {
  if (ex.skipped) return '';
  const cur = metric(ex.type, ex.sets);
  const lastRaw = lastSets(ex.name, f.date, f.id, ex.type === 'cardio' ? f.dayKey : null);
  if (cur == null || !lastRaw) return '';
  const last = fromDb(lastRaw);
  const lm = metric(ex.type, last);
  const chip = (best, text) => `<p class="gain${best ? ' best' : ''}">${best ? ICON_STAR : ICON_UP}${text}</p>`;
  if (ex.type === 'weight') {
    const best = bestBefore(ex.name, ex.type, f.date, f.id);
    if (best != null && cur > best) return chip(true, `New best: ${fmt(cur)} kg`);
    if (lm != null && cur > lm) return chip(false, `+${fmt(cur - lm)} kg since last time`);
    if (lm != null && cur === lm) {
      const d = repsAt(ex.sets, cur) - repsAt(last, lm);
      if (d > 0) return chip(false, `+${d} ${d === 1 ? 'rep' : 'reps'} at ${fmt(cur)} kg`);
    }
    return '';
  }
  if (lm != null && cur > lm) return chip(false, `+${fmt(cur - lm)} ${unitOf(ex.type)} since last time`);
  return '';
}

function setRow(ex, s, i, j) {
  const check = `<button type="button" class="check" data-act="check" data-i="${i}" data-j="${j}" aria-pressed="${Boolean(s.done)}"
      aria-label="${esc(ex.name)} set ${j + 1} done"><span>${j + 1}</span>${ICON_CHECK}</button>`;
  const repsCell = (unit, label) =>
    `<button type="button" class="cell${s.reps == null ? ' empty' : ''}" data-act="reps" data-i="${i}" data-j="${j}"
      aria-label="${esc(ex.name)} ${label}">${s.reps == null ? unit : `${s.reps}<small>${unit}</small>`}</button>`;
  const cls = s.done ? ' class="is-done"' : '';

  if (ex.type === 'cardio') return `<li class="solo${s.done ? ' is-done' : ''}">${check}${repsCell('min', 'minutes')}</li>`;
  if (ex.type === 'reps')
    return `<li class="single${s.done ? ' is-done' : ''}">${check}${repsCell('reps', `set ${j + 1} reps`)}</li>`;
  return `<li${cls}>
    ${check}
    <button type="button" class="cell${s.weight == null ? ' empty' : ''}" data-act="weight" data-i="${i}" data-j="${j}"
      aria-label="${esc(ex.name)} set ${j + 1} weight">${s.weight == null ? 'kg' : `${fmt(s.weight)}<small>kg</small>`}</button>
    <span class="x" aria-hidden="true">×</span>
    ${repsCell('reps', `set ${j + 1} reps`)}
  </li>`;
}

// Sets checked off in one exercise, as a ring next to its name.
const RING_C = 2 * Math.PI * 12;
function ringHtml(ex) {
  const total = ex.sets.length;
  const done = ex.sets.filter((s) => s.done).length;
  const full = total > 0 && done === total;
  return `<span class="ring${full ? ' full' : ''}" role="img" aria-label="${done} of ${total} sets done">
    <svg class="ring-svg" viewBox="0 0 32 32" aria-hidden="true">
      <circle class="ring-track" cx="16" cy="16" r="12"/>
      <circle class="ring-fill" cx="16" cy="16" r="12" stroke-dasharray="${RING_C.toFixed(2)}" style="stroke-dashoffset:${(RING_C * (1 - (total ? done / total : 0))).toFixed(2)}"/>
    </svg>
    <b>${full ? ICON_CHECK : done}</b></span>`;
}

function progressCounts() {
  let total = 0;
  let checked = 0;
  for (const ex of state.form.exercises) {
    if (ex.skipped) continue;
    total += ex.sets.length;
    checked += ex.sets.filter((s) => s.done).length;
  }
  return { total, checked };
}

// Checking a set changes only what it affects, so each change can be seen moving.
function updateCheck(btn, ex, j) {
  const s = ex.sets[j];
  btn.setAttribute('aria-pressed', String(Boolean(s.done)));
  btn.closest('li').classList.toggle('is-done', Boolean(s.done));
  if (s.done) play(btn, [{ transform: 'scale(0.84)' }, { transform: 'scale(1.08)', offset: 0.55 }, { transform: 'scale(1)' }], { duration: 340 });

  const section = btn.closest('.ex');
  const ring = section.querySelector('.ring');
  const total = ex.sets.length;
  const done = ex.sets.filter((x) => x.done).length;
  const full = done === total;
  const wasFull = ring.classList.contains('full');
  ring.setAttribute('aria-label', `${done} of ${total} sets done`);
  ring.querySelector('.ring-fill').style.strokeDashoffset = (RING_C * (1 - done / total)).toFixed(2);
  ring.classList.toggle('full', full);
  ring.querySelector('b').innerHTML = full ? ICON_CHECK : String(done);
  if (full && !wasFull) {
    // The exercise is done: the ring closes, then pops, and the name lights up briefly.
    play(ring, [{ transform: 'scale(1)' }, { transform: 'scale(1.22)', offset: 0.4 }, { transform: 'scale(1)' }], { duration: 420, delay: 180 });
    play(section.querySelector('h2'), [{ color: accent('--blue-text') }, { color: '#f4f4f2' }], { duration: 900, delay: 180 });
  }

  const { total: all, checked } = progressCounts();
  const bar = viewLog.querySelector('.progress-bar i');
  if (bar) {
    bar.dataset.ratio = String(all ? checked / all : 0);
    bar.style.transform = `scaleX(${all ? checked / all : 0})`;
  }
  const label = viewLog.querySelector('.progress span');
  if (label) label.textContent = `${checked} of ${all} sets done`;
}

// "New best" and other gain chips pop in the first time they appear for a form,
// not when the form is opened with them already earned.
let chipMemo = { form: null, keys: new Set() };
function popNewChips() {
  const chips = [...viewLog.querySelectorAll('.gain')];
  const keyOf = (c) => `${c.closest('.ex')?.dataset.i}|${c.textContent}`;
  if (chipMemo.form !== state.form) {
    chipMemo = { form: state.form, keys: new Set(chips.map(keyOf)) };
    return;
  }
  for (const c of chips) {
    const k = keyOf(c);
    if (chipMemo.keys.has(k)) continue;
    chipMemo.keys.add(k);
    const best = c.classList.contains('best');
    play(
      c,
      best
        ? [{ opacity: 0, transform: 'scale(0.9)' }, { opacity: 1, transform: 'scale(1.06)', offset: 0.6 }, { opacity: 1, transform: 'scale(1)' }]
        : [{ opacity: 0, transform: 'scale(0.94)' }, { opacity: 1, transform: 'scale(1)' }],
      { duration: best ? 380 : 220 }
    );
  }
}

// Switching day or date: the headline comes in from the side of the new day,
// the exercises follow from below.
function dayEnter(dir) {
  enter(viewLog.querySelectorAll('.headline span'), { dx: dir * 28, stagger: 50, duration: 300 });
  enter(viewLog.querySelectorAll('.editing, .bw-row, .ex'), { dy: 12, stagger: 35, max: 5 });
  play(viewLog.querySelector('.seg[aria-pressed="true"]'), [{ transform: 'scale(0.9)' }, { transform: 'scale(1)' }], { duration: 260 });
}

/* ---------- PureGym check: distance to the nearest PureGym; only that is stored ---------- */

const GYM_RADIUS = 150; // metres
const ICON_PIN =
  '<svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 22s7-7.1 7-12.5A7 7 0 0 0 5 9.5C5 14.9 12 22 12 22z" fill="currentColor"/><circle cx="12" cy="9.5" r="2.6" fill="var(--bg)"/></svg>';
function metresBetween(a, b) {
  const R = 6371000;
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
// The nearest PureGym, with the distance minus the phone's own uncertainty
// (up to 100 m, as GPS is rough indoors and in shopping centres).
function nearestPureGym(pos) {
  let best = null;
  for (const [name, lat, lng] of PUREGYM_DK) {
    const d = metresBetween(pos, { lat, lng });
    if (!best || d < best.d) best = { name, d };
  }
  return { name: best.name, dist: Math.max(0, Math.round(best.d - Math.min(pos.acc ?? 0, 100))) };
}
const atGym = (d) => d != null && d <= GYM_RADIUS;
const distText = (d) => (d >= 1000 ? `${fmt(Math.round(d / 100) / 10)} km` : `${d} m`);

// Follows the phone's position while the camera is open. Never blocks the photo.
function watchLocation() {
  const out = { pos: null, error: null, stop() {} };
  if (!navigator.geolocation) {
    out.error = 'unavailable';
    return out;
  }
  const id = navigator.geolocation.watchPosition(
    (p) => (out.pos = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy }),
    (e) => (out.error = e.code === 1 ? 'denied' : 'unavailable'),
    { enableHighAccuracy: true, maximumAge: 30000, timeout: 20000 }
  );
  out.stop = () => navigator.geolocation.clearWatch(id);
  return out;
}

function placeLine(dist, gym) {
  if (dist == null) return '';
  return atGym(dist)
    ? `<p class="checkin-loc ok">${ICON_PIN}<span>At PureGym ${esc(gym ?? '')}</span></p>`
    : `<p class="checkin-loc">${ICON_PIN}<span>${distText(dist)} from the nearest PureGym${gym ? ` (${esc(gym)})` : ''}</span></p>`;
}
function locationLine(f) {
  if (f.photoData) {
    if (f.checkinDist != null) return placeLine(f.checkinDist, f.checkinGym);
    if (f.checkinLoc === 'denied') return `<p class="checkin-loc">${ICON_PIN}<span>Location is off, so PureGym can't be confirmed</span></p>`;
    if (f.checkinLoc === 'unavailable') return `<p class="checkin-loc">${ICON_PIN}<span>No location found for this photo</span></p>`;
    return '';
  }
  return f.photoPath ? placeLine(f.checkinDist, f.checkinGym) : '';
}

// Gym check-in: a photo taken in the app's own camera, never picked from the library.
function checkinRow(f) {
  return `<div class="checkin-wrap">${checkinButton(f)}${locationLine(f)}</div>`;
}
function checkinButton(f) {
  const src = f.photoData ?? (f.photoPath ? store.photoUrl(f.photoPath) : '');
  if (!src) {
    return `<button type="button" class="checkin" data-act="photo">
      <span class="checkin-icon">${ICON_CAMERA}</span>
      <span class="checkin-text">Gym check-in<small>Take a photo to show you were there</small></span>
      <span class="checkin-go">Take photo</span>
    </button>`;
  }
  return `<button type="button" class="checkin has" data-act="photo" aria-label="Gym check-in photo. Tap to retake">
    <img src="${esc(src)}" alt="" class="checkin-thumb">
    <span class="checkin-text">Checked in<small>${f.photoData ? 'Saved when you save the workout' : 'Saved with this workout'}</small></span>
    <span class="checkin-go">Retake</span>
  </button>`;
}

function renderLog() {
  const f = state.form;
  const day = dayByKey(f.dayKey);
  const isWeighIn = f.dayKey === WEIGH_IN.key;
  const saveLabel = isWeighIn ? (f.id ? 'Update weigh-in' : 'Save weigh-in') : f.id ? 'Update workout' : 'Save workout';
  const done = doneInWeek(f.date);
  const [line1, line2] = day?.headline ?? [day?.name ?? f.dayKey, ''];

  let html = `
    <div class="today-top">
      <label class="today-date">
        <span>${f.date === todayISO() ? 'Today, ' : ''}${niceDate(f.date)}</span>
        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M3 5l4 4 4-4" fill="none" stroke="currentColor" stroke-width="2"/></svg>
        <input type="date" id="date" value="${f.date}" max="${todayISO()}" aria-label="Workout date">
      </label>
      <label class="today-date today-time${f.time ? '' : ' unset'}">
        <span>${f.time ? `at ${f.time}` : f.date === todayISO() ? 'Time: now' : 'Add time'}</span>
        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M3 5l4 4 4-4" fill="none" stroke="currentColor" stroke-width="2"/></svg>
        <input type="time" id="time" value="${f.time ?? ''}" aria-label="Start time">
      </label>
      <button type="button" class="weighin" data-act="day" data-key="${WEIGH_IN.key}" aria-pressed="${isWeighIn}">Weigh-in only</button>
    </div>
    <h1 class="headline"><span class="outline">${esc(line1)}</span><span class="fill">${esc(line2)}</span></h1>
    <ol class="week" aria-label="This week's sessions">
      ${PROGRAM.days
        .map((d) => {
          const isDone = done.has(d.key);
          return `<li><button type="button" class="seg${isDone ? ' done' : ''}" data-act="day" data-key="${esc(d.key)}"
            aria-pressed="${d.key === f.dayKey}" aria-label="${esc(d.name)} (${esc(d.key)})${isDone ? ', done this week' : ''}">${esc(d.key)}</button></li>`;
        })
        .join('')}
    </ol>
    <p class="week-note">${done.size} of ${PROGRAM_KEYS.length} sessions done this week</p>
    ${f.id ? `<p class="editing">Already logged for ${niceDate(f.date)}. Changes update that entry.</p>` : ''}
    <button type="button" class="bw-row" data-act="bw">
      <span class="bw-label">Body weight</span>
      ${f.bodyWeight != null ? `<span class="bw-val">${fmt(f.bodyWeight)}<small>kg</small></span>` : '<span class="bw-val empty">Add</span>'}
    </button>
    ${isWeighIn ? '' : checkinRow(f)}`;

  let total = 0;
  let checked = 0;
  f.exercises.forEach((ex, i) => {
    if (ex.skipped) return; // listed below, with a button to add it back
    total += ex.sets.length;
    checked += ex.sets.filter((s) => s.done).length;
    const last = lastSets(ex.name, f.date, f.id, ex.type === 'cardio' ? f.dayKey : null);
    html += `
      <section class="ex" data-i="${i}">
        <header><h2>${esc(ex.name)}</h2><span class="ex-meta"><span class="target">${esc(ex.target)}</span>${ringHtml(ex)}</span></header>
        ${ex.orig && ex.orig !== ex.name ? `<p class="note swapped">Instead of ${esc(ex.orig)}</p>` : ex.note ? `<p class="note">${esc(ex.note)}</p>` : ''}
        <p class="last">${
          last ? `Last time: ${last.map((s) => setText(ex.type, s.weight_kg, s.reps)).join(', ')}` : 'First time logging this'
        }</p>
        ${suggestHtml(ex, f, i)}
        ${gainChip(ex, f)}
        <ol class="sets">
          ${ex.sets.map((s, j) => setRow(ex, s, i, j)).join('')}
        </ol>
        <div class="ex-foot">
          ${
            ex.type === 'cardio'
              ? '<span></span>'
              : `<button type="button" class="pill" data-act="sets" data-i="${i}">${ex.sets.length} ${ex.sets.length === 1 ? 'set' : 'sets'}</button>`
          }
          <span class="ex-acts">${
            muscleOf(ex.orig ?? ex.name) ? `<button type="button" class="link" data-act="swap" data-i="${i}">Swap</button>` : ''
          }<button type="button" class="link" data-act="remove" data-i="${i}" aria-label="Remove ${esc(ex.name)}">Remove</button></span>
        </div>
      </section>`;
  });

  if (!isWeighIn) {
    html += `<button type="button" class="add-ex" data-act="add">${ICON_PLUS}Add exercise</button>`;
    const out = f.exercises.map((ex, i) => ({ ex, i })).filter(({ ex }) => ex.skipped);
    if (out.length) {
      html += `<section class="left-out"><h2>Not in this workout</h2><ul>${out
        .map(
          ({ ex, i }) => `<li><span>${esc(ex.name)}</span><button type="button" class="link" data-act="restore" data-i="${i}" aria-label="Add back ${esc(ex.name)}">Add back</button></li>`
        )
        .join('')}</ul></section>`;
    }
  }

  const ratio = total ? checked / total : 0;
  const prevBar = viewLog.querySelector('.progress-bar i');
  const prevRatio = prevBar ? Number(prevBar.dataset.ratio) : ratio;
  const progress = total
    ? `<div class="progress"><div class="progress-bar"><i data-ratio="${ratio}" style="transform:scaleX(${prevRatio})"></i></div>
        <span>${checked} of ${total} sets done</span></div>`
    : '';
  if (!isWeighIn) html += noteRow(f);
  html += `<div class="save-bar">${progress}<button type="button" class="save" data-act="save">${saveLabel}</button></div>`;
  viewLog.innerHTML = html;
  const bar = viewLog.querySelector('.progress-bar i');
  if (bar && prevRatio !== ratio) {
    bar.getBoundingClientRect(); // commit the old scale so the change transitions
    bar.style.transform = `scaleX(${ratio})`;
  }
  popNewChips();
}

// Bring an exercise that was just added into view.
function showExercise(i) {
  const sec = viewLog.querySelector(`.ex[data-i="${i}"]`);
  sec?.scrollIntoView({ block: 'center', behavior: reduceMotion() ? 'auto' : 'smooth' });
  play(sec, [{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 1, transform: 'none' }], { duration: 240 });
}

// Mark the form as changed by hand so it is kept as a draft until saved.
function touch() {
  const f = state.form;
  f.dirty = true;
  // The session starts when you start logging it.
  if (!f.time && f.date === todayISO()) {
    f.time = hhmm(new Date());
    const label = viewLog.querySelector('.today-time');
    if (label) {
      label.classList.remove('unset');
      label.querySelector('span').textContent = `at ${f.time}`;
      label.querySelector('input').value = f.time;
    }
  }
  saveDraft();
}

// A short note with the session. A new one goes into the other one's notification.
const NOTE_MAX = 120;
function noteRow(f) {
  const them = other(state.person);
  return `<label class="note-row">
      <span class="note-label">${f.id ? 'Note' : `Note for ${esc(them)}`}</span>
      <input id="wnote" type="text" maxlength="${NOTE_MAX}" enterkeyhint="done" autocomplete="off" autocapitalize="sentences"
        placeholder="First of two sessions today" value="${esc(f.note ?? '')}">
    </label>`;
}

viewLog.addEventListener('input', (e) => {
  if (e.target.id !== 'wnote') return;
  state.form.note = e.target.value;
  touch();
});
viewLog.addEventListener('keydown', (e) => {
  if (e.target.id === 'wnote' && e.key === 'Enter') {
    e.preventDefault();
    e.target.blur();
  }
});

viewLog.addEventListener('change', (e) => {
  if (e.target.id === 'time') {
    state.form.time = e.target.value || null;
    touch();
    renderLog();
    return;
  }
  if (e.target.id !== 'date' || !e.target.value) return;
  const dir = Math.sign(dateOf(e.target.value) - dateOf(state.form.date));
  state.form = buildForm(e.target.value, state.form.dayKey);
  renderLog();
  dayEnter(dir);
});

viewLog.addEventListener('click', async (e) => {
  if (e.target.id === 'date' || e.target.id === 'time') {
    try {
      e.target.showPicker?.();
    } catch {
      /* the browser opens its own picker */
    }
    return;
  }
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const f = state.form;
  const i = Number(b.dataset.i);
  const j = Number(b.dataset.j);
  const ex = f.exercises[i];

  switch (b.dataset.act) {
    case 'day': {
      if (b.dataset.key === f.dayKey) break;
      const order = DAYS.map((d) => d.key);
      const dir = Math.sign(order.indexOf(b.dataset.key) - order.indexOf(f.dayKey));
      state.form = buildForm(f.date, b.dataset.key);
      renderLog();
      dayEnter(dir);
      break;
    }

    case 'bw': {
      const r = await openPicker({
        title: 'Body weight',
        unit: 'kg',
        min: 30,
        max: 200,
        step: 0.1,
        decimals: 1,
        value: f.bodyWeight,
        start: lastBodyWeight() ?? 80,
        allowClear: true,
      });
      if (r) {
        f.bodyWeight = r.value;
        touch();
        renderLog();
      }
      break;
    }

    case 'weight': {
      const prev = ex.sets.slice(0, j).reverse().find((s) => s.weight != null)?.weight;
      const r = await openPicker({
        title: `${ex.name}, set ${j + 1}`,
        unit: 'kg',
        min: 0,
        max: 400,
        step: 0.5,
        decimals: 1,
        value: ex.sets[j].weight,
        start: prev ?? 20,
      });
      if (r) {
        ex.sets[j].weight = r.value;
        // Fill the following sets that have no weight yet.
        for (let k = j + 1; k < ex.sets.length; k++) if (ex.sets[k].weight == null) ex.sets[k].weight = r.value;
        touch();
        renderLog();
      }
      break;
    }

    case 'reps': {
      const cardio = ex.type === 'cardio';
      const r = await openPicker({
        title: cardio ? ex.name : `${ex.name}, set ${j + 1}`,
        unit: cardio ? 'min' : 'reps',
        min: cardio ? 1 : 0,
        max: cardio ? 300 : 100,
        step: 1,
        value: ex.sets[j].reps,
        start: ex.sets[j - 1]?.reps ?? (cardio ? 30 : 10),
      });
      if (r) {
        ex.sets[j].reps = r.value;
        touch();
        renderLog();
      }
      break;
    }

    case 'photo': {
      const loc = watchLocation();
      const session = (dayByKey(f.dayKey)?.headline ?? [dayName(f.dayKey)]).join(' ');
      const shot = await takePhoto({
        title: 'Gym check-in',
        accent: accent('--blue-text'),
        // Read at the moment of the shot, so the PureGym is burned in when it is known.
        caption: () => {
          const g = loc.pos && nearestPureGym(loc.pos);
          return `${state.person}, ${session}${g && atGym(g.dist) ? `, PureGym ${g.name}` : ''}`;
        },
      });
      // Give the position a few more seconds if it hasn't arrived yet.
      for (let t = 0; shot && !loc.pos && !loc.error && t < 8; t++) await new Promise((r) => setTimeout(r, 500));
      loc.stop();
      if (shot) {
        f.photoData = shot;
        f.photoUploaded = null;
        f.checkinPos = loc.pos;
        f.checkinLoc = loc.pos ? 'ok' : loc.error ?? 'unavailable';
        const g = loc.pos ? nearestPureGym(loc.pos) : null;
        f.checkinDist = g?.dist ?? null;
        f.checkinGym = g?.name ?? null;
        touch();
        renderLog();
        play(viewLog.querySelector('.checkin-thumb'), [{ opacity: 0, transform: 'scale(0.6)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 320 });
      }
      break;
    }

    case 'suggest': {
      const p = progression(ex.name, f.date, f.id);
      if (p?.kind !== 'up') break;
      for (const s of ex.sets) if (!s.done) {
        s.weight = p.weight;
        s.reps = p.reps;
      }
      touch();
      renderLog();
      const sec = viewLog.querySelector(`.ex[data-i="${i}"]`);
      enter(sec?.querySelectorAll('.sets .cell') ?? [], { dy: -6, stagger: 25, duration: 220 });
      break;
    }

    case 'check':
      ex.sets[j].done = !ex.sets[j].done;
      touch();
      updateCheck(b, ex, j);
      break;

    case 'sets': {
      const r = await openPicker({ title: `${ex.name}, number of sets`, unit: 'sets', min: 1, max: 12, step: 1, value: ex.sets.length });
      if (r) {
        const n = r.value;
        while (ex.sets.length < n) ex.sets.push({ ...(ex.sets.at(-1) ?? { weight: null, reps: null }), done: false });
        ex.sets.length = n;
        touch();
        renderLog();
      }
      break;
    }

    // Removing only leaves the exercise out of this workout; what was filled in stays until it is saved.
    case 'remove':
      ex.skipped = true;
      touch();
      renderLog();
      toast(`${ex.name} removed`);
      break;

    case 'restore':
      ex.skipped = false;
      touch();
      renderLog();
      showExercise(i);
      break;

    case 'add': {
      const inUse = new Set(f.exercises.filter((x) => !x.skipped).map((x) => x.name));
      const name = await openChoice({
        title: 'Add exercise to this workout',
        filter: true,
        groups: Object.entries(MUSCLES).map(([muscle, label]) => ({
          label,
          options: exercisesFor(muscle)
            .filter((e) => !inUse.has(e.name))
            .map((e) => {
              const last = lastSets(e.name, f.date, f.id);
              return {
                value: e.name,
                label: e.name,
                sub: last ? `Last time: ${last.map((s) => setText(typeOf(e.name), s.weight_kg, s.reps)).join(', ')}` : '',
              };
            }),
        })),
      });
      if (!name) break;
      let at = f.exercises.findIndex((x) => x.name === name);
      if (at >= 0) f.exercises[at].skipped = false;
      else at = f.exercises.push({ ...formExercise(name, f.date, f.id), added: true }) - 1;
      touch();
      renderLog();
      showExercise(at);
      toast(`${name} added`);
      break;
    }

    case 'swap': {
      const orig = ex.orig ?? ex.name;
      const muscle = muscleOf(orig);
      const taken = new Set(f.exercises.filter((x) => x !== ex).map((x) => x.name));
      const option = (e) => {
        const last = lastSets(e.name, f.date, f.id);
        return {
          value: e.name,
          label: e.name,
          sub: e.name === orig ? 'In the program' : last ? `Last time: ${last.map((s) => setText(typeOf(e.name), s.weight_kg, s.reps)).join(', ')}` : '',
          current: e.name === ex.name,
        };
      };
      const list = exercisesFor(muscle).filter((e) => !taken.has(e.name));
      const name = await openChoice({
        title: `${MUSCLES[muscle] ?? 'Swap'}: swap ${orig}`,
        groups: [
          { label: 'Program', options: list.filter((e) => PROGRAM_EXERCISES.includes(e)).map(option) },
          { label: 'Alternatives', options: list.filter((e) => !PROGRAM_EXERCISES.includes(e)).map(option) },
        ],
      });
      if (!name || name === ex.name) break;
      f.exercises[i] = { ...formExercise(name, f.date, f.id, orig, f.dayKey), added: ex.added };
      touch();
      renderLog();
      const sec = viewLog.querySelector(`.ex[data-i="${i}"]`);
      play(sec?.querySelector('h2'), [{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 1, transform: 'none' }], { duration: 240 });
      enter(sec?.querySelectorAll('.sets .cell') ?? [], { dy: -6, stagger: 25, duration: 220 });
      toast(name === orig ? `Back to ${name}` : `Swapped to ${name}`);
      break;
    }

    case 'save':
      await save(b);
      break;
  }
});

// A session saved: its segment fills in. A full week: all five fill in order.
function celebrateWeek(keys) {
  keys.forEach((key, k) => {
    const seg = viewLog.querySelector(`.week .seg[data-key="${key}"]`);
    play(
      seg,
      [
        { backgroundColor: '#22272e', color: '#8a929c', transform: 'scale(0.9)' },
        { backgroundColor: accent(), color: '#ffffff', transform: 'scale(1.1)', offset: 0.5 },
        { backgroundColor: accent(), color: '#ffffff', transform: 'scale(1)' },
      ],
      { duration: 460, delay: 120 + k * 60 }
    );
  });
}

// New records after a save: a card with each record and the one it beat. Tap or wait to close it.
function celebrateRecords(records) {
  document.querySelector('.pr-pop')?.remove();
  const el = document.createElement('div');
  el.className = 'pr-pop';
  el.setAttribute('role', 'status');
  el.innerHTML = `<div class="pr-card">
    <span class="pr-star">${ICON_STAR}</span>
    <p class="pr-title">${records.length === 1 ? 'New PR' : `${records.length} new PRs`}</p>
    <ul>${records
      .map((r) => `<li><span>${esc(r.name)}</span><b>${recordText(r.type, r.top)}</b><small>Was ${recordText(r.type, r.prev)}</small></li>`)
      .join('')}</ul>
  </div>`;
  document.body.append(el);
  const card = el.firstElementChild;
  play(el, [{ opacity: 0 }, { opacity: 1 }], { duration: 200 });
  play(card, [{ opacity: 0, transform: 'scale(0.9)' }, { opacity: 1, transform: 'scale(1.04)', offset: 0.6 }, { opacity: 1, transform: 'scale(1)' }], {
    duration: 420,
  });
  play(card.querySelector('.pr-star'), [{ transform: 'scale(0.4) rotate(-40deg)' }, { transform: 'scale(1.25) rotate(8deg)', offset: 0.6 }, { transform: 'scale(1) rotate(0)' }], {
    duration: 520,
    delay: 120,
  });
  let gone = false;
  const close = () => {
    if (gone) return;
    gone = true;
    const a = play(el, [{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: 'forwards', easing: 'ease-in' });
    if (a) a.finished.then(() => el.remove(), () => el.remove());
    else el.remove();
  };
  el.addEventListener('click', close);
  setTimeout(close, 4500);
}

async function save(btn) {
  const f = state.form;
  const sets = [];
  for (const ex of f.exercises) {
    if (ex.skipped) continue;
    ex.sets.forEach((s, j) => {
      if (!isComplete(ex.type, s)) return;
      sets.push({ exercise: ex.name, set_no: j + 1, weight_kg: ex.type === 'weight' ? s.weight : null, reps: s.reps });
    });
  }
  if (!sets.length && f.bodyWeight == null && !f.photoData) {
    toast(f.dayKey === WEIGH_IN.key ? 'Add your body weight first.' : 'Fill in at least one set first.');
    return;
  }
  btn.disabled = true;
  const wasUpdate = Boolean(f.id) && !state.workouts.find((w) => w.id === f.id)?.pending;
  const weekBefore = new Set(doneInWeek(f.date));
  // A new workout gets its id here, so a save that is retried later never adds a second copy.
  f.newId ||= newId();
  // Today's session without a time gets the time it is saved.
  if (!f.time && f.date === todayISO()) f.time = hhmm(new Date());
  const row = { id: f.id || f.newId, person: state.person, date: f.date, day_key: f.dayKey, body_weight_kg: f.bodyWeight };
  row.start_time = f.time;
  // A weigh-in has no note field; an edit of an old workout without the field keeps its note.
  if (f.dayKey !== WEIGH_IN.key && f.note !== undefined) row.note = f.note.trim().replace(/\s+/g, ' ').slice(0, NOTE_MAX) || null;
  if (!f.id) row.created_at = new Date().toISOString();
  if (f.photoData) {
    if (f.photoUploaded) row.photo_path = f.photoUploaded;
    // Sent when known, or to clear an old photo's distance.
    if (f.checkinDist != null || f.photoPath) {
      row.checkin_distance_m = f.checkinDist ?? null;
      row.checkin_gym = f.checkinGym ?? null;
    }
  }
  // Records are celebrated when a workout is first saved, not when an old one is edited.
  const records = wasUpdate ? [] : recordsIn({ ...row, created_at: row.created_at ?? new Date().toISOString(), sets }, state.workouts);
  const swaps = Object.fromEntries(f.exercises.filter((x) => !x.skipped && (x.added || (x.orig && x.orig !== x.name))).map((x) => [x.name, x.added ? x.name : x.orig]));
  try {
    const all = readJson(SWAPS, {});
    if (Object.keys(swaps).length) all[row.id] = swaps;
    else delete all[row.id];
    localStorage.setItem(SWAPS, JSON.stringify(all));
  } catch {
    /* only a hint for the order of exercises */
  }
  const entry = {
    row,
    sets,
    photoData: f.photoData && !f.photoUploaded ? f.photoData : null,
    oldPhoto: f.photoData && f.photoPath ? f.photoPath : null,
    queuedAt: new Date().toISOString(),
  };
  let queued = false;
  try {
    try {
      // On a weak connection, stop waiting after 15 s and keep the save on the phone instead.
      await Promise.race([sendEntry(entry), new Promise((_, no) => setTimeout(() => no(new Error('timed out')), 15000))]);
    } catch (err) {
      // A retry reuses a photo that already went up.
      if (entry.row.photo_path) f.photoUploaded = entry.row.photo_path;
      if (!isOffline(err)) throw err;
      queueEntry(entry);
      queued = true;
    }
    clearDraft(f);
    await loadWorkouts({ offline: queued });
    state.form = buildForm(f.date, f.dayKey);
    renderAll();
    const weekNow = doneInWeek(f.date);
    const fullNow = !isFullWeek(weekBefore) && isFullWeek(weekNow);
    celebrateWeek(fullNow ? PROGRAM_KEYS : [...weekNow].filter((k) => !weekBefore.has(k)));
    if (records.length) celebrateRecords(records);
    if (fullNow) {
      const { streak } = streakInfo().full;
      toast(`Week complete. ${streak} full ${streak === 1 ? 'week' : 'weeks'} in a row`);
    } else if (queued) {
      toast(`No connection. ${f.dayKey === WEIGH_IN.key ? 'Weigh-in' : 'Workout'} saved on this phone; it uploads by itself when you're back online.`);
    } else {
      toast(`${f.dayKey === WEIGH_IN.key ? 'Weigh-in' : 'Workout'} ${wasUpdate ? 'updated' : 'saved'}`);
    }
  } catch (err) {
    console.error(err);
    btn.disabled = false;
    toast(`Couldn't save: ${err.message}. Check your connection and try again.`);
  }
}

/* ---------- history ---------- */

function renderHistory() {
  if (!state.workouts.length) {
    viewHistory.innerHTML = `
      <div class="empty-state">
        <p>No workouts logged for ${esc(state.person)} yet.</p>
        <button type="button" class="pill" data-act="go-log">Log a workout</button>
      </div>${exportBox()}`;
    return;
  }
  // The set that made each record, to mark it with "PR".
  const prSets = new Set(
    state.workouts.flatMap((w) => recordsIn(w, state.workouts).map((r) => r.top))
  );
  viewHistory.innerHTML = `<ul class="hist">${state.workouts
    .map((w) => {
      const open = state.openId === w.id;
      const exercises = exerciseOrder(w.day_key, w.sets).filter((n) => w.sets.some((s) => s.exercise === n));
      return `<li class="h${open ? ' open' : ''}">
        <button type="button" class="h-head" data-act="toggle" data-id="${w.id}" aria-expanded="${open}">
          <span class="h-date">${niceDate(w.date)}${timeOf(w) ? `<small>${timeOf(w)}</small>` : ''}</span>
          <span class="h-day">${esc(dayName(w.day_key))}</span>
          <span class="h-bw">${w.pending ? '<span class="h-wait">Not uploaded</span>' : ''}${w.photo_path || w.pendingPhoto ? `<span class="h-cam" aria-label="Check-in photo">${ICON_CAMERA}</span>` : ''}${w.body_weight_kg != null ? `${fmt(w.body_weight_kg)} kg` : ''}</span>
        </button>
        ${
          open
            ? `<div class="h-body">
              ${w.note ? `<p class="h-note">${esc(w.note)}</p>` : ''}
              ${exercises
                .map(
                  (name) => `<div class="h-ex"><span class="h-name">${esc(name)}</span><span class="h-sets">${w.sets
                    .filter((s) => s.exercise === name)
                    .sort((a, b) => a.set_no - b.set_no)
                    .map((s) => `<span${prSets.has(s) ? ' class="pr"' : ''}>${setText(typeOf(name), s.weight_kg, s.reps)}${prSets.has(s) ? '<em>PR</em>' : ''}</span>`)
                    .join('')}</span></div>`
                )
                .join('')}
              ${w.pending ? `<p class="h-none">Saved on this phone while offline. It uploads by itself when there's a connection.</p>` : ''}
              ${!exercises.length ? `<p class="h-none">${w.photo_path || w.pendingPhoto ? 'Check-in photo, no sets logged' : 'Body weight only'}</p>` : ''}
              ${w.photo_path || w.pendingPhoto ? `<img class="h-photo" src="${esc(w.pendingPhoto ?? store.photoUrl(w.photo_path))}" alt="Gym check-in photo, ${esc(niceDate(w.date))}" loading="lazy">` : ''}
              ${w.photo_path ? placeLine(w.checkin_distance_m ?? null, w.checkin_gym) : ''}
              <div class="h-actions">
                <button type="button" class="pill" data-act="edit" data-id="${w.id}">Edit</button>
                <button type="button" class="link danger" data-act="delete" data-id="${w.id}">Delete</button>
              </div>
            </div>`
            : ''
        }
      </li>`;
    })
    .join('')}</ul>${exportBox()}`;
}

// Everything both people have logged, as a spreadsheet file to save or send.
function exportBox() {
  if (!state.everyone?.length) return '';
  return `<div class="export">
    <button type="button" class="pill" data-act="export">Export all workouts</button>
    <p>A spreadsheet file (CSV) with every set ${esc(PEOPLE.join(' and '))} have logged. Save it in Files or send it somewhere safe.</p>
  </div>`;
}

function workoutsCsv(workouts) {
  const cell = (v) => {
    const s = v == null ? '' : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = [['Date', 'Time', 'Person', 'Session', 'Exercise', 'Set', 'Weight (kg)', 'Reps', 'Minutes', 'Body weight (kg)', 'Note']];
  const list = [...workouts].sort(
    (a, b) => a.date.localeCompare(b.date) || (timeOf(a) ?? '').localeCompare(timeOf(b) ?? '') || a.person.localeCompare(b.person)
  );
  for (const w of list) {
    const head = [w.date, timeOf(w) ?? '', w.person, dayName(w.day_key)];
    const bw = fmt(w.body_weight_kg);
    const note = w.note ?? '';
    const order = exerciseOrder(w.day_key, w.sets);
    const rank = (n) => (order.includes(n) ? order.indexOf(n) : order.length);
    const sets = [...w.sets].sort((a, b) => rank(a.exercise) - rank(b.exercise) || a.exercise.localeCompare(b.exercise) || a.set_no - b.set_no);
    if (!sets.length) rows.push([...head, '', '', '', '', '', bw, note]);
    for (const s of sets) {
      const cardio = typeOf(s.exercise) === 'cardio';
      rows.push([...head, s.exercise, s.set_no, cardio ? '' : fmt(s.weight_kg), cardio ? '' : s.reps, cardio ? s.reps : '', bw, note]);
    }
  }
  return rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

// Opens the share sheet on a phone (an installed iPhone web app can't download files); a download elsewhere.
// Nothing is awaited before share(), so the tap still counts as the user's own action.
async function exportWorkouts() {
  const name = `fitness-tracker-${isoOf(new Date())}.csv`;
  const file = new File(['\ufeff' + workoutsCsv(state.everyone)], name, { type: 'text/csv' });
  try {
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: 'Fitness Tracker workouts' });
      return;
    }
  } catch (err) {
    if (err.name === 'AbortError') return;
    console.error(err);
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

viewHistory.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const w = state.workouts.find((x) => x.id === b.dataset.id);
  switch (b.dataset.act) {
    case 'go-log':
      setTab('log');
      break;
    case 'export':
      exportWorkouts();
      break;
    case 'toggle': {
      const closing = state.openId === w.id;
      if (closing) await collapseOut(b.parentElement.querySelector('.h-body'));
      state.openId = closing ? null : w.id;
      renderHistory();
      if (!closing) expandIn(viewHistory.querySelector('.h.open .h-body'));
      break;
    }
    case 'edit':
      state.form = formFromWorkout(w);
      renderLog();
      setTab('log');
      break;
    case 'delete':
      if (!confirm(`Delete ${dayName(w.day_key)} from ${niceDate(w.date)}? This can't be undone.`)) return;
      try {
        if (w.pending) {
          // Drop it from the outbox; if it was an edit of an uploaded workout, that one goes too.
          writeOutbox(readOutbox().filter((x) => x.row.id !== w.id));
          await store.deleteWorkout(w.id).catch((err) => {
            if (!isOffline(err)) throw err;
          });
        } else {
          await store.deleteWorkout(w.id);
        }
        if (w.photo_path) store.deletePhoto(w.photo_path).catch(() => {});
        await loadWorkouts();
        if (state.form?.id === w.id) state.form = buildForm(state.form.date, state.form.dayKey);
        renderAll();
        toast('Workout deleted');
      } catch (err) {
        console.error(err);
        toast(`Couldn't delete: ${err.message}`);
      }
      break;
  }
});

/* ---------- stats ---------- */

// One point is enough: it shows as a single dot, the line grows from the second session.
// With `trend` (same x values as points), the points are drawn as loose dots
// and the trend as the line.
function lineChart(points, unit, label, { trend = null } = {}) {
  const W = 320;
  const H = 150;
  const [pl, pr, pt, pb] = [36, 10, 12, 24];
  const ys = [...points, ...(trend ?? [])].map((p) => p.y);
  let min = Math.min(...ys);
  let max = Math.max(...ys);
  if (min === max) {
    min -= 1;
    max += 1;
  }
  const single = points.length === 1;
  const t0 = dateOf(points[0].x).getTime();
  const span = dateOf(points.at(-1).x).getTime() - t0;
  const X = (p, i) =>
    single
      ? (pl + W - pr) / 2
      : pl + (span ? (dateOf(p.x).getTime() - t0) / span : i / (points.length - 1)) * (W - pl - pr);
  const Y = (y) => pt + (1 - (y - min) / (max - min)) * (H - pt - pb);
  const raw = points.map((p, i) => [X(p, i), Y(p.y)]);
  const xy = trend && !single ? trend.map((p, i) => [X(p, i), Y(p.y)]) : raw;
  const line = xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('');
  const area = `${line}L${xy.at(-1)[0].toFixed(1)},${H - pb}L${xy[0][0].toFixed(1)},${H - pb}Z`;
  const [lx, ly] = xy.at(-1);
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">
    <line x1="${pl}" x2="${W - pr}" y1="${Y(max)}" y2="${Y(max)}" stroke="var(--line)" stroke-dasharray="3 4"/>
    <line x1="${pl}" x2="${W - pr}" y1="${Y(min)}" y2="${Y(min)}" stroke="var(--line)" stroke-dasharray="3 4"/>
    <text x="0" y="${Y(max) + 4}">${fmt(max)}</text>
    <text x="0" y="${Y(min) + 4}">${fmt(min)}</text>
    ${
      single
        ? `<text class="chart-value" x="${lx.toFixed(1)}" y="${(ly - 14).toFixed(1)}" text-anchor="middle">${fmt(points[0].y)} ${esc(unit)}</text>`
        : `<path class="chart-area" d="${area}" fill="var(--blue)" opacity="0.12"/>
    <path class="chart-line" d="${line}" pathLength="1" stroke-dasharray="1" fill="none" stroke="var(--blue)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>
    ${
      trend
        ? raw.map(([x, y]) => `<circle class="chart-dot raw" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3" fill="var(--muted)" opacity="0.7"/>`).join('')
        : xy.map(([x, y]) => `<circle class="chart-dot" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.5" fill="var(--blue)"/>`).join('')
    }`
    }
    <circle cx="${lx.toFixed(1)}" cy="${ly.toFixed(1)}" r="5" fill="var(--blue)" stroke="var(--text)" stroke-width="2"/>
    ${
      single
        ? `<text x="${lx.toFixed(1)}" y="${H - 6}" text-anchor="middle">${shortDate(points[0].x)}</text>`
        : `<text x="${pl}" y="${H - 6}">${shortDate(points[0].x)}</text>
    <text x="${W - pr}" y="${H - 6}" text-anchor="end">${shortDate(points.at(-1).x)}</text>`
    }
  </svg>`;
}

// Body weight swings 1–2 kg with water and food. The trend smooths that out:
// each weigh-in moves it part of the way, more the longer since the last one (about a week's memory).
function weightTrend(points) {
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
function weeklyRate(trend) {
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

function sparkline(values) {
  const W = 84;
  const H = 30;
  if (!values.length) return '<span></span>';
  if (values.length === 1) {
    return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true">
      <line x1="3" x2="${W - 3}" y1="${H / 2}" y2="${H / 2}" stroke="var(--line)" stroke-dasharray="3 4"/>
      <circle cx="${W - 6}" cy="${H / 2}" r="3" fill="var(--text)"/>
    </svg>`;
  }
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (min === max) {
    min -= 1;
    max += 1;
  }
  const pts = values.map((v, i) => [(i / (values.length - 1)) * (W - 6) + 3, 3 + (1 - (v - min) / (max - min)) * (H - 6)]);
  const [lx, ly] = pts.at(-1);
  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true">
    <polyline class="spark-line" pathLength="1" stroke-dasharray="1" points="${pts.map((p) => p.map((n) => n.toFixed(1)).join(',')).join(' ')}" fill="none" stroke="var(--blue)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
    <circle cx="${lx.toFixed(1)}" cy="${ly.toFixed(1)}" r="3" fill="var(--text)"/>
  </svg>`;
}

// bars: [{ label, value, current }]. The current period is white, the rest blue.
function barChart(bars, label, { target = null, floor = 1 } = {}) {
  const W = 320;
  const H = 136;
  const [pl, pr, pt, pb] = [4, 4, 16, 20];
  const top = Math.max(target ?? 0, floor, ...bars.map((b) => b.value));
  const slot = (W - pl - pr) / bars.length;
  const bw = Math.min(16, slot * 0.62);
  const base = H - pb;
  const Y = (v) => pt + (1 - v / top) * (base - pt);
  const body = bars
    .map((b, i) => {
      const cx = pl + slot * i + slot / 2;
      const x = (cx - bw / 2).toFixed(1);
      const fill = b.current ? 'var(--text)' : 'var(--blue)';
      const bar = b.value
        ? `<rect x="${x}" y="${Y(b.value).toFixed(1)}" width="${bw.toFixed(1)}" height="${(base - Y(b.value)).toFixed(1)}" rx="3" fill="${fill}"/>
           <text class="bar-val" x="${cx.toFixed(1)}" y="${(Y(b.value) - 4).toFixed(1)}" text-anchor="middle">${b.value}</text>`
        : `<rect x="${x}" y="${base - 2}" width="${bw.toFixed(1)}" height="2" rx="1" fill="var(--line)"/>`;
      return `${bar}<text${b.current ? ' class="now"' : ''} x="${cx.toFixed(1)}" y="${H - 5}" text-anchor="middle">${esc(b.label)}</text>`;
    })
    .join('');
  const goal =
    target != null
      ? `<line x1="${pl}" x2="${W - pr}" y1="${Y(target).toFixed(1)}" y2="${Y(target).toFixed(1)}" stroke="var(--muted)" stroke-dasharray="3 4"/>`
      : '';
  return `<svg class="chart bars" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${goal}${body}</svg>`;
}

function isoWeek(iso) {
  const d = dateOf(iso);
  d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7)); // Thursday of this week
  const jan4 = dateOf(`${d.getFullYear()}-01-04`);
  return 1 + Math.round(((d - jan4) / 864e5 - 3 + ((jan4.getDay() + 6) % 7)) / 7);
}

// Program sessions only: a weigh-in on its own is not a workout.
function workoutCounts() {
  const today = todayISO();
  const ws = state.workouts.filter((w) => PROGRAM_KEYS.includes(w.day_key) && w.date <= today);
  const thisWeek = weekStart(today);
  const month = today.slice(0, 7);
  const year = today.slice(0, 4);

  const perWeek = Array.from({ length: 12 }, (_, i) => {
    const wk = shiftDays(thisWeek, (i - 11) * 7);
    return { label: String(isoWeek(wk)), value: 0, current: wk === thisWeek, wk };
  });
  const perMonth = Array.from({ length: 12 }, (_, i) => ({
    label: new Date(Number(year), i, 1).toLocaleDateString('en-GB', { month: 'narrow' }),
    value: 0,
    current: i === Number(today.slice(5, 7)) - 1,
  }));
  const counts = { week: 0, month: 0, year: 0, all: ws.length };
  for (const w of ws) {
    const wk = weekStart(w.date);
    if (wk === thisWeek) counts.week++;
    if (w.date.startsWith(month)) counts.month++;
    if (w.date.startsWith(year)) {
      counts.year++;
      perMonth[Number(w.date.slice(5, 7)) - 1].value++;
    }
    const bar = perWeek.find((b) => b.wk === wk);
    if (bar) bar.value++;
  }
  // Average over the finished weeks shown, from the first one with training.
  const firstIdx = perWeek.findIndex((b) => b.value);
  const done = firstIdx < 0 ? [] : perWeek.slice(firstIdx, -1);
  const avg = done.length ? done.reduce((n, b) => n + b.value, 0) / done.length : null;
  return { counts, perWeek, perMonth, year, avg, weeksAvg: done.length };
}

function exerciseSessions(name) {
  const type = typeOf(name);
  const sessions = state.workouts
    .map((w) => ({ w, sets: w.sets.filter((s) => s.exercise === name).sort((a, b) => a.set_no - b.set_no) }))
    .filter((x) => x.sets.length)
    .map(({ w, sets }) => ({ date: w.date, sets, value: metric(type, fromDb(sets)) }))
    .filter((x) => x.value != null)
    .reverse(); // oldest first
  if (type !== 'cardio') return { sessions, points: sessions.map((s) => ({ x: s.date, y: s.value })) };
  // Cardio sessions differ in length by day, so the curve shows minutes per week.
  const weeks = new Map();
  for (const s of sessions) {
    const k = weekStart(s.date);
    weeks.set(k, (weeks.get(k) ?? 0) + s.value);
  }
  return { sessions, points: [...weeks].map(([x, y]) => ({ x, y })), perWeek: true };
}

// A stall: no new best for 3+ weeks while still training the exercise.
// Weight exercises are scored by estimated one-rep max, so more reps at the
// same weight counts as progress; reps exercises by total reps.
function stallInfo(name, type, sessions) {
  if (type === 'cardio' || sessions.length < 3) return null;
  const score = (s) =>
    type === 'weight'
      ? Math.max(...s.sets.map((x) => (x.weight_kg ?? 0) * (1 + (x.reps ?? 0) / 30)))
      : s.value;
  let best = -Infinity;
  let bestIdx = 0;
  sessions.forEach((s, i) => {
    const v = score(s);
    if (v > best + 1e-9) {
      best = v;
      bestIdx = i;
    }
  });
  const today = dateOf(todayISO());
  const weeks = Math.floor((today - dateOf(sessions[bestIdx].date)) / (7 * 864e5));
  const since = sessions.length - 1 - bestIdx;
  const recent = (today - dateOf(sessions.at(-1).date)) / 864e5 <= 14;
  if (weeks < 3 || since < 2 || !recent) return null;

  const def = exDef(name);
  const alt = def?.note?.match(/^Alternative:\s*(.+)$/i)?.[1];
  const last = sessions.at(-1).sets;
  const tips = [];
  if (type === 'weight') {
    const w = Math.max(...last.map((x) => x.weight_kg ?? 0));
    const reps = def?.reps ?? Math.max(...last.map((x) => x.reps ?? 0));
    tips.push(`Stay at ${fmt(w)} kg and add one rep to each set before adding weight (aim for ${last.length} × ${reps + 1}).`);
    const step = def?.step ?? (w < 12 ? 1 : 2.5);
    tips.push(`Take a lighter week at about ${fmt(Math.round((w * 0.9) / step) * step)} kg, then build back up.`);
  } else {
    tips.push('Add 2 reps to one set each session until every set has moved up.');
    tips.push('Slow the reps down: 2 seconds up, 2 seconds down.');
  }
  tips.push(alt ? `Swap to ${alt.toLowerCase()} for 3 to 4 weeks.` : 'Check your form and sleep: stalls often come from recovery, not effort.');
  return { weeks, tips };
}

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// Hard sets per muscle group in a week (Monday to Sunday) for the person shown. A set counts as one
// for the exercise's muscle and as half for each group in its `also`. Cardio doesn't count.
const MUSCLE_ZONE = [10, 20];
function muscleSets(monday) {
  const end = isoOf(new Date(dateOf(monday).getTime() + 7 * 86400000));
  const out = Object.fromEntries(Object.keys(MUSCLES).filter((m) => m !== 'cardio').map((m) => [m, 0]));
  for (const w of state.workouts) {
    if (w.date < monday || w.date >= end) continue;
    for (const st of w.sets) {
      const def = exDef(st.exercise);
      if (!def?.muscle || !(def.muscle in out) || st.reps == null) continue;
      out[def.muscle] += 1;
      for (const m of def.also ?? []) if (m in out) out[m] += 0.5;
    }
  }
  return out;
}

function muscleSetsHtml() {
  const monday = weekStart(todayISO());
  const now = muscleSets(monday);
  const last = muscleSets(isoOf(new Date(dateOf(monday).getTime() - 7 * 86400000)));
  const [lo, hi] = MUSCLE_ZONE;
  const top = Math.max(hi + 4, ...Object.values(now), ...Object.values(last));
  const pc = (v) => `${(v / top) * 100}%`;
  const rows = Object.keys(now)
    .map((m) => {
      const n = now[m];
      const l = last[m];
      const zone = n >= hi ? 'high' : n >= lo ? 'in' : 'low';
      return `<li class="${zone}">
        <span class="ms-name">${esc(MUSCLES[m])}</span>
        <span class="ms-bar"><i class="ms-zone" style="left:${pc(lo)};width:${pc(hi - lo)}"></i><i class="ms-fill" style="width:${pc(n)}"></i>${
          l ? `<i class="ms-last" style="left:${pc(l)}"></i>` : ''
        }</span>
        <b>${fmt(n)}</b>
        <small>${l ? `${fmt(l)} last wk` : ''}</small>
      </li>`;
    })
    .join('');
  return `<section class="stat-block msets-block">
    <h2>Sets per muscle</h2>
    <p class="chart-note">Hard sets this week, Monday to Sunday. Research points to about ${lo} to ${hi} a week per muscle for growth: that is the shaded band. A press counts half a set for shoulders, a row half for rear delts. The thin line marks last week.</p>
    <ul class="msets">${rows}</ul>
  </section>`;
}

function renderStats() {
  const { trained, full, thisWeek } = streakInfo();
  const N = PROGRAM_KEYS.length;
  const { counts, perWeek, perMonth, year, avg, weeksAvg } = workoutCounts();

  const lastAt = lastWorkoutAt();
  // Always shown; before the first saved session the digits wait as dashes.
  let html = `<section class="since${lastAt ? '' : ' waiting'}"${lastAt ? ` data-since="${lastAt}"` : ''} aria-label="Time since your last workout">
        <p class="since-label">${lastAt ? 'Since your last workout' : 'Since your last workout: the clock starts when you save your first session.'}</p>
        <div class="since-clock">${['days', 'hours', 'min', 'sec']
          .map((u) => `<div><b data-unit="${u}">${lastAt ? '0' : '–'}</b><span>${u}</span></div>`)
          .join('')}</div>
      </section>`;
  html += `
    <section class="streak">
      <div class="streak-num"><b data-count="${trained.streak}">${trained.streak}</b><span>${trained.streak === 1 ? 'week' : 'weeks'}<br>in a row</span></div>
      <p>Weeks without a break: every Monday to Sunday with at least one session.${
        trained.best > trained.streak ? ` Your best is ${plural(trained.best, 'week')}.` : ''
      }</p>
      <div class="streak-full">
        <b data-count="${full.streak}">${full.streak}</b>
        <span>Full program ${full.streak === 1 ? 'week' : 'weeks'} in a row<small>All ${N} sessions in the same week.${
          full.best > full.streak ? ` Best: ${full.best}.` : ''
        }</small></span>
      </div>
      <ol class="week" aria-label="This week's sessions">
        ${PROGRAM.days
          .map((d) => `<li><span class="seg${thisWeek.has(d.key) ? ' done' : ''}">${esc(d.key)}</span></li>`)
          .join('')}
      </ol>
      <p class="week-note">${thisWeek.size} of ${N} sessions done this week</p>
    </section>

    <section class="stat-block">
      <h2>Workouts</h2>
      <dl class="tiles">
        <div><dt>This week</dt><dd><span data-count="${counts.week}">${counts.week}</span><small>of ${N}</small></dd></div>
        <div><dt>This month</dt><dd><span data-count="${counts.month}">${counts.month}</span></dd></div>
        <div><dt>In ${year}</dt><dd><span data-count="${counts.year}">${counts.year}</span></dd></div>
        <div><dt>All time</dt><dd><span data-count="${counts.all}">${counts.all}</span></dd></div>
      </dl>
      <h3>Per week</h3>
      <p class="chart-note">Last 12 weeks by week number. The dashed line is the full program, ${N} sessions.${
        avg != null ? ` Average ${fmt(Math.round(avg * 10) / 10)} a week over ${plural(weeksAvg, 'finished week')}.` : ''
      }</p>
      ${barChart(perWeek, 'Workouts per week, last 12 weeks', { target: N })}
      <h3>Per month in ${year}</h3>
      ${barChart(perMonth, `Workouts per month in ${year}`, { floor: N * 2 })}
    </section>`;

  html += muscleSetsHtml();

  // Body weight: one point per day, the latest entry of that day.
  const byDate = new Map();
  for (const w of [...state.workouts].reverse()) if (w.body_weight_kg != null) byDate.set(w.date, w.body_weight_kg);
  const bw = [...byDate].map(([x, y]) => ({ x, y }));
  html += `<section class="stat-block"><h2>Body weight</h2>`;
  if (!bw.length) {
    html += `<p class="chart-empty">Log your body weight on the Log tab to start the curve.</p>`;
  } else {
    const trend = bw.length >= 3 ? weightTrend(bw) : null;
    const rate = trend ? weeklyRate(trend) : null;
    const head = trend ? trend.at(-1).y : bw.at(-1).y;
    const diff = head - (trend ?? bw)[0].y;
    const r = rate == null ? null : Math.round(rate * 10) / 10;
    html += `<div class="bw-summary"><b data-count="${Math.round(head * 10) / 10}" data-decimals="1" data-suffix=" kg">${fmt(Math.round(head * 10) / 10)} kg</b>
      <span>${
        bw.length < 2
          ? 'Log again on another day to see the trend'
          : `${trend ? 'Trend, ' : ''}${diff === 0 ? 'same as' : `${diff > 0 ? '+' : '−'}${fmt(Math.round(Math.abs(diff) * 10) / 10)} kg since`} ${shortDate(bw[0].x)}`
      }</span></div>
      ${
        r != null
          ? `<p class="bw-rate">${r === 0 ? 'Holding steady over the last 4 weeks' : `About ${r > 0 ? '+' : '−'}${fmt(Math.abs(r))} kg a week over the last 4 weeks`}</p>`
          : ''
      }
      ${lineChart(bw, 'kg', 'Body weight over time', { trend })}
      ${trend ? '<p class="chart-note">Dots are your weigh-ins, the line is the trend. Latest weigh-in: ' + fmt(bw.at(-1).y) + ' kg.</p>' : ''}`;
  }
  html += `</section>`;

  // Exercises in program order. The first one with data opens by itself.
  const names = ALL_EXERCISES.map((e) => e.name);
  const rows = names
    .map((name) => ({ name, type: typeOf(name), ...exerciseSessions(name) }))
    .filter((r) => r.sessions.length);
  const openName = state.statOpen === undefined ? rows[0]?.name : state.statOpen;
  html += `<section class="stat-block"><h2>Exercises</h2>`;
  if (!rows.length) {
    html += `<p class="chart-empty">Save a workout to see how each exercise develops.</p>`;
  } else {
    html += `<p class="chart-note">Tap an exercise to see its curve. Weight exercises show the heaviest set, the others reps or minutes.</p>
      <ul class="ex-stats">${rows
      .map(({ name, type, sessions, points, perWeek: weekly }) => {
        const unit = unitOf(type);
        const first = points[0].y;
        const latest = points.at(-1).y;
        const diff = latest - first;
        const open = openName === name;
        const stall = stallInfo(name, type, sessions);
        const change =
          points.length < 2
            ? `<small class="flat">${weekly ? 'First week' : 'First session'}</small>`
            : diff === 0
              ? '<small class="flat">No change yet</small>'
              : `<small>${diff > 0 ? '+' : '−'}${fmt(Math.abs(diff))} ${unit} since start</small>`;
        return `<li>
          <button type="button" class="xs-head" data-act="stat" data-name="${esc(name)}" aria-expanded="${open}">
            <span class="xs-name">${esc(name)}<small>${plural(sessions.length, 'session')}${weekly ? ', minutes per week' : ''}</small>${
              stall ? `<span class="stall">No new best in ${plural(stall.weeks, 'week')}</span>` : ''
            }</span>
            ${sparkline(points.map((p) => p.y))}
            <span class="xs-val">${fmt(latest)} ${unit}${change}</span>
          </button>
          ${
            open
              ? `<div class="xs-body">
                ${lineChart(points, unit, `${name} over time`)}
                ${points.length < 2 ? `<p class="chart-note">Your next ${weekly ? 'week' : 'session'} draws the line.</p>` : ''}
                ${
                  stall
                    ? `<div class="stall-tip"><h3>Stuck for ${plural(stall.weeks, 'week')}? Try one of these</h3><ul>${stall.tips
                        .map((t) => `<li>${esc(t)}</li>`)
                        .join('')}</ul></div>`
                    : ''
                }
                <ul class="xs-sessions">${[...sessions]
                  .reverse()
                  .slice(0, 8)
                  .map(
                    (s) =>
                      `<li><span>${niceDate(s.date)}</span><span>${s.sets.map((x) => setText(type, x.weight_kg, x.reps)).join(', ')}</span></li>`
                  )
                  .join('')}</ul>
              </div>`
              : ''
          }
        </li>`;
      })
      .join('')}</ul>`;
  }
  html += `</section>`;
  viewStats.innerHTML = html;
  tickSince();
}

// The latest saved program session (not a weigh-in), by when it was saved.
function lastWorkoutAt() {
  let t = null;
  for (const w of state.workouts) {
    if (!PROGRAM_KEYS.includes(w.day_key)) continue;
    const c = Date.parse(w.created_at);
    if (!Number.isNaN(c) && (t == null || c > t)) t = c;
  }
  return t;
}

// Ticks every second while Stats is visible; a unit that changes rolls in from above.
function tickSince() {
  const box = viewStats.querySelector('.since[data-since]');
  if (!box || viewStats.hidden) return;
  let sec = Math.max(0, Math.floor((Date.now() - Number(box.dataset.since)) / 1000));
  const parts = { days: Math.floor(sec / 86400), hours: Math.floor((sec % 86400) / 3600), min: Math.floor((sec % 3600) / 60), sec: sec % 60 };
  for (const [u, v] of Object.entries(parts)) {
    const el = box.querySelector(`[data-unit="${u}"]`);
    const text = u === 'days' ? String(v) : String(v).padStart(2, '0');
    if (el.textContent === text) continue;
    const first = !el.dataset.set;
    el.textContent = text;
    el.dataset.set = '1';
    if (!first) play(el, [{ opacity: 0.2, transform: 'translateY(-35%)' }, { opacity: 1, transform: 'none' }], { duration: 260 });
  }
}
setInterval(tickSince, 1000);

// Opening Stats for the first time: numbers count up, bars grow, lines draw.
// Once per visit to the app, so it never gets in the way.
let statsIntroDone = false;
function statsIntro() {
  if (statsIntroDone) return;
  statsIntroDone = true;
  if (reduceMotion()) return;
  const ease = (t) => 1 - (1 - t) ** 3;
  for (const el of viewStats.querySelectorAll('[data-count]')) {
    const to = Number(el.dataset.count);
    const dec = Number(el.dataset.decimals ?? 0);
    const suffix = el.dataset.suffix ?? '';
    const from = dec ? Math.floor(to * 0.92) : 0;
    const t0 = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - t0) / 900);
      const v = from + (to - from) * ease(t);
      el.textContent = `${dec ? (Math.round(v * 10 ** dec) / 10 ** dec).toFixed(dec) : Math.round(v)}${suffix}`;
      if (t < 1) requestAnimationFrame(step);
      else el.textContent = `${fmt(to)}${suffix}`;
    };
    requestAnimationFrame(step);
  }
  viewStats.querySelectorAll('.chart.bars').forEach((chart) => {
    chart.querySelectorAll('rect').forEach((r, i) =>
      r.animate([{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)' }], { duration: 520, delay: 120 + i * 28, easing: EASE, fill: 'backwards' })
    );
    enter(chart.querySelectorAll('.bar-val'), { duration: 300, stagger: 28 });
  });
  viewStats.querySelectorAll('.chart-line, .spark-line').forEach((l) =>
    l.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 900, delay: 150, easing: EASE, fill: 'backwards' })
  );
  enter(viewStats.querySelectorAll('.streak .seg.done'), { dy: 6, stagger: 50, duration: 300 });
}

viewStats.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-act="stat"]');
  if (!b) return;
  const open = b.getAttribute('aria-expanded') === 'true';
  if (open) await collapseOut(b.parentElement.querySelector('.xs-body'));
  state.statOpen = open ? null : b.dataset.name;
  renderStats();
  if (open) return;
  const body = viewStats.querySelector('.xs-head[aria-expanded="true"] + .xs-body');
  expandIn(body);
  // The curve draws itself from the first session to the latest.
  const line = body?.querySelector('.chart-line');
  if (line && !reduceMotion()) {
    line.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 700, delay: 80, easing: EASE, fill: 'backwards' });
    enter(body.querySelectorAll('.chart-dot'), { duration: 400, stagger: 30 });
    play(body.querySelector('.chart-area'), [{ opacity: 0 }, { opacity: 0.12 }], { duration: 600, delay: 200 });
  }
});

/* ---------- race: first to RACE.goal sessions wins a Guinness ---------- */

const PINT = `<svg class="pint" viewBox="0 0 40 56" aria-hidden="true">
  <path d="M6 4h28l-3 48a3 3 0 0 1-3 3H12a3 3 0 0 1-3-3z" fill="#1b100b" stroke="#f4f4f2" stroke-opacity="0.5" stroke-width="1.2"/>
  <path d="M6.3 8h27.4l-.5 8H6.8z" fill="#efe2c4"/>
  <path d="M6 4h28l-.3 4H6.3z" fill="#fbf3e1"/>
</svg>`;
const firstName = (p) => p.split(' ')[0];
const other = (p) => PEOPLE.find((x) => x !== p) ?? '';

// Team Guinness: both of you reach TEAM.goal sessions in the same week.
function teamHtml() {
  const today = todayISO();
  const t = teamWeeks(state.everyone, PEOPLE, PROGRAM_KEYS, today);
  const cur = t.current;
  const goal = TEAM.goal;
  const every = TEAM.pintEvery;
  // Days left this week, today included (Sunday: 1).
  const left = 7 - ((dateOf(today).getDay() + 6) % 7);
  const short = PEOPLE.filter((p) => cur.counts[p] < goal);
  const toPint = every - (t.streak % every);
  let status;
  if (cur.done) {
    status = t.streak % every === 0 ? `Team week done: ${t.streak} in a row. That's a Guinness together.` : `Team week done. ${plural(toPint, 'more team week')} in a row for a Guinness together.`;
  } else {
    const need = short.map((p) => `${esc(p)} ${goal - cur.counts[p]}`).join(', ');
    status = `Still to go: ${need}. ${left === 1 ? 'Last day' : `${left} days left`} this week.`;
  }
  const row = (p) => {
    const n = cur.counts[p];
    return `<li class="t-${teamOf(p)}${n >= goal ? ' done' : ''}">
      <span class="tm-name">${esc(p)}</span>
      <span class="tm-dots" aria-label="${n} of ${goal} sessions">${Array.from({ length: goal }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}${
        n > goal ? `<small>+${n - goal}</small>` : ''
      }</span>
      <b>${Math.min(n, goal)}/${goal}</b>
    </li>`;
  };
  const past = t.weeks.slice(-8);
  return `<section class="stat-block team${cur.done ? ' won' : ''}">
    <h2>Team Guinness</h2>
    <p class="chart-note">Both of you train ${goal} times in the same week, Monday to Sunday. ${every} team weeks in a row and you have earned a Guinness together.</p>
    <div class="tm-streak"><b data-count="${t.streak}">${t.streak}</b><span>team ${t.streak === 1 ? 'week' : 'weeks'} in a row${
      t.best > t.streak ? `<small>Best: ${t.best}</small>` : ''
    }</span></div>
    <ul class="tm-rows">${PEOPLE.map(row).join('')}</ul>
    <p class="tm-status">${status}</p>
    ${
      past.length > 1
        ? `<ol class="tm-weeks" aria-label="Team weeks so far">${past
            .map((w, i) => {
              const now = i === past.length - 1;
              return `<li class="${w.done ? 'done' : ''}${now ? ' now' : ''}" title="Week of ${shortDate(w.start)}"><span>${now ? 'Now' : shortDate(w.start)}</span></li>`;
            })
            .join('')}</ol>`
        : ''
    }
  </section>`;
}

// The race counter: races won by each, who owes whom, each unpaid pint with its Paid buttons, and the paid
// ones folded away. `past` holds the finished races, newest first.
function counterHtml(past) {
  if (!past.length) return '';
  const paidFor = (r) => (state.pints ?? []).find((x) => x.race_no === r.no && x.winner === r.winner);
  const wins = (p) => past.filter((r) => r.winner === p);
  const result = (r) => `${r.counts[r.winner]}–${r.counts[other(r.winner)]}`;
  const wonOn = (r) => niceDate(r.wonAt.slice(0, 10));
  const [a, b] = PEOPLE;

  // One block per person who is owed something.
  const debts = PEOPLE.map((w) => {
    const owed = wins(w).filter((r) => !paidFor(r));
    if (!owed.length) return '';
    return `<div class="debt t-${teamOf(w)}">
      <div class="debt-head"><p>${esc(other(w))} owes ${esc(w)} ${owed.length === 1 ? 'a Guinness' : `${owed.length} pints of Guinness`}</p>
        <span class="debt-pints" aria-hidden="true">${owed.slice(0, 5).map(() => PINT).join('')}</span></div>
      <ul>${owed
        .map(
          (r) => `<li><p>Race ${r.no}: ${esc(w)} won ${result(r)} on ${wonOn(r)}</p>
          <div class="pint-actions">
            <button type="button" class="pill" data-act="pint-photo" data-no="${r.no}">Paid: photo of the pint</button>
            <button type="button" class="link" data-act="pint-paid" data-no="${r.no}">Paid, no photo</button>
          </div></li>`
        )
        .join('')}</ul>
    </div>`;
  }).join('');

  const paid = past.filter(paidFor);
  const cell = (p) => `<span class="t-${teamOf(p)}"><b>${wins(p).length}</b><small>${esc(p)}</small></span>`;
  return `<section class="counter">
    <h2>Races won</h2>
    <div class="tally">${cell(a)}<em>–</em>${cell(b)}</div>
    ${debts || '<p class="settled">All settled. Nobody owes a Guinness.</p>'}
    ${
      paid.length
        ? `<details class="paid-races"><summary>Paid (${paid.length})</summary><ul class="race-results">${paid
            .map((r) => {
              const pay = paidFor(r);
              return `<li class="t-${teamOf(r.winner)}"><span>Race ${r.no}</span><b>${esc(r.winner)}</b><span>${result(r)}</span><time>${wonOn(r)}</time>
              <div class="pint-status"><span class="paid">${esc(other(r.winner))} paid ${niceDate(pay.paid_at.slice(0, 10))}</span><button type="button" class="link" data-act="pint-undo" data-no="${r.no}">Undo</button>${
                pay.photo_path ? `<img src="${esc(store.photoUrl(pay.photo_path))}" alt="The pint for race ${r.no}" loading="lazy">` : ''
              }</div></li>`;
            })
            .join('')}</ul></details>`
        : ''
    }
  </section>`;
}

function renderRace() {
  if (!state.everyone) {
    viewRace.innerHTML = `<p class="chart-empty">Couldn't load the race. Check your connection and reopen the app.</p>`;
    return;
  }
  const races = runRaces(state.everyone, PEOPLE, PROGRAM_KEYS);
  const cur = races.at(-1);
  const past = races.slice(0, -1).reverse();
  const goal = RACE.goal;
  const [a, b] = PEOPLE;
  const ca = cur.counts[a];
  const cb = cur.counts[b];
  const lead = ca === cb ? null : ca > cb ? a : b;
  const best = Math.max(ca, cb);
  const leadText =
    ca + cb === 0
      ? `Nobody has scored yet. The first session takes the lead.`
      : lead
        ? `${esc(lead)} leads by ${Math.abs(ca - cb)}. ${goal - best} more ${goal - best === 1 ? 'session' : 'sessions'} for the pint.`
        : `All square at ${ca}. ${goal - ca} to go for each of you.`;

  const lane = (p) => {
    const n = cur.counts[p];
    return `<div class="lane t-${teamOf(p)}${lead === p ? ' leading' : ''}" style="--p:${n / goal}" data-person="${esc(p)}">
      <div class="lane-head"><span class="lane-name">${esc(p)}</span><span class="lane-count"><b>${n}</b>/${goal}</span></div>
      <div class="track">
        <div class="track-bar">${Array.from({ length: goal - 1 }, (_, i) => `<i style="left:${((i + 1) / goal) * 100}%"></i>`).join('')}<span class="track-fill"></span></div>
        <div class="rail"><div class="runner-pos"><span class="runner">${esc(firstName(p)[0])}</span></div></div>
        ${PINT}
      </div>
    </div>`;
  };

  let html = counterHtml(past);
  html += `
    <section class="race">
      <p class="race-no">Race ${cur.no}, counting since ${niceDate(cur.start)}</p>
      <h1 class="headline race-title"><span class="outline">First</span><span class="fill">to ${goal}</span></h1>
      <p class="race-prize">The winner gets ${esc(RACE.prize)}.</p>
      <div class="score" aria-label="Score">
        <span class="t-${teamOf(a)}"><b data-count="${ca}">${ca}</b><small>${esc(a)}</small></span>
        <em>vs</em>
        <span class="t-${teamOf(b)}"><b data-count="${cb}">${cb}</b><small>${esc(b)}</small></span>
      </div>
      <p class="race-lead">${leadText}</p>
      <div class="lanes">${lane(a)}${lane(b)}</div>
    </section>`;

  html += teamHtml();

  const feed = [...cur.log].reverse().slice(0, 8);
  html += `<section class="stat-block"><h2>Latest points</h2>${
    feed.length
      ? `<ul class="race-feed">${feed
          .map(
            (e) => `<li class="t-${teamOf(e.person)}"><span class="dot"></span><span><b>${esc(e.person)}</b> ${esc(
              (dayByKey(e.day_key)?.headline ?? [dayName(e.day_key)]).join(' ')
            )}${e.note ? `<q>${esc(e.note)}</q>` : ''}</span><time>${niceDate(e.date)}${timeOf(e) ? `, ${timeOf(e)}` : ''}</time></li>`
          )
          .join('')}</ul>`
      : `<p class="chart-empty">Save a session on the Log tab to score the first point.</p>`
  }</section>`;

  html += recordsHtml();

  html += `<section class="stat-block push-box" aria-live="polite"><h2>Notifications</h2><div class="push-body"></div></section>`;
  viewRace.innerHTML = html;
  updatePushBox();
}

/* ---------- records: both people's best lifts side by side ---------- */

// Every exercise in the program that has a weight or reps, in program order.
const RECORD_EXERCISES = ALL_EXERCISES.filter((e) => e.type !== 'cardio');

// Body weight on a date: the weigh-in on or before it, else the first one after.
function bodyWeightOn(person, date) {
  const list = state.everyone.filter((w) => w.person === person && w.body_weight_kg != null).sort((a, b) => a.date.localeCompare(b.date));
  let bw = null;
  for (const w of list) {
    if (w.date <= date || bw == null) bw = w.body_weight_kg;
    if (w.date > date) break;
  }
  return bw;
}

function bestSet(person, name, type) {
  let best = null;
  for (const w of state.everyone) {
    if (w.person !== person) continue;
    for (const st of w.sets) {
      if (st.exercise !== name || st.reps == null) continue;
      if (type === 'weight' && st.weight_kg == null) continue;
      const better =
        !best ||
        (type === 'weight'
          ? st.weight_kg > best.weight || (st.weight_kg === best.weight && st.reps > best.reps)
          : st.reps > best.reps);
      if (better) best = { weight: st.weight_kg, reps: st.reps, date: w.date };
    }
  }
  return best;
}

function recordsHtml() {
  const rel = state.recMode === 'bw';
  const rows = [];
  const lead = Object.fromEntries(PEOPLE.map((p) => [p, 0]));
  for (const ex of RECORD_EXERCISES) {
    const type = ex.type ?? 'weight';
    const cells = PEOPLE.map((p) => {
      const b = bestSet(p, ex.name, type);
      if (!b) return { p, b, score: null };
      const bw = type === 'weight' && rel ? bodyWeightOn(p, b.date) : null;
      const score = type === 'reps' ? b.reps : rel ? (bw ? b.weight / bw : null) : b.weight + b.reps / 1000;
      return { p, b, bw, score };
    });
    if (cells.every((c) => !c.b)) continue;
    const top = Math.max(...cells.map((c) => c.score ?? -1));
    const leaders = cells.filter((c) => c.score != null && c.score === top);
    if (leaders.length === 1) lead[leaders[0].p]++;
    rows.push(`<li>
      <span class="rec-name">${esc(ex.name)}</span>
      ${cells
        .map((c) => {
          const win = leaders.length === 1 && leaders[0] === c;
          let main = '–';
          let sub = '';
          if (c.b) {
            sub = shortDate(c.b.date);
            if (type === 'reps') main = `${c.b.reps} reps`;
            else if (!rel) main = `${fmt(c.b.weight)} kg <small>× ${c.b.reps}</small>`;
            else if (c.bw) main = `${(c.b.weight / c.bw).toFixed(2)} <small>× BW</small>`;
            else {
              main = `${fmt(c.b.weight)} kg`;
              sub = 'No weigh-in yet';
            }
          }
          return `<span class="rec-cell t-${teamOf(c.p)}${win ? ' win' : ''}"><b>${main}</b><time>${sub}</time></span>`;
        })
        .join('')}
    </li>`);
  }
  const [a, b] = PEOPLE;
  const summary = rows.length
    ? lead[a] === lead[b]
      ? `Level on records, ${lead[a]} each.`
      : `${esc(lead[a] > lead[b] ? a : b)} holds ${Math.max(lead[a], lead[b])} of the records, ${esc(lead[a] > lead[b] ? b : a)} ${Math.min(lead[a], lead[b])}.`
    : '';
  return `<section class="stat-block records">
    <h2>Records</h2>
    <div class="rec-toggle" role="group" aria-label="Compare by">
      <button type="button" data-act="rec-mode" data-mode="kg" aria-pressed="${!rel}">Kilos</button>
      <button type="button" data-act="rec-mode" data-mode="bw" aria-pressed="${rel}">Per body weight</button>
    </div>
    <p class="chart-note">${
      rel
        ? 'Best lift divided by body weight on that day, so the lighter lifter gets a fair shot. Reps exercises count reps.'
        : 'Heaviest set for each exercise; more reps break a tie.'
    } ${summary}</p>
    ${
      rows.length
        ? `<div class="rec-head"><span></span>${PEOPLE.map((p) => `<span class="t-${teamOf(p)}">${esc(p)}</span>`).join('')}</div>
           <ul class="rec-list">${rows.join('')}</ul>`
        : `<p class="chart-empty">Records show up here once you log sets.</p>`
    }
  </section>`;
}

/* ---------- notifications: web push, set up per phone ---------- */

const PUSH_PERSON = 'ft.push.person';
const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
function keyBytes(b64) {
  const s = atob((b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

async function updatePushBox() {
  const box = viewRace.querySelector('.push-body');
  if (!box) return;
  const them = esc(firstName(other(state.person)));
  const say = (html) => {
    if (box.isConnected) box.innerHTML = html;
  };
  if (!config.VAPID_PUBLIC_KEY || store?.kind !== 'supabase') return say('<p class="chart-note">Notifications need the shared Supabase database.</p>');
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return say(
      isIOS() && !standalone()
        ? `<p class="chart-note">On iPhone, notifications only work from the home screen. In Safari, tap Share, then <b>Add to Home Screen</b>. Open the app from the new icon and turn notifications on here.</p>`
        : `<p class="chart-note">This browser can't show notifications. Try Chrome on Android, or the app from the home screen on iPhone.</p>`
    );
  }
  if (Notification.permission === 'denied') {
    return say(`<p class="chart-note">Notifications are blocked for this app. Allow them in your phone's settings, then come back here.</p>`);
  }
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  const who = localStorage.getItem(PUSH_PERSON);
  if (sub && who) {
    return say(`<p class="chart-note">On for ${esc(who)} on this phone: a ping when ${esc(firstName(other(who)))} scores, and a nudge after 3 days without a session.</p>
      <button type="button" class="link" data-act="push-off">Turn off</button>`);
  }
  say(`<p class="chart-note">Get a ping when ${them} scores, and a nudge after 3 days without a session.</p>
    <button type="button" class="pill" data-act="push-on">Turn on for ${esc(state.person)}</button>`);
}

async function pushOn(btn) {
  btn.disabled = true;
  try {
    if ((await Notification.requestPermission()) !== 'granted') {
      toast('Notifications were not allowed.');
      return;
    }
    const reg = await navigator.serviceWorker.ready;
    const sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(config.VAPID_PUBLIC_KEY) }));
    const { endpoint, keys } = sub.toJSON();
    await store.savePushSub({ endpoint, person: state.person, p256dh: keys.p256dh, auth: keys.auth });
    localStorage.setItem(PUSH_PERSON, state.person);
    toast(`Notifications on for ${state.person}`);
  } catch (err) {
    console.error(err);
    toast(`Couldn't turn on notifications: ${err.message}`);
  } finally {
    btn.disabled = false;
    updatePushBox();
  }
}

async function pushOff(btn) {
  btn.disabled = true;
  try {
    const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
    if (sub) {
      await store.deletePushSub(sub.endpoint);
      await sub.unsubscribe();
    }
    localStorage.removeItem(PUSH_PERSON);
    toast('Notifications off on this phone');
  } catch (err) {
    console.error(err);
    toast(`Couldn't turn off notifications: ${err.message}`);
  } finally {
    updatePushBox();
  }
}

/* ---------- paying off a pint ---------- */

async function payPint(no, withPhoto, btn) {
  const race = runRaces(state.everyone, PEOPLE, PROGRAM_KEYS).find((r) => r.no === no && r.winner);
  if (!race) return;
  const loser = other(race.winner);
  let photo;
  if (withPhoto) {
    photo = await takePhoto({
      title: 'Photo of the pint',
      caption: `Race ${no}: ${loser} paid ${race.winner} a Guinness`,
      accent: teamOf(race.winner) === 'red' ? '#ff9aa4' : '#8fb3ff',
    });
    if (!photo) return;
  }
  btn.disabled = true;
  try {
    const photo_path = photo ? await store.uploadPhoto('pints', photo) : null;
    await store.savePint({ race_no: no, winner: race.winner, photo_path, paid_at: new Date().toISOString() });
    await loadWorkouts();
    renderAll();
    toast(`Race ${no} settled. Cheers!`);
  } catch (err) {
    console.error(err);
    btn.disabled = false;
    toast(`Couldn't save: ${err.message}`);
  }
}

viewRace.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const no = Number(b.dataset.no);
  switch (b.dataset.act) {
    case 'pint-photo':
      return payPint(no, true, b);
    case 'pint-paid':
      return payPint(no, false, b);
    case 'pint-undo': {
      if (!confirm(`Mark the pint for race ${no} as not paid?`)) return;
      try {
        const pay = (state.pints ?? []).find((x) => x.race_no === no);
        await store.deletePint(no);
        if (pay?.photo_path) store.deletePhoto(pay.photo_path).catch(() => {});
        await loadWorkouts();
        renderAll();
      } catch (err) {
        toast(`Couldn't undo: ${err.message}`);
      }
      return;
    }
    case 'rec-mode': {
      state.recMode = b.dataset.mode;
      const y = window.scrollY;
      renderRace();
      window.scrollTo(0, y);
      return;
    }
    case 'push-on':
      return pushOn(b);
    case 'push-off':
      return pushOff(b);
  }
});

// Opening Race: each runner moves from where it stood the last time you looked,
// so you see what the other one did since. Scores count up the same way.
function raceIntro() {
  const SEEN = 'ft.race.seen';
  let seen = {};
  try {
    seen = JSON.parse(localStorage.getItem(SEEN)) || {};
  } catch {
    /* first look */
  }
  const no = viewRace.querySelector('.race-no')?.textContent ?? '';
  const now = {};
  viewRace.querySelectorAll('.lane').forEach((laneEl, k) => {
    const p = laneEl.dataset.person;
    const to = Number(getComputedStyle(laneEl).getPropertyValue('--p'));
    now[p] = to;
    const from = seen.no === no && seen[p] != null ? Math.min(seen[p], to) : 0;
    if (from === to || reduceMotion()) return;
    const opts = { duration: 900 + (to - from) * 600, delay: 150 + k * 120, easing: EASE, fill: 'backwards' };
    laneEl.querySelector('.runner-pos').animate([{ transform: `translateX(${from * 100}%)` }, { transform: `translateX(${to * 100}%)` }], opts);
    laneEl.querySelector('.track-fill').animate([{ transform: `scaleX(${from})` }, { transform: `scaleX(${to})` }], opts);
    laneEl.querySelector('.runner').animate(
      [{ transform: 'translateY(0)' }, { transform: 'translateY(-5px)' }, { transform: 'translateY(0)' }],
      { duration: 300, delay: opts.delay, iterations: Math.max(1, Math.round(opts.duration / 300)), easing: 'ease-in-out' }
    );
  });
  if (!reduceMotion()) {
    for (const el of viewRace.querySelectorAll('.score [data-count]')) {
      const to = Number(el.dataset.count);
      const p = el.closest('span').querySelector('small').textContent;
      const from = seen.no === no && seen[p] != null ? Math.round(Math.min(seen[p], to / RACE.goal) * RACE.goal) : 0;
      if (from === to) continue;
      const t0 = performance.now();
      const step = (t) => {
        const k = Math.min(1, (t - t0) / 900);
        el.textContent = String(Math.round(from + (to - from) * (1 - (1 - k) ** 3)));
        if (k < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }
  }
  localStorage.setItem(SEEN, JSON.stringify({ no, ...now }));
}

/* ---------- shell ---------- */

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 3200);
}

/* ---------- offline: saves wait in an outbox on the phone until there is a connection ---------- */

const OUTBOX = 'ft.outbox.v1';
const CACHE = 'ft.cache.v1';
const readJson = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
};
const readOutbox = () => readJson(OUTBOX, []);
const writeOutbox = (list) => localStorage.setItem(OUTBOX, JSON.stringify(list));
const isOffline = (err) =>
  !navigator.onLine || /failed to fetch|load failed|networkerror|network request failed|fetch failed|timed? ?out|aborted/i.test(String(err?.message ?? err));

function queueEntry(entry) {
  const list = readOutbox();
  const old = list.find((x) => x.row.id === entry.row.id);
  // An edit of a workout that is still waiting keeps the photo it was saved with.
  if (old && !entry.photoData && !entry.row.photo_path) {
    entry.photoData = old.photoData;
    if (old.row.photo_path) entry.row.photo_path = old.row.photo_path;
  }
  try {
    writeOutbox([...list.filter((x) => x !== old), entry]);
  } catch {
    throw new Error("the phone is out of space for offline saves");
  }
}

// Uploads the photo (once), then the workout. Safe to repeat.
async function sendEntry(entry, onPhoto = () => {}) {
  if (entry.photoData) {
    entry.row.photo_path = await store.uploadPhoto(entry.row.person, entry.photoData);
    entry.photoData = null;
    onPhoto();
  }
  await store.saveWorkout(entry.row, entry.sets);
  if (entry.oldPhoto && entry.oldPhoto !== entry.row.photo_path) store.deletePhoto(entry.oldPhoto).catch(() => {});
}

let flushing = false;
let flushErrorShown = false;
async function flushOutbox() {
  if (flushing || !store || store.kind === 'local' || !navigator.onLine) return;
  let list = readOutbox();
  if (!list.length) return;
  flushing = true;
  let sent = 0;
  try {
    for (const entry of [...list]) {
      await sendEntry(entry, () => writeOutbox(list));
      list = list.filter((x) => x !== entry);
      writeOutbox(list);
      sent++;
    }
  } catch (err) {
    console.error(err);
    if (!isOffline(err) && !flushErrorShown) {
      flushErrorShown = true;
      toast(`Couldn't upload a workout saved offline: ${err.message}`);
    }
  } finally {
    flushing = false;
  }
  if (sent) {
    await loadWorkouts().catch(() => {});
    renderAll();
    toast(`Uploaded ${plural(sent, 'workout')} saved offline`);
  }
}

// What the outbox holds, shaped like loaded workouts.
function pendingWorkouts() {
  return readOutbox().map((e) => ({
    ...e.row,
    photo_path: e.row.photo_path ?? null,
    created_at: e.queuedAt,
    sets: e.sets,
    pending: true,
    pendingPhoto: e.photoData || undefined,
  }));
}
function withPending(list, pending) {
  const ids = new Set(pending.map((w) => w.id));
  return [...list.filter((w) => !ids.has(w.id)), ...pending].sort(
    (a, b) => b.date.localeCompare(a.date) || String(b.created_at).localeCompare(String(a.created_at))
  );
}

function updateMode() {
  const m = $('#mode');
  const waiting = store?.kind === 'supabase' ? readOutbox().length : 0;
  m.textContent =
    store?.kind === 'local'
      ? 'Saved on this device only. Connect Supabase to share logs.'
      : waiting
        ? `${plural(waiting, 'save')} ${waiting === 1 ? 'waits' : 'wait'} to upload. ${waiting === 1 ? 'It goes up by itself' : 'They go up by themselves'} when you're online.`
        : state.offline
          ? 'Offline. Showing what this phone loaded last time.'
          : '';
  m.hidden = !m.textContent;
}

// With { offline: true }, or when the database doesn't answer within 8 s, it shows the copy saved on the phone.
async function loadWorkouts({ offline = false } = {}) {
  let mine, everyone, pints;
  try {
    if (offline) throw new Error('offline');
    const slow = new Promise((_, no) => setTimeout(() => no(new Error('timed out')), 8000));
    [mine, everyone, pints] = await Promise.race([slow, Promise.all([
      store.listWorkouts(state.person),
      store.listEveryone(),
      store.listPints().catch((err) => {
        if (isOffline(err)) throw err;
        console.error(err);
        return null;
      }),
    ])]);
    state.offline = false;
    const cache = readJson(CACHE, { mine: {} });
    cache.mine[state.person] = mine;
    cache.everyone = everyone;
    cache.pints = pints;
    try {
      localStorage.setItem(CACHE, JSON.stringify(cache));
    } catch {
      /* no room for the offline copy; the app still works online */
    }
  } catch (err) {
    const cache = readJson(CACHE, null);
    if (!(offline || isOffline(err)) || !cache?.everyone) throw err;
    state.offline = true;
    mine = cache.mine[state.person] ?? [];
    everyone = cache.everyone;
    pints = cache.pints ?? null;
  }
  const pending = pendingWorkouts();
  state.workouts = withPending(mine, pending.filter((w) => w.person === state.person));
  state.everyone = withPending(everyone, pending);
  state.pints = pints;
  updateMode();
}

// Lasse plays in blue, Audrius in red.
const teamOf = (person) => (PEOPLE.indexOf(person) === 1 ? 'red' : 'blue');

function renderPerson() {
  document.documentElement.dataset.team = teamOf(state.person);
  document.querySelectorAll('.who button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.person === state.person)));
}

const TABS = ['log', 'history', 'stats', 'race'];
const viewOf = (tab) => ({ log: viewLog, history: viewHistory, stats: viewStats, race: viewRace })[tab];

function setTab(tab) {
  const prev = state.tab;
  state.tab = tab;
  viewLog.hidden = tab !== 'log';
  viewHistory.hidden = tab !== 'history';
  viewStats.hidden = tab !== 'stats';
  viewRace.hidden = tab !== 'race';
  document.querySelectorAll('.tabs button').forEach((b) => {
    if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  const ink = $('.tab-ink');
  if (ink) ink.style.transform = `translateX(${TABS.indexOf(tab) * 100}%)`;
  window.scrollTo(0, 0);
  // The new section slides in from the side of the tab that was tapped.
  if (prev && prev !== tab) {
    const dir = Math.sign(TABS.indexOf(tab) - TABS.indexOf(prev));
    enter([viewOf(tab)], { dx: dir * 24, duration: 280 });
  }
  if (tab === 'stats') {
    tickSince();
    statsIntro();
  }
  if (tab === 'race') raceIntro();
}

function renderAll() {
  renderPerson();
  renderLog();
  renderHistory();
  renderStats();
  renderRace();
  if (state.tab === 'race') raceIntro();
}

async function switchPerson(person) {
  if (person === state.person) return;
  state.person = person;
  state.openId = null;
  state.statOpen = undefined;
  localStorage.setItem('ft.person', person);
  renderPerson();
  await loadOrFail();
}

async function loadOrFail() {
  try {
    await loadWorkouts();
    const today = todayISO();
    state.form = buildForm(today, suggestedDay(today));
    renderAll();
  } catch (err) {
    console.error(err);
    viewLog.innerHTML = `<div class="empty-state"><p>Couldn't load workouts: ${esc(err.message)}</p>
      <button type="button" class="pill" id="retry">Try again</button></div>`;
    viewHistory.innerHTML = '';
    viewStats.innerHTML = '';
    viewRace.innerHTML = '';
    $('#retry').addEventListener('click', loadOrFail);
  }
}

function buildShell() {
  $('.who').innerHTML = PEOPLE.map(
    (p) => `<button type="button" role="radio" data-person="${esc(p)}" aria-checked="false">${esc(p)}</button>`
  ).join('');
  $('.who').addEventListener('click', (e) => {
    const b = e.target.closest('[data-person]');
    if (b) switchPerson(b.dataset.person);
  });
  $('.tabs').insertAdjacentHTML('beforeend', '<i class="tab-ink" aria-hidden="true"></i>');
  $('.tabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]');
    if (b) setTab(b.dataset.tab);
  });
}

// The service worker keeps the app's files on the phone, so it opens without a connection, and shows notifications.
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register(new URL(`../sw.js${V}`, import.meta.url)).catch((err) => console.error(err));
}

pruneDrafts();
buildShell();
renderPerson();
setTab('log');
try {
  store = await createStore(config);
  updateMode();
  await loadOrFail();
  if (location.hash === '#race') setTab('race');
  flushOutbox();
  window.addEventListener('online', flushOutbox);
  window.addEventListener('offline', updateMode);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && flushOutbox());
  setInterval(flushOutbox, 30000);
} catch (err) {
  console.error(err);
  viewLog.innerHTML = `<div class="empty-state"><p>Couldn't connect to the database: ${esc(err.message)}</p></div>`;
}
