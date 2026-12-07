# Fitness Tracker

A simple workout log for Lasse and Audrius. Pick who is training, choose the day in the program, and log body weight plus weight × reps for each set. Every number can be scrolled to or typed. Hosted on GitHub Pages, with logs stored in Supabase.

## Files

- `index.html`, `css/style.css`: the page
- `js/program.js`: the training program (days, exercises, target sets × reps). Edit this to change the program.
- `js/config.js`: the people and the Supabase connection
- `js/store.js`: saving and loading (Supabase, or this device only when Supabase isn't set up)
- `js/picker.js`: the scroll-or-type number picker
- `supabase/schema.sql`: the database tables
- `supabase/checkin-photos.sql`: the photo column and storage bucket for gym check-in photos
- `supabase/checkin-location.sql`: how far the check-in was from the nearest PureGym, and which one

## Connect Supabase

1. Create a free project at supabase.com.
2. In the project, open **SQL Editor**, paste `supabase/schema.sql` and run it. Then do the same with `supabase/checkin-photos.sql` and `supabase/checkin-location.sql`.
3. Open **Project Settings → API** and copy the Project URL and the anon (publishable) key into `js/config.js`.

Without these values, the app saves logs in the browser on the current device only.

The app has no login. Anyone who has the page address can read and add logs.

## Run locally

```bash
python3 -m http.server 8737
```

Then open http://127.0.0.1:8737.
