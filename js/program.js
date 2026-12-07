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
        { name: 'Incline dumbbell press', sets: 4, reps: 8 },
        { name: 'Lateral raises', sets: 3, reps: 12 },
        { name: 'Plate loaded upper back machine', sets: 3, reps: 10 },
        { name: 'Pec deck machine', sets: 3, reps: 10 },
        { name: 'Shoulder press', sets: 3, reps: 10 },
        { name: 'Lat pulldown (wide)', sets: 3, reps: 10 },
      ],
    },
    {
      key: 'L1',
      headline: ['Lower', '+ Core'],
      name: 'Lower + core',
      exercises: [
        { name: 'Standing kettlebell pullovers', sets: 4 },
        { name: 'Sit-ups', type: 'reps', sets: 4, reps: 20 },
        { name: 'Leg extensions', sets: 3, reps: 10 },
        { name: 'Leg pulldowns', sets: 3, reps: 10 },
        { name: 'Cardio bike', type: 'cardio', minutes: 30 },
      ],
    },
    {
      key: 'C',
      headline: ['Cardio', 'Day'],
      name: 'Cardio',
      exercises: [{ name: 'Cardio bike', type: 'cardio', minutes: 60 }],
    },
    {
      key: 'U2',
      headline: ['Upper', 'Two'],
      name: 'Upper',
      exercises: [
        { name: 'Bench press', sets: 4, reps: 6 },
        { name: 'Incline press machine', sets: 4, reps: 8, note: 'Alternative: incline dumbbell press' },
        { name: 'Rear delt machine', sets: 3, reps: 10 },
        { name: 'Seated rows', sets: 3, reps: 10 },
        { name: 'Chest supported dumbbell rows', sets: 3, reps: 10 },
        { name: 'Lateral raises', sets: 3, reps: 12 },
      ],
    },
    {
      key: 'L2',
      headline: ['Lower', '+ Core'],
      name: 'Lower + core',
      exercises: [
        { name: 'Standing kettlebell pullovers', sets: 4 },
        { name: 'Sit-ups', type: 'reps', sets: 4, reps: 20 },
        { name: 'Leg extensions', sets: 3, reps: 10 },
        { name: 'Leg press', sets: 3, reps: 10 },
        { name: 'Leg pulldowns', sets: 3, reps: 10 },
        { name: 'Cardio bike', type: 'cardio', minutes: 30 },
      ],
    },
  ],
};

// A day with no exercises, for logging body weight only.
export const WEIGH_IN = { key: 'W', name: 'Weigh-in', headline: ['Weigh', 'In'], exercises: [] };
