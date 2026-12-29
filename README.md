# Fitness Tracker

A simple workout log for Lasse and Audrius. Pick who is training, choose the day in the program, and log body weight plus weight × reps for each set. Every number can be scrolled to or typed. Hosted on GitHub Pages, with logs stored in Supabase.

## Files

- `index.html`, `css/style.css`: the page
- `js/program.js`: the training program (days, exercises, target sets × reps, muscle groups) and the alternatives offered by Swap and Add exercise. Edit this to change the program.
- `js/config.js`: the people and the Supabase connection
- `js/store.js`: saving and loading (Supabase, or this device only when Supabase isn't set up)
- `js/picker.js`: the scroll-or-type number picker
- `js/choice.js`: the list sheet used by Swap and Add exercise
- `js/calc.js`: the sums for streaks, records and the weight trend, shared with the summary below
- `js/summary.js` and `supabase/functions/summary/`: one reply with everything another app needs (see below)
- `supabase/schema.sql`: the database tables
- `supabase/checkin-photos.sql`: the photo column and storage bucket for gym check-in photos
- `supabase/checkin-location.sql`: how far the check-in was from the nearest PureGym, and which one
- `supabase/workout-time.sql`: the time of day a workout started
- `supabase/workout-note.sql`: a short note with a workout, shown in the other one's notification
- `supabase/pints.sql`: which race's Guinness has been paid, with the photo of the pint
- `supabase/push.sql` and `supabase/functions/notify/index.ts`: notifications (see below)
- `sw.js`, `manifest.webmanifest`, `icon-*.png`: lets the app open without a connection and be added to the home screen
- `js/race.js`: the race rules (first to 10 sessions)
- `backup/supabase-backup.mjs`: copies all tables and photos out of Supabase, and puts back what is missing (see below)
- `supabase/heartbeat.sql`: a heartbeat the nightly backup writes, so the free project is never paused

Workouts saved without a connection wait on the phone (an "outbox") and upload by themselves when the connection is back.

## Connect Supabase

1. Create a free project at supabase.com.
2. In the project, open **SQL Editor**, paste `supabase/schema.sql` and run it. Then do the same with `supabase/checkin-photos.sql`, `supabase/checkin-location.sql`, `supabase/pints.sql`, `supabase/workout-time.sql` and `supabase/workout-note.sql`.
3. Open **Project Settings → API** and copy the Project URL and the anon (publishable) key into `js/config.js`.

Without these values, the app saves logs in the browser on the current device only.

## Notifications

Each phone turns notifications on in the Race tab. On iPhone, the app must first be added to the home screen (Safari → Share → Add to Home Screen) and opened from there. Notifications go out when the other person saves a session, and as a nudge after 3 days without one.

One-time setup in Supabase:

1. **Edge Functions → Deploy a new function → Via editor.** Name it `notify`, paste `supabase/functions/notify/index.ts`, and deploy.
2. In the function's **Details** settings, turn off **Verify JWT** (the database calls it without a login). The function only sends what hasn't been sent, so this is safe.
3. **Edge Functions → Secrets:** add `VAPID_PRIVATE_KEY` with the private key. The key pair was made on the developer's machine; the private half is in `supabase/.secrets/vapid-private-key.txt`, which is not in git. The public half is in `js/config.js` and in the function.
4. **SQL Editor:** run `supabase/push.sql`.

The app has no login. Anyone who has the page address can read and add logs.

## Read the data from another app

### The summary: everything in one call

```
GET https://wbnelfoqibgcjzooshng.supabase.co/functions/v1/summary
apikey: <the publishable key from js/config.js>
```

The reply has:

- `race` (number, score, leader, goal), `races_won`, `debts` (who owes whom a Guinness, and for which race) and `team_week`
- `people.Lasse` and `people.Audrius`, each with `last_workout` (sets and note), `days_since_last`, `week` (sessions done, left and next), `streak`, `sessions` (month, year, total), `body_weight` (latest, trend, kg per week) and `records`

It only reads, and the numbers come from the app's own code. Days follow Danish time.

One-time setup in Supabase:

1. **Edge Functions → Deploy a new function → Via editor.** Name it `summary`, paste `supabase/functions/summary/index.ts`, and deploy.
2. In the function's **Details** settings, turn off **Verify JWT**. The function asks for the publishable key itself.

`index.ts` is generated: it holds `source.ts` and the app's own files in one, as Supabase can't import them. After changing `source.ts`, `js/program.js`, `js/race.js`, `js/calc.js` or `js/summary.js`, run `node scripts/build-summary.mjs` and deploy it again.

### The raw data

Supabase gives the database a REST API, so another app can read the workouts without anything extra here. Send the publishable key from `js/config.js` (`SUPABASE_ANON_KEY`) in an `apikey` header. It works from a server and from a browser (CORS is open).

Base URL: `https://wbnelfoqibgcjzooshng.supabase.co/rest/v1`

| What | GET |
| --- | --- |
| Last workout with its sets | `/workouts?person=eq.Lasse&order=date.desc,created_at.desc&limit=1&select=date,day_key,start_time,note,sets(exercise,set_no,weight_kg,reps)` |
| Sessions since a date | `/workouts?person=eq.Lasse&date=gte.2026-12-22&select=date,day_key&order=date` |
| Body weight over time | `/workouts?person=eq.Lasse&body_weight_kg=not.is.null&select=date,body_weight_kg&order=date.desc` |
| One exercise | `/sets?exercise=eq.Bench%20press&select=weight_kg,reps,workouts!inner(date,person)&workouts.person=eq.Lasse` |
| Paid pints | `/pints?select=race_no,winner,paid_at` |

- `day_key` is U1, L1, C, U2, L2 (see `js/program.js`) or W for a weigh-in. Cardio keeps its minutes in `reps`.
- A reply holds at most 1000 rows; use `limit` and `offset` for more.
- The race score, streaks and records are not in the database. Get them from the summary.
- The same key can also change and delete rows. Only send GET requests from another app.

## Backup

Supabase's free plan keeps no backups, and pauses a project after a week with too little activity.
Every night the private repo [fitness-tracker-backup](https://github.com/SurrenderAt20/fitness-tracker-backup)
runs `backup/supabase-backup.mjs` from this repo. It writes a heartbeat, so the project stays awake, and commits
every table (`data/*.json` and `.csv`) and every new photo. GitHub emails the owner if a run fails.
How to restore is in that repo's README.

One-time setup: run `supabase/heartbeat.sql` in the SQL Editor.

History has **Export all workouts**: a CSV with every set both people have logged. On a phone it opens the
share sheet (save to Files, AirDrop, Messages), because an iPhone home-screen app can't download files.

## Run locally

```bash
python3 -m http.server 8737
```

Then open http://127.0.0.1:8737.
