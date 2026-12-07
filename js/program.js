// The training program. Edit this file to change days, exercises and targets.
// Each day becomes a choice on the Log tab. `sets` and `reps` are the targets
// used the first time an exercise is logged; after that the last session is prefilled.

export const PROGRAM = {
  name: 'Example 3-day split',
  days: [
    {
      key: 'A',
      name: 'Push',
      exercises: [
        { name: 'Bench press', sets: 3, reps: 8 },
        { name: 'Overhead press', sets: 3, reps: 10 },
        { name: 'Incline dumbbell press', sets: 3, reps: 10 },
        { name: 'Triceps pushdown', sets: 3, reps: 12 },
      ],
    },
    {
      key: 'B',
      name: 'Pull',
      exercises: [
        { name: 'Deadlift', sets: 3, reps: 5 },
        { name: 'Barbell row', sets: 3, reps: 8 },
        { name: 'Lat pulldown', sets: 3, reps: 10 },
        { name: 'Biceps curl', sets: 3, reps: 12 },
      ],
    },
    {
      key: 'C',
      name: 'Legs',
      exercises: [
        { name: 'Squat', sets: 3, reps: 8 },
        { name: 'Romanian deadlift', sets: 3, reps: 10 },
        { name: 'Leg press', sets: 3, reps: 12 },
        { name: 'Calf raise', sets: 3, reps: 15 },
      ],
    },
  ],
};

// A day with no exercises, for logging body weight only.
export const WEIGH_IN = { key: 'W', name: 'Weigh-in', exercises: [] };
