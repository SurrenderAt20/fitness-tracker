// Load sibling files with the same version stamp as this one (see index.html),
// so an update is never mixed with old cached files.
const V = new URL(import.meta.url).search;
const { PROGRAM, WEIGH_IN } = await import(`./program.js${V}`);
const config = await import(`./config.js${V}`);
const { createStore } = await import(`./store.js${V}`);
const { openPicker } = await import(`./picker.js${V}`);
const { PEOPLE } = config;

const DAYS = [...PROGRAM.days, WEIGH_IN];
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmt = (v) => (v == null ? '' : String(Math.round(v * 100) / 100));
const todayISO = () => {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
};
const niceDate = (iso) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const dayByKey = (k) => DAYS.find((d) => d.key === k);
const dayName = (k) => dayByKey(k)?.name ?? k;

/* ---------- exercise types: weight (kg × reps), reps (reps only), cardio (minutes) ---------- */

function exDef(name) {
  for (const d of DAYS) {
    const e = d.exercises.find((x) => x.name === name);
    if (e) return e;
  }
  return null;
}
const typeOf = (name) => exDef(name)?.type ?? 'weight';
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

const savedPerson = localStorage.getItem('ft.person');
const state = {
  person: PEOPLE.includes(savedPerson) ? savedPerson : PEOPLE[0],
  tab: 'log',
  workouts: [],
  form: null,
  openId: null,
};
let store;

const viewLog = $('#view-log');
const viewHistory = $('#view-history');

/* ---------- helpers on logged data ---------- */

// Exercise order for a day: program order first, then anything else that was logged.
function exerciseOrder(dayKey, sets) {
  const names = (dayByKey(dayKey)?.exercises ?? []).map((e) => e.name);
  for (const s of sets) if (!names.includes(s.exercise)) names.push(s.exercise);
  return names;
}

// Most recent sets for an exercise, before (or on) a date, ignoring one workout.
function lastSets(exercise, date, excludeId) {
  for (const w of state.workouts) {
    if (w.id === excludeId || w.date > date) continue;
    const s = w.sets.filter((x) => x.exercise === exercise).sort((a, b) => a.set_no - b.set_no);
    if (s.length) return s;
  }
  return null;
}

function lastBodyWeight() {
  return state.workouts.find((w) => w.body_weight_kg != null)?.body_weight_kg ?? null;
}

// Today's workout if there is one, otherwise the day after the last one in the rotation.
function suggestedDay(date) {
  const train = state.workouts.filter((w) => w.day_key !== WEIGH_IN.key);
  const same = train.find((w) => w.date === date);
  if (same) return same.day_key;
  const prev = train.find((w) => w.date < date);
  const i = PROGRAM.days.findIndex((d) => d.key === prev?.day_key);
  return PROGRAM.days[(i + 1) % PROGRAM.days.length].key;
}

// Program days already trained in the current round of the rotation:
// walk back from the date until a day repeats.
function doneThisRound(date) {
  const done = new Set();
  for (const w of state.workouts) {
    if (w.day_key === WEIGH_IN.key || w.date > date) continue;
    if (done.has(w.day_key)) break;
    done.add(w.day_key);
  }
  return done;
}

/* ---------- the log form ---------- */

function buildForm(date, dayKey) {
  const existing = state.workouts.find((w) => w.date === date && w.day_key === dayKey);
  if (existing) return formFromWorkout(existing);
  const day = dayByKey(dayKey);
  return {
    id: null,
    date,
    dayKey,
    bodyWeight: null,
    exercises: day.exercises.map((ex) => {
      const last = lastSets(ex.name, date, null);
      // Cardio always starts from the day's target; the same bike is 30 or 60 min depending on the day.
      const sets =
        last && ex.type !== 'cardio' ? last.map((s) => ({ weight: s.weight_kg, reps: s.reps })) : defaultSets(ex);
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
    exercises: exerciseOrder(w.day_key, w.sets).map((name) => {
      const def = day.exercises.find((e) => e.name === name);
      const logged = w.sets.filter((s) => s.exercise === name).sort((a, b) => a.set_no - b.set_no);
      const sets = logged.length ? logged.map((s) => ({ weight: s.weight_kg, reps: s.reps })) : defaultSets(def);
      return { name, type: typeOf(name), note: def?.note, target: targetOf(def), sets, skipped: !logged.length };
    }),
  };
}

function setRow(ex, s, i, j) {
  const repsCell = (unit, label) =>
    `<button type="button" class="cell${s.reps == null ? ' empty' : ''}" data-act="reps" data-i="${i}" data-j="${j}"
      aria-label="${esc(ex.name)} ${label}">${s.reps == null ? unit : `${s.reps}<small>${unit}</small>`}</button>`;

  if (ex.type === 'cardio') return `<li class="solo">${repsCell('min', 'minutes')}</li>`;
  if (ex.type === 'reps') return `<li class="single"><span class="n">${j + 1}</span>${repsCell('reps', `set ${j + 1} reps`)}</li>`;
  return `<li>
    <span class="n">${j + 1}</span>
    <button type="button" class="cell${s.weight == null ? ' empty' : ''}" data-act="weight" data-i="${i}" data-j="${j}"
      aria-label="${esc(ex.name)} set ${j + 1} weight">${s.weight == null ? 'kg' : `${fmt(s.weight)}<small>kg</small>`}</button>
    <span class="x" aria-hidden="true">×</span>
    ${repsCell('reps', `set ${j + 1} reps`)}
  </li>`;
}

function renderLog() {
  const f = state.form;
  const isWeighIn = f.dayKey === WEIGH_IN.key;
  const saveLabel = isWeighIn ? (f.id ? 'Update weigh-in' : 'Save weigh-in') : f.id ? 'Update workout' : 'Save workout';

  const day = dayByKey(f.dayKey);
  const done = doneThisRound(f.date);

  let html = `
    <div class="today">
      <div class="today-top">
      <label class="today-date">
        <span>${f.date === todayISO() ? 'Today, ' : ''}${niceDate(f.date)}</span>
        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M3 5l4 4 4-4" fill="none" stroke="currentColor" stroke-width="2"/></svg>
        <input type="date" id="date" value="${f.date}" max="${todayISO()}" aria-label="Workout date">
      </label>
      <button type="button" class="weighin" data-act="day" data-key="${WEIGH_IN.key}" aria-pressed="${isWeighIn}">Weigh-in only</button>
      </div>
      <h1 class="today-title">${esc(day?.name ?? f.dayKey)}</h1>
      <ol class="track" aria-label="Program rotation">
        ${PROGRAM.days
          .map((d) => {
            const isDone = done.has(d.key);
            return `<li><button type="button" class="plate${isDone ? ' done' : ''}" data-act="day" data-key="${esc(d.key)}"
              aria-pressed="${d.key === f.dayKey}" aria-label="${esc(d.name)} (${esc(d.key)})${isDone ? ', done this round' : ''}">${esc(d.key)}</button></li>`;
          })
          .join('')}
      </ol>
    </div>
    ${f.id ? `<p class="editing">Already logged for ${niceDate(f.date)}. Changes update that entry.</p>` : ''}
    <button type="button" class="bw-row" data-act="bw">
      <span class="bw-label">Body weight</span>
      <span class="leader" aria-hidden="true"></span>
      ${f.bodyWeight != null ? `<span class="bw-val">${fmt(f.bodyWeight)}<small>kg</small></span>` : '<span class="bw-val empty">Add</span>'}
    </button>`;

  f.exercises.forEach((ex, i) => {
    const last = lastSets(ex.name, f.date, f.id);
    html += `
      <section class="ex${ex.skipped ? ' skipped' : ''}">
        <header><h2>${esc(ex.name)}</h2><span class="target">${esc(ex.target)}</span></header>
        ${ex.note ? `<p class="note">${esc(ex.note)}</p>` : ''}
        <p class="last">${
          last ? `Last time: ${last.map((s) => setText(ex.type, s.weight_kg, s.reps)).join(', ')}` : 'First time logging this'
        }</p>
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

  html += `<div class="save-bar"><button type="button" class="save" data-act="save">${saveLabel}</button></div>`;
  viewLog.innerHTML = html;
}

viewLog.addEventListener('change', (e) => {
  if (e.target.id !== 'date' || !e.target.value) return;
  state.form = buildForm(e.target.value, state.form.dayKey);
  renderLog();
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
    case 'day':
      state.form = buildForm(f.date, b.dataset.key);
      renderLog();
      break;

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
        renderLog();
      }
      break;
    }

    case 'sets': {
      const r = await openPicker({ title: `${ex.name}, number of sets`, unit: 'sets', min: 1, max: 12, step: 1, value: ex.sets.length });
      if (r) {
        const n = r.value;
        while (ex.sets.length < n) ex.sets.push({ ...(ex.sets.at(-1) ?? { weight: null, reps: null }) });
        ex.sets.length = n;
        renderLog();
      }
      break;
    }

    case 'skip':
      ex.skipped = !ex.skipped;
      renderLog();
      break;

    case 'save':
      await save(b);
      break;
  }
});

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
  if (!sets.length && f.bodyWeight == null) {
    toast(f.dayKey === WEIGH_IN.key ? 'Add your body weight first.' : 'Fill in at least one set first.');
    return;
  }
  btn.disabled = true;
  const wasUpdate = Boolean(f.id);
  try {
    await store.saveWorkout(
      { id: f.id, person: state.person, date: f.date, day_key: f.dayKey, body_weight_kg: f.bodyWeight },
      sets
    );
    await loadWorkouts();
    state.form = buildForm(f.date, f.dayKey);
    renderLog();
    renderHistory();
    const what = f.dayKey === WEIGH_IN.key ? 'Weigh-in' : 'Workout';
    toast(`${what} ${wasUpdate ? 'updated' : 'saved'}`);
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
          <span class="h-bw">${w.body_weight_kg != null ? `${fmt(w.body_weight_kg)} kg` : ''}</span>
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
              ${!exercises.length ? '<p class="h-none">Body weight only</p>' : ''}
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
    case 'toggle':
      state.openId = state.openId === w.id ? null : w.id;
      renderHistory();
      break;
    case 'edit':
      state.form = formFromWorkout(w);
      renderLog();
      setTab('log');
      break;
    case 'delete':
      if (!confirm(`Delete ${dayName(w.day_key)} from ${niceDate(w.date)}? This can't be undone.`)) return;
      try {
        await store.deleteWorkout(w.id);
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
  document.body.dataset.slot = String(PEOPLE.indexOf(state.person));
  document.querySelectorAll('.who button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.person === state.person)));
}

function setTab(tab) {
  state.tab = tab;
  viewLog.hidden = tab !== 'log';
  viewHistory.hidden = tab !== 'history';
  document.querySelectorAll('.tabs button').forEach((b) => {
    if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  window.scrollTo(0, 0);
}

function renderAll() {
  renderPerson();
  renderLog();
  renderHistory();
}

async function switchPerson(person) {
  if (person === state.person) return;
  state.person = person;
  state.openId = null;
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
  $('.tabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]');
    if (b) setTab(b.dataset.tab);
  });
}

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
