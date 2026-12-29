// One GET with everything another app needs: race score, who owes whom, streaks, body weight, records and
// the last workout. It only reads. The caller sends the app's publishable key in an `apikey` header, and
// the database is read with that same key, so this gives no more access than the database's own API.
//
// The rules come from the app's own files in js/. Supabase only takes one file, so
// `node scripts/build-summary.mjs` writes this and those files into index.ts, which is the one to deploy.
// After changing the program, the race or the sums in js/, build and deploy it again.
//
// Turn OFF "Verify JWT" for this function: the publishable key is not a JWT.

import { summarize } from '../../../js/summary.js';

const TIME_ZONE = 'Europe/Copenhagen';
const PAGE = 1000;
const HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'apikey, authorization, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Cache-Control': 'no-store',
};
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: HEADERS });

async function readAll(path: string, apikey: string) {
  const rows: any[] = [];
  for (;;) {
    const res = await fetch(`${Deno.env.get('SUPABASE_URL')}/rest/v1/${path}&limit=${PAGE}&offset=${rows.length}`, { headers: { apikey } });
    const data = await res.json();
    if (!res.ok) throw Object.assign(new Error(data.message ?? res.statusText), { status: res.status });
    rows.push(...data);
    if (data.length < PAGE) return rows;
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: HEADERS });
  if (req.method !== 'GET') return reply({ error: 'Use GET.' }, 405);
  const apikey = req.headers.get('apikey');
  if (!apikey) return reply({ error: 'Send the publishable key in an apikey header.' }, 401);
  try {
    const [workouts, pints] = await Promise.all([
      readAll('workouts?select=id,person,date,day_key,start_time,note,body_weight_kg,created_at,sets(exercise,set_no,weight_kg,reps)&order=id', apikey),
      readAll('pints?select=race_no,winner,paid_at&order=race_no', apikey),
    ]);
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE }).format(new Date());
    return reply(summarize({ workouts, pints, today }));
  } catch (err: any) {
    console.error(err);
    return reply({ error: String(err?.message ?? err) }, err?.status ?? 500);
  }
});
