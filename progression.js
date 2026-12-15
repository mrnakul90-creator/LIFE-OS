// progression.js — pure EXP, level and rank math. No storage, no DOM.

export const DIFFICULTY = {
  easy: { label: 'Easy', exp: 10 },
  normal: { label: 'Normal', exp: 20 },
  hard: { label: 'Hard', exp: 40 },
  extreme: { label: 'Extreme', exp: 80 },
};

/** EXP needed to go from `level` to `level + 1` = base + growth × level. */
export const DEFAULT_PROGRESSION = { levelBase: 50, levelGrowth: 50 };

/** Ranks unlock by player level. Thresholds are editable and more can be added. */
export const DEFAULT_RANKS = [
  { id: 'E', minLevel: 1 },
  { id: 'D', minLevel: 10 },
  { id: 'C', minLevel: 20 },
  { id: 'B', minLevel: 35 },
  { id: 'A', minLevel: 50 },
  { id: 'S', minLevel: 70 },
  { id: 'SS', minLevel: 90 },
];

const MAX_LEVEL = 9999;

export function expToNext(level, cfg = DEFAULT_PROGRESSION) {
  return Math.max(1, Math.round(cfg.levelBase + cfg.levelGrowth * level));
}

/** Total lifetime EXP → current level and progress inside that level. */
export function levelInfo(totalExp, cfg = DEFAULT_PROGRESSION) {
  let level = 1;
  let remaining = Math.max(0, Math.floor(totalExp || 0));
  while (level < MAX_LEVEL && remaining >= expToNext(level, cfg)) {
    remaining -= expToNext(level, cfg);
    level += 1;
  }
  const expForNext = expToNext(level, cfg);
  return { level, expInLevel: remaining, expForNext, progress: remaining / expForNext };
}

/** Lifetime EXP needed to reach a level (level 1 = 0). */
export function totalExpForLevel(level, cfg = DEFAULT_PROGRESSION) {
  let sum = 0;
  for (let l = 1; l < level; l++) sum += expToNext(l, cfg);
  return sum;
}

export function rankFor(level, ranks = DEFAULT_RANKS) {
  const sorted = [...ranks].sort((a, b) => a.minLevel - b.minLevel);
  let current = sorted[0];
  let next = null;
  for (const r of sorted) {
    if (level >= r.minLevel) current = r;
    else { next = r; break; }
  }
  return { current, next };
}
