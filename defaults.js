// defaults.js — starting routines created on first launch. All are editable and deletable.

export function defaultRoutines(ts) {
  const make = (id, order, name, description, category, difficulty, exp, extra = {}) => ({
    id, order, name, description, category, difficulty, exp,
    target: 1, unit: '', schedule: { type: 'daily' },
    archived: false, createdAt: ts, updatedAt: ts,
    ...extra,
  });
  return [
    make('r_study', 1, 'Study', 'Focused study session. Edit to set your own duration.', 'Study', 'hard', 40),
    make('r_workout', 2, 'Workout', 'Strength or cardio training.', 'Fitness', 'hard', 40),
    make('r_walk', 3, 'Outdoor Walk', 'Walk outside. Edit to set your goal, e.g. 30 min or 5,000 steps.', 'Fitness', 'normal', 20),
    make('r_water', 4, 'Water Intake', 'Tap + after each glass.', 'Health', 'normal', 20, { target: 8, unit: 'glasses' }),
    make('r_am_care', 5, 'Morning Brush & Face Wash', '', 'Self-care', 'easy', 10),
    make('r_pm_care', 6, 'Night Brush & Face Wash', '', 'Self-care', 'easy', 10),
  ];
}
