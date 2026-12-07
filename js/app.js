// Load sibling files with the same version stamp as this one (see index.html),
// so an update is never mixed with old cached files.
const V = new URL(import.meta.url).search;
const { PROGRAM, WEIGH_IN } = await import(`./program.js${V}`);
const config = await import(`./config.js${V}`);
const { createStore } = await import(`./store.js${V}`);
const { openPicker } = await import(`./picker.js${V}`);
const { takePhoto } = await import(`./camera.js${V}`);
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
const niceDate = (iso) => dateOf(iso).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const shortDate = (iso) => dateOf(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const dayByKey = (k) => DAYS.find((d) => d.key === k);
const dayName = (k) => dayByKey(k)?.name ?? k;

const ICON_CAMERA =
  '<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 8h3.2l1.8-2.6h7l1.8 2.6h3.2v11h-17z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><circle cx="12" cy="13.2" r="3.6" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>';
const ICON_UP = '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M6 1.5l4.5 5H7.5v4h-3v-4H1.5z" fill="currentColor"/></svg>';
const ICON_STAR =
  '<svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l3 7 7.5.7-5.6 5 1.7 7.3L12 18.2 5.4 22l1.7-7.3-5.6-5L9 9z" fill="currentColor"/></svg>';
const ICON_CHECK =
  '<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M4 9.5l3.2 3L14 5.5" pathLength="1" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/* ---------- motion: answers to taps, never on its own ---------- */

const EASE = 'cubic-bezier(0.23, 1, 0.32, 1)';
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

function exDef(name) {
  for (const d of DAYS) {
    const e = d.exercises.find((x) => x.name === name);
    if (e) return e;
  }
  return null;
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

/* ---------- reading the logged data ---------- */

function exerciseOrder(dayKey, sets) {
  const names = (dayByKey(dayKey)?.exercises ?? []).map((e) => e.name);
  for (const s of sets) if (!names.includes(s.exercise)) names.push(s.exercise);
  return names;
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
    bodyWeight: null,
    photoPath: null,
    exercises: day.exercises.map((ex) => {
      const last = lastSets(ex.name, date, null);
      // Cardio always starts from the day's target; the same bike is 30 or 60 min depending on the day.
      const sets = last && ex.type !== 'cardio' ? fromDb(last) : defaultSets(ex);
      return { name: ex.name, type: ex.type ?? 'weight', note: ex.note, target: targetOf(ex), sets, skipped: false };
    }),
  };
}

function formFromWorkout(w) {
  const day = dayByKey(w.day_key) ?? { exercises: [] };
  return {
    id: w.id,
    date: w.date,
    dayKey: w.day_key,
    bodyWeight: w.body_weight_kg,
    photoPath: w.photo_path ?? null,
    exercises: exerciseOrder(w.day_key, w.sets).map((name) => {
      const def = day.exercises.find((e) => e.name === name);
      const logged = w.sets.filter((s) => s.exercise === name).sort((a, b) => a.set_no - b.set_no);
      const sets = logged.length ? fromDb(logged).map((s) => ({ ...s, done: true })) : defaultSets(def);
      return { name, type: typeOf(name), note: def?.note, target: targetOf(def), sets, skipped: !logged.length };
    }),
  };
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
    play(section.querySelector('h2'), [{ color: '#8fb3ff' }, { color: '#f4f4f2' }], { duration: 900, delay: 180 });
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

// Gym check-in: a photo taken in the app's own camera, never picked from the library.
function checkinRow(f) {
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
    if (!ex.skipped) {
      total += ex.sets.length;
      checked += ex.sets.filter((s) => s.done).length;
    }
    const last = lastSets(ex.name, f.date, f.id, ex.type === 'cardio' ? f.dayKey : null);
    html += `
      <section class="ex${ex.skipped ? ' skipped' : ''}" data-i="${i}">
        <header><h2>${esc(ex.name)}</h2><span class="ex-meta"><span class="target">${esc(ex.target)}</span>${ringHtml(ex)}</span></header>
        ${ex.note ? `<p class="note">${esc(ex.note)}</p>` : ''}
        <p class="last">${
          last ? `Last time: ${last.map((s) => setText(ex.type, s.weight_kg, s.reps)).join(', ')}` : 'First time logging this'
        }</p>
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
          <button type="button" class="link" data-act="skip" data-i="${i}">${ex.skipped ? 'Include' : 'Skip today'}</button>
        </div>
      </section>`;
  });

  const ratio = total ? checked / total : 0;
  const prevBar = viewLog.querySelector('.progress-bar i');
  const prevRatio = prevBar ? Number(prevBar.dataset.ratio) : ratio;
  const progress = total
    ? `<div class="progress"><div class="progress-bar"><i data-ratio="${ratio}" style="transform:scaleX(${prevRatio})"></i></div>
        <span>${checked} of ${total} sets done</span></div>`
    : '';
  html += `<div class="save-bar">${progress}<button type="button" class="save" data-act="save">${saveLabel}</button></div>`;
  viewLog.innerHTML = html;
  const bar = viewLog.querySelector('.progress-bar i');
  if (bar && prevRatio !== ratio) {
    bar.getBoundingClientRect(); // commit the old scale so the change transitions
    bar.style.transform = `scaleX(${ratio})`;
  }
  popNewChips();
}

// Mark the form as changed by hand so it is kept as a draft until saved.
function touch() {
  state.form.dirty = true;
  saveDraft();
}

viewLog.addEventListener('change', (e) => {
  if (e.target.id !== 'date' || !e.target.value) return;
  const dir = Math.sign(dateOf(e.target.value) - dateOf(state.form.date));
  state.form = buildForm(e.target.value, state.form.dayKey);
  renderLog();
  dayEnter(dir);
});

viewLog.addEventListener('click', async (e) => {
  if (e.target.id === 'date') {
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
      const shot = await takePhoto({ title: 'Gym check-in', caption: `${state.person}, ${(dayByKey(f.dayKey)?.headline ?? [dayName(f.dayKey)]).join(' ')}` });
      if (shot) {
        f.photoData = shot;
        f.photoUploaded = null;
        touch();
        renderLog();
        play(viewLog.querySelector('.checkin-thumb'), [{ opacity: 0, transform: 'scale(0.6)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 320 });
      }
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

    case 'skip':
      ex.skipped = !ex.skipped;
      touch();
      renderLog();
      break;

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
        { backgroundColor: '#22272e', color: '#7d858f', transform: 'scale(0.9)' },
        { backgroundColor: '#3d7bff', color: '#ffffff', transform: 'scale(1.1)', offset: 0.5 },
        { backgroundColor: '#3d7bff', color: '#ffffff', transform: 'scale(1)' },
      ],
      { duration: 460, delay: 120 + k * 60 }
    );
  });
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
  const wasUpdate = Boolean(f.id);
  const weekBefore = new Set(doneInWeek(f.date));
  try {
    // A new check-in photo is uploaded first; a retry after a failed save reuses it.
    const oldPhoto = f.photoPath;
    if (f.photoData && !f.photoUploaded) f.photoUploaded = await store.uploadPhoto(state.person, f.photoData);
    const row = { id: f.id, person: state.person, date: f.date, day_key: f.dayKey, body_weight_kg: f.bodyWeight };
    if (f.photoUploaded) row.photo_path = f.photoUploaded;
    await store.saveWorkout(row, sets);
    if (f.photoUploaded && oldPhoto && oldPhoto !== f.photoUploaded) store.deletePhoto(oldPhoto).catch(() => {});
    clearDraft(f);
    await loadWorkouts();
    state.form = buildForm(f.date, f.dayKey);
    renderAll();
    const weekNow = doneInWeek(f.date);
    const fullNow = !isFullWeek(weekBefore) && isFullWeek(weekNow);
    celebrateWeek(fullNow ? PROGRAM_KEYS : [...weekNow].filter((k) => !weekBefore.has(k)));
    if (fullNow) {
      const { streak } = streakInfo().full;
      toast(`Week complete. ${streak} full ${streak === 1 ? 'week' : 'weeks'} in a row`);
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
      </div>`;
    return;
  }
  viewHistory.innerHTML = `<ul class="hist">${state.workouts
    .map((w) => {
      const open = state.openId === w.id;
      const exercises = exerciseOrder(w.day_key, w.sets).filter((n) => w.sets.some((s) => s.exercise === n));
      return `<li class="h${open ? ' open' : ''}">
        <button type="button" class="h-head" data-act="toggle" data-id="${w.id}" aria-expanded="${open}">
          <span class="h-date">${niceDate(w.date)}</span>
          <span class="h-day">${esc(dayName(w.day_key))}</span>
          <span class="h-bw">${w.photo_path ? `<span class="h-cam" aria-label="Check-in photo">${ICON_CAMERA}</span>` : ''}${w.body_weight_kg != null ? `${fmt(w.body_weight_kg)} kg` : ''}</span>
        </button>
        ${
          open
            ? `<div class="h-body">
              ${exercises
                .map(
                  (name) => `<div class="h-ex"><span class="h-name">${esc(name)}</span><span class="h-sets">${w.sets
                    .filter((s) => s.exercise === name)
                    .sort((a, b) => a.set_no - b.set_no)
                    .map((s) => `<span>${setText(typeOf(name), s.weight_kg, s.reps)}</span>`)
                    .join('')}</span></div>`
                )
                .join('')}
              ${!exercises.length ? `<p class="h-none">${w.photo_path ? 'Check-in photo, no sets logged' : 'Body weight only'}</p>` : ''}
              ${w.photo_path ? `<img class="h-photo" src="${esc(store.photoUrl(w.photo_path))}" alt="Gym check-in photo, ${esc(niceDate(w.date))}" loading="lazy">` : ''}
              <div class="h-actions">
                <button type="button" class="pill" data-act="edit" data-id="${w.id}">Edit</button>
                <button type="button" class="link danger" data-act="delete" data-id="${w.id}">Delete</button>
              </div>
            </div>`
            : ''
        }
      </li>`;
    })
    .join('')}</ul>`;
}

viewHistory.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const w = state.workouts.find((x) => x.id === b.dataset.id);
  switch (b.dataset.act) {
    case 'go-log':
      setTab('log');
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
        await store.deleteWorkout(w.id);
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
function lineChart(points, unit, label) {
  const W = 320;
  const H = 150;
  const [pl, pr, pt, pb] = [36, 10, 12, 24];
  const ys = points.map((p) => p.y);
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
  const xy = points.map((p, i) => [X(p, i), Y(p.y)]);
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
    ${xy.map(([x, y]) => `<circle class="chart-dot" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.5" fill="var(--blue)"/>`).join('')}`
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
    <polyline points="${pts.map((p) => p.map((n) => n.toFixed(1)).join(',')).join(' ')}" fill="none" stroke="var(--blue)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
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

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function renderStats() {
  const { trained, full, thisWeek } = streakInfo();
  const N = PROGRAM_KEYS.length;
  const { counts, perWeek, perMonth, year, avg, weeksAvg } = workoutCounts();

  let html = `
    <section class="streak">
      <div class="streak-num"><b>${trained.streak}</b><span>${trained.streak === 1 ? 'week' : 'weeks'}<br>in a row</span></div>
      <p>Weeks without a break: every Monday to Sunday with at least one session.${
        trained.best > trained.streak ? ` Your best is ${plural(trained.best, 'week')}.` : ''
      }</p>
      <div class="streak-full">
        <b>${full.streak}</b>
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
        <div><dt>This week</dt><dd>${counts.week}<small>of ${N}</small></dd></div>
        <div><dt>This month</dt><dd>${counts.month}</dd></div>
        <div><dt>In ${year}</dt><dd>${counts.year}</dd></div>
        <div><dt>All time</dt><dd>${counts.all}</dd></div>
      </dl>
      <h3>Per week</h3>
      <p class="chart-note">Last 12 weeks by week number. The dashed line is the full program, ${N} sessions.${
        avg != null ? ` Average ${fmt(Math.round(avg * 10) / 10)} a week over ${plural(weeksAvg, 'finished week')}.` : ''
      }</p>
      ${barChart(perWeek, 'Workouts per week, last 12 weeks', { target: N })}
      <h3>Per month in ${year}</h3>
      ${barChart(perMonth, `Workouts per month in ${year}`, { floor: N * 2 })}
    </section>`;

  // Body weight: one point per day, the latest entry of that day.
  const byDate = new Map();
  for (const w of [...state.workouts].reverse()) if (w.body_weight_kg != null) byDate.set(w.date, w.body_weight_kg);
  const bw = [...byDate].map(([x, y]) => ({ x, y }));
  html += `<section class="stat-block"><h2>Body weight</h2>`;
  if (!bw.length) {
    html += `<p class="chart-empty">Log your body weight on the Log tab to start the curve.</p>`;
  } else {
    const diff = bw.at(-1).y - bw[0].y;
    html += `<div class="bw-summary"><b>${fmt(bw.at(-1).y)} kg</b>
      <span>${
        bw.length < 2
          ? 'Log again on another day to see the trend'
          : `${diff === 0 ? 'Same as' : `${diff > 0 ? '+' : '−'}${fmt(Math.abs(diff))} kg since`} ${shortDate(bw[0].x)}`
      }</span></div>
      ${lineChart(bw, 'kg', 'Body weight over time')}`;
  }
  html += `</section>`;

  // Exercises in program order. The first one with data opens by itself.
  const names = [...new Set(PROGRAM.days.flatMap((d) => d.exercises.map((e) => e.name)))];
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
        const change =
          points.length < 2
            ? `<small class="flat">${weekly ? 'First week' : 'First session'}</small>`
            : diff === 0
              ? '<small class="flat">No change yet</small>'
              : `<small>${diff > 0 ? '+' : '−'}${fmt(Math.abs(diff))} ${unit} since start</small>`;
        return `<li>
          <button type="button" class="xs-head" data-act="stat" data-name="${esc(name)}" aria-expanded="${open}">
            <span class="xs-name">${esc(name)}<small>${plural(sessions.length, 'session')}${weekly ? ', minutes per week' : ''}</small></span>
            ${sparkline(points.map((p) => p.y))}
            <span class="xs-val">${fmt(latest)} ${unit}${change}</span>
          </button>
          ${
            open
              ? `<div class="xs-body">
                ${lineChart(points, unit, `${name} over time`)}
                ${points.length < 2 ? `<p class="chart-note">Your next ${weekly ? 'week' : 'session'} draws the line.</p>` : ''}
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

/* ---------- shell ---------- */

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 3200);
}

async function loadWorkouts() {
  state.workouts = await store.listWorkouts(state.person);
}

function renderPerson() {
  document.querySelectorAll('.who button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.person === state.person)));
}

const TABS = ['log', 'history', 'stats'];
const viewOf = (tab) => ({ log: viewLog, history: viewHistory, stats: viewStats })[tab];

function setTab(tab) {
  const prev = state.tab;
  state.tab = tab;
  viewLog.hidden = tab !== 'log';
  viewHistory.hidden = tab !== 'history';
  viewStats.hidden = tab !== 'stats';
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
}

function renderAll() {
  renderPerson();
  renderLog();
  renderHistory();
  renderStats();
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

pruneDrafts();
buildShell();
renderPerson();
setTab('log');
try {
  store = await createStore(config);
  if (store.kind === 'local') {
    const m = $('#mode');
    m.textContent = 'Saved on this device only. Connect Supabase to share logs.';
    m.hidden = false;
  }
  await loadOrFail();
} catch (err) {
  console.error(err);
  viewLog.innerHTML = `<div class="empty-state"><p>Couldn't connect to the database: ${esc(err.message)}</p></div>`;
}
