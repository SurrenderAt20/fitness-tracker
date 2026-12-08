// The training program. Edit this file to change days, exercises and targets.
// Each day becomes a choice on the Log tab. Targets are used the first time an
// exercise is logged; after that the last session is prefilled.
//
// Exercise fields:
//   name     shown in the app and used to find last time's numbers. Use the
//            same name on every day where it is the same exercise.
//   type     'weight' (kg × reps, the default), 'reps' (reps only, e.g. sit-ups)
//            or 'cardio' (minutes; stored in the reps column of the database)
//   sets     target number of sets
//   reps     target reps per set (leave out to pick them the first time)
//   minutes  target minutes for cardio
//   note     optional short line shown under the name
//   step     kg to add when the app suggests going up (default: 2.5 kg, or 1 kg under 12 kg)
//   muscle   the muscle group (a key of MUSCLES). The Swap button on the Log tab offers the
//            other exercises of the same group: the program's own and those in ALTERNATIVES.
//   also     other muscle groups the exercise works hard too. In "Sets per muscle" on the Stats tab
//            a set counts as one for `muscle` and as half for each of these.
//
// Each day has a `headline`: the two lines of the big title on the Log tab.

export const PROGRAM = {
  name: 'Upper / Lower + core / Cardio / Upper / Lower + core',
  days: [
    {
      key: 'U1',
      headline: ['Upper', 'One'],
      name: 'Upper',
      exercises: [
        { name: 'Incline dumbbell press', sets: 4, reps: 8, muscle: 'chest', also: ['shoulders'] },
        { name: 'Lateral raises', sets: 3, reps: 12, muscle: 'shoulders' },
        { name: 'Plate loaded upper back machine', sets: 3, reps: 10, muscle: 'back', also: ['rear-delts'] },
        { name: 'Pec deck machine', sets: 3, reps: 10, muscle: 'chest' },
        { name: 'Shoulder press', sets: 3, reps: 10, muscle: 'shoulders' },
        { name: 'Lat pulldown (wide)', sets: 3, reps: 10, muscle: 'back' },
      ],
    },
    {
      key: 'L1',
      headline: ['Lower', '+ Core'],
      name: 'Lower + core',
      exercises: [
        { name: 'Standing kettlebell pullovers', sets: 4, muscle: 'back' },
        { name: 'Sit-ups', type: 'reps', sets: 4, reps: 20, muscle: 'core' },
        { name: 'Leg extensions', sets: 3, reps: 10, muscle: 'quads' },
        { name: 'Leg curls', sets: 3, reps: 10, muscle: 'hamstrings' },
        { name: 'Cardio bike', type: 'cardio', minutes: 30, muscle: 'cardio' },
      ],
    },
    {
      key: 'C',
      headline: ['Cardio', 'Day'],
      name: 'Cardio',
      exercises: [{ name: 'Cardio bike', type: 'cardio', minutes: 60, muscle: 'cardio' }],
    },
    {
      key: 'U2',
      headline: ['Upper', 'Two'],
      name: 'Upper',
      exercises: [
        { name: 'Bench press', sets: 4, reps: 6, muscle: 'chest', also: ['shoulders'] },
        { name: 'Incline press machine', sets: 4, reps: 8, muscle: 'chest', note: 'Alternative: incline dumbbell press', also: ['shoulders'] },
        { name: 'Rear delt machine', sets: 3, reps: 10, muscle: 'rear-delts' },
        { name: 'Seated rows', sets: 3, reps: 10, muscle: 'back', also: ['rear-delts'] },
        { name: 'Chest supported dumbbell rows', sets: 3, reps: 10, muscle: 'back', also: ['rear-delts'] },
        { name: 'Lateral raises', sets: 3, reps: 12, muscle: 'shoulders' },
      ],
    },
    {
      key: 'L2',
      headline: ['Lower', '+ Core'],
      name: 'Lower + core',
      exercises: [
        { name: 'Standing kettlebell pullovers', sets: 4, muscle: 'back' },
        { name: 'Sit-ups', type: 'reps', sets: 4, reps: 20, muscle: 'core' },
        { name: 'Leg extensions', sets: 3, reps: 10, muscle: 'quads' },
        { name: 'Leg press', sets: 3, reps: 10, muscle: 'quads' },
        { name: 'Leg curls', sets: 3, reps: 10, muscle: 'hamstrings' },
        { name: 'Cardio bike', type: 'cardio', minutes: 30, muscle: 'cardio' },
      ],
    },
  ],
};

// A day with no exercises, for logging body weight only.
export const WEIGH_IN = { key: 'W', name: 'Weigh-in', headline: ['Weigh', 'In'], exercises: [] };

// Muscle groups, with the name shown in the Swap list.
export const MUSCLES = {
  chest: 'Chest',
  shoulders: 'Shoulders',
  'rear-delts': 'Rear delts',
  back: 'Back',
  quads: 'Front of the legs',
  hamstrings: 'Back of the legs',
  core: 'Core',
  cardio: 'Cardio',
};

// Other exercises for each muscle group, offered by the Swap button next to the program's own.
// Same fields as above; sets and reps are the starting target the first time one is logged.
export const ALTERNATIVES = {
  chest: [
    { name: 'Dumbbell bench press', sets: 3, reps: 10, also: ['shoulders'] },
    { name: 'Chest press machine', sets: 3, reps: 10, also: ['shoulders'] },
    { name: 'Incline bench press', sets: 3, reps: 8, also: ['shoulders'] },
    { name: 'Smith machine incline press', sets: 3, reps: 8, also: ['shoulders'] },
    { name: 'Cable flyes', sets: 3, reps: 12 },
    { name: 'Dumbbell flyes', sets: 3, reps: 12 },
    { name: 'Dips', type: 'reps', sets: 3, reps: 10, also: ['shoulders'] },
    { name: 'Push-ups', type: 'reps', sets: 3, reps: 15, also: ['shoulders'] },
  ],
  shoulders: [
    { name: 'Dumbbell shoulder press', sets: 3, reps: 10 },
    { name: 'Shoulder press machine', sets: 3, reps: 10 },
    { name: 'Arnold press', sets: 3, reps: 10 },
    { name: 'Cable lateral raises', sets: 3, reps: 12 },
    { name: 'Lateral raise machine', sets: 3, reps: 12 },
    { name: 'Front raises', sets: 3, reps: 12 },
    { name: 'Upright rows', sets: 3, reps: 10 },
  ],
  'rear-delts': [
    { name: 'Face pulls', sets: 3, reps: 12 },
    { name: 'Reverse dumbbell flyes', sets: 3, reps: 12 },
    { name: 'Cable rear delt flyes', sets: 3, reps: 12 },
  ],
  back: [
    { name: 'Pull-ups', type: 'reps', sets: 3, reps: 8 },
    { name: 'Assisted pull-up machine', sets: 3, reps: 10 },
    { name: 'Close-grip lat pulldown', sets: 3, reps: 10 },
    { name: 'One-arm dumbbell rows', sets: 3, reps: 10, also: ['rear-delts'] },
    { name: 'Machine rows', sets: 3, reps: 10, also: ['rear-delts'] },
    { name: 'T-bar rows', sets: 3, reps: 10, also: ['rear-delts'] },
    { name: 'Barbell rows', sets: 3, reps: 8, also: ['rear-delts'] },
    { name: 'Straight-arm cable pulldowns', sets: 3, reps: 12 },
  ],
  quads: [
    { name: 'Hack squat', sets: 3, reps: 10 },
    { name: 'Back squat', sets: 3, reps: 8 },
    { name: 'Smith machine squat', sets: 3, reps: 10 },
    { name: 'Goblet squat', sets: 3, reps: 12 },
    { name: 'Bulgarian split squats', sets: 3, reps: 10 },
    { name: 'Walking lunges', sets: 3, reps: 12 },
  ],
  hamstrings: [
    { name: 'Lying leg curls', sets: 3, reps: 10 },
    { name: 'Seated leg curls', sets: 3, reps: 10 },
    { name: 'Romanian deadlifts', sets: 3, reps: 10 },
    { name: 'Single-leg dumbbell deadlifts', sets: 3, reps: 10 },
    { name: 'Nordic curls', type: 'reps', sets: 3, reps: 6 },
  ],
  core: [
    { name: 'Crunch machine', sets: 3, reps: 15 },
    { name: 'Cable crunches', sets: 3, reps: 15 },
    { name: 'Hanging leg raises', type: 'reps', sets: 3, reps: 12 },
    { name: 'Decline sit-ups', type: 'reps', sets: 3, reps: 15 },
    { name: 'Ab wheel rollouts', type: 'reps', sets: 3, reps: 10 },
    { name: 'Russian twists', type: 'reps', sets: 3, reps: 20 },
  ],
  cardio: [
    { name: 'Treadmill', type: 'cardio', minutes: 30 },
    { name: 'Rowing machine', type: 'cardio', minutes: 30 },
    { name: 'Cross trainer', type: 'cardio', minutes: 30 },
    { name: 'Stair climber', type: 'cardio', minutes: 30 },
  ],
};
