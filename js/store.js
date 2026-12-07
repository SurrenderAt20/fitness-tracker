import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

// A store has: kind, listWorkouts(person), saveWorkout(workout, sets) → id, deleteWorkout(id).
// A workout is { id, person, date, day_key, body_weight_kg, created_at, sets: [...] }
// and a set is { exercise, set_no, weight_kg, reps }.

export async function createStore() {
  if (SUPABASE_URL && SUPABASE_ANON_KEY) {
    const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
    return supabaseStore(createClient(SUPABASE_URL, SUPABASE_ANON_KEY));
  }
  return localStore();
}

function supabaseStore(sb) {
  const check = ({ data, error }) => {
    if (error) throw new Error(error.message);
    return data;
  };
  return {
    kind: 'supabase',
    async listWorkouts(person) {
      const data = check(
        await sb
          .from('workouts')
          .select('id, person, date, day_key, body_weight_kg, created_at, sets(exercise, set_no, weight_kg, reps)')
          .eq('person', person)
      );
      return sortWorkouts(data);
    },
    async saveWorkout(w, sets) {
      const row = { person: w.person, date: w.date, day_key: w.day_key, body_weight_kg: w.body_weight_kg };
      let id = w.id;
      if (id) {
        check(await sb.from('workouts').update(row).eq('id', id));
        check(await sb.from('sets').delete().eq('workout_id', id));
      } else {
        id = check(await sb.from('workouts').insert(row).select('id').single()).id;
      }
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
  const read = () => {
    try {
      return JSON.parse(localStorage.getItem(KEY)) || [];
    } catch {
      return [];
    }
  };
  const write = (all) => localStorage.setItem(KEY, JSON.stringify(all));
  const uid = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`;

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
        created_at: k >= 0 ? all[k].created_at : new Date().toISOString(),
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
