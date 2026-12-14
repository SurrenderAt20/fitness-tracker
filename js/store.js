// A store has: kind, listWorkouts(person), saveWorkout(workout, sets) → id, deleteWorkout(id),
// listEveryone() → both people's sessions with sets (for the race and records),
// photos: uploadPhoto(folder, dataUrl) → path, photoUrl(path), deletePhoto(path),
// Guinness debts: listPints() → [{ race_no, winner, paid_at, photo_path }] or null before setup, savePint(p), deletePint(race_no),
// notifications: savePushSub({ endpoint, person, p256dh, auth }), deletePushSub(endpoint).
// saveWorkout is safe to repeat: a new workout gets its id on the phone, so a retry after a lost answer
// updates the same row instead of adding a second one.
// A workout is { id, person, date, day_key, start_time ('HH:MM:SS' or null), note (text or null), body_weight_kg, photo_path, checkin_distance_m, checkin_gym, created_at, sets: [...] }
// and a set is { exercise, set_no, weight_kg, reps }.

export async function createStore({ SUPABASE_URL, SUPABASE_ANON_KEY }) {
  if (SUPABASE_URL && SUPABASE_ANON_KEY) {
    const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
    return supabaseStore(createClient(SUPABASE_URL, SUPABASE_ANON_KEY));
  }
  return localStore();
}

const BUCKET = 'checkins';
const GPS_SETUP = 'The PureGym check needs a one-time setup in Supabase: run supabase/checkin-location.sql in the SQL Editor.';
const PINTS_SETUP = 'Paying off a pint needs a one-time setup in Supabase: run supabase/pints.sql in the SQL Editor.';
const PUSH_SETUP = 'Notifications need a one-time setup in Supabase: run supabase/push.sql in the SQL Editor.';
const noTable = (error) => error && (error.code === '42P01' || error.code === 'PGRST205' || /could not find the table|does not exist/i.test(error.message));
export const newId = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const PHOTO_SETUP = 'Check-in photos need a one-time setup in Supabase: run supabase/checkin-photos.sql in the SQL Editor.';

function supabaseStore(sb) {
  const check = ({ data, error }) => {
    if (error) throw new Error(error.message);
    return data;
  };
  const SETS = 'sets(exercise, set_no, weight_kg, reps)';
  // Newer columns come from optional setup scripts; until they exist, read without them.
  async function readWorkouts(cols, person) {
    for (;;) {
      let q = sb.from('workouts').select(`${cols.join(', ')}, ${SETS}`);
      if (person) q = q.eq('person', person);
      const res = await q;
      const missing = res.error?.code === '42703' && cols.find((c) => res.error.message.includes(c));
      if (!missing) return sortWorkouts(check(res));
      cols = cols.filter((c) => c !== missing);
    }
  }
  return {
    kind: 'supabase',
    async listWorkouts(person) {
      return readWorkouts(['id', 'person', 'date', 'day_key', 'start_time', 'note', 'body_weight_kg', 'photo_path', 'checkin_distance_m', 'checkin_gym', 'created_at'], person);
    },
    async listEveryone() {
      return readWorkouts(['id', 'person', 'date', 'day_key', 'start_time', 'note', 'body_weight_kg', 'created_at']);
    },
    async listPints() {
      const res = await sb.from('pints').select('race_no, winner, paid_at, photo_path');
      if (noTable(res.error)) return null;
      return check(res);
    },
    async savePint(p) {
      const res = await sb.from('pints').upsert(p);
      if (noTable(res.error)) throw new Error(PINTS_SETUP);
      check(res);
    },
    async deletePint(raceNo) {
      check(await sb.from('pints').delete().eq('race_no', raceNo));
    },
    async savePushSub(sub) {
      const res = await sb.from('push_subscriptions').upsert(sub);
      if (noTable(res.error)) throw new Error(PUSH_SETUP);
      check(res);
    },
    async deletePushSub(endpoint) {
      check(await sb.from('push_subscriptions').delete().eq('endpoint', endpoint));
    },
    async uploadPhoto(folder, dataUrl) {
      const blob = await (await fetch(dataUrl)).blob();
      const path = `${folder}/${new Date().toISOString().slice(0, 10)}-${newId()}.jpg`;
      const { error } = await sb.storage.from(BUCKET).upload(path, blob, { contentType: 'image/jpeg', upsert: false });
      if (error) throw new Error(/bucket|not found|row-level|policy/i.test(error.message) ? PHOTO_SETUP : error.message);
      return path;
    },
    photoUrl(path) {
      return sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
    },
    async deletePhoto(path) {
      await sb.storage.from(BUCKET).remove([path]);
    },
    async saveWorkout(w, sets) {
      const row = { person: w.person, date: w.date, day_key: w.day_key, body_weight_kg: w.body_weight_kg };
      if (w.start_time !== undefined) row.start_time = w.start_time;
      if (w.note !== undefined) row.note = w.note;
      // Set by the phone for a new workout, so one saved offline keeps the time it was saved.
      if (w.created_at) row.created_at = w.created_at;
      // Only send the photo column when there is a photo, so saving works before the photo setup.
      if (w.photo_path !== undefined) row.photo_path = w.photo_path;
      if (w.checkin_distance_m !== undefined) row.checkin_distance_m = w.checkin_distance_m;
      if (w.checkin_gym !== undefined) row.checkin_gym = w.checkin_gym;
      const id = w.id || newId();
      const failed = (res) => {
        if (/checkin_distance_m|checkin_gym/.test(res.error?.message ?? '')) throw new Error(GPS_SETUP);
        if (res.error?.code === '42703' || /photo_path/.test(res.error?.message ?? '')) throw new Error(PHOTO_SETUP);
        return check(res);
      };
      let res = await sb.from('workouts').upsert({ id, ...row });
      // Before supabase/workout-time.sql or workout-note.sql has run, the column is missing: save without it.
      for (const col of ['start_time', 'note']) {
        if (res.error && res.error.message.includes(col) && col in row) {
          delete row[col];
          res = await sb.from('workouts').upsert({ id, ...row });
        }
      }
      failed(res);
      check(await sb.from('sets').delete().eq('workout_id', id));
      if (sets.length) {
        check(await sb.from('sets').insert(sets.map((s) => ({ ...s, workout_id: id }))));
      }
      return id;
    },
    async deleteWorkout(id) {
      check(await sb.from('workouts').delete().eq('id', id));
    },
  };
}

function localStore() {
  const KEY = 'ft.workouts.v1';
  const PHOTOS = 'ft.photos.v1';
  const read = () => {
    try {
      return JSON.parse(localStorage.getItem(KEY)) || [];
    } catch {
      return [];
    }
  };
  const write = (all) => localStorage.setItem(KEY, JSON.stringify(all));
  const uid = newId;
  const PINTS = 'ft.pints.v1';
  const pints = () => JSON.parse(localStorage.getItem(PINTS) || '[]');

  return {
    kind: 'local',
    async listWorkouts(person) {
      return sortWorkouts(read().filter((w) => w.person === person));
    },
    async saveWorkout(w, sets) {
      const all = read();
      const id = w.id || uid();
      const k = all.findIndex((x) => x.id === id);
      const rec = {
        id,
        person: w.person,
        date: w.date,
        day_key: w.day_key,
        body_weight_kg: w.body_weight_kg,
        start_time: w.start_time !== undefined ? w.start_time : k >= 0 ? all[k].start_time ?? null : null,
        note: w.note !== undefined ? w.note : k >= 0 ? all[k].note ?? null : null,
        photo_path: w.photo_path !== undefined ? w.photo_path : k >= 0 ? all[k].photo_path ?? null : null,
        checkin_distance_m:
          w.checkin_distance_m !== undefined ? w.checkin_distance_m : k >= 0 ? all[k].checkin_distance_m ?? null : null,
        checkin_gym: w.checkin_gym !== undefined ? w.checkin_gym : k >= 0 ? all[k].checkin_gym ?? null : null,
        created_at: k >= 0 ? all[k].created_at : w.created_at || new Date().toISOString(),
        sets: sets.map((s) => ({ ...s })),
      };
      if (k >= 0) all[k] = rec;
      else all.push(rec);
      write(all);
      return id;
    },
    async deleteWorkout(id) {
      write(read().filter((w) => w.id !== id));
    },
    async listEveryone() {
      return sortWorkouts(read());
    },
    async listPints() {
      return pints();
    },
    async savePint(p) {
      localStorage.setItem(PINTS, JSON.stringify([...pints().filter((x) => x.race_no !== p.race_no), { paid_at: new Date().toISOString(), ...p }]));
    },
    async deletePint(raceNo) {
      localStorage.setItem(PINTS, JSON.stringify(pints().filter((x) => x.race_no !== raceNo)));
    },
    async savePushSub() {
      throw new Error('Notifications need the shared Supabase database.');
    },
    async deletePushSub() {},
    // On this device only, photos live in localStorage next to the workouts.
    async uploadPhoto(folder, dataUrl) {
      const path = `${folder}/${uid()}.jpg`;
      const photos = JSON.parse(localStorage.getItem(PHOTOS) || '{}');
      photos[path] = dataUrl;
      localStorage.setItem(PHOTOS, JSON.stringify(photos));
      return path;
    },
    photoUrl(path) {
      return JSON.parse(localStorage.getItem(PHOTOS) || '{}')[path] ?? '';
    },
    async deletePhoto(path) {
      const photos = JSON.parse(localStorage.getItem(PHOTOS) || '{}');
      delete photos[path];
      localStorage.setItem(PHOTOS, JSON.stringify(photos));
    },
  };
}

const num = (v) => (v == null ? null : Number(v));

function sortWorkouts(list) {
  return list
    .map((w) => ({
      ...w,
      body_weight_kg: num(w.body_weight_kg),
      sets: (w.sets || []).map((s) => ({ ...s, weight_kg: num(s.weight_kg), reps: num(s.reps) })),
    }))
    .sort((a, b) => b.date.localeCompare(a.date) || String(b.created_at).localeCompare(String(a.created_at)));
}
