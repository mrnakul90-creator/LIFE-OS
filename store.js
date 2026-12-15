// store.js — all game rules that touch saved data.
// Rules:
//  • Lifetime EXP only changes through ledger entries. It never resets on a new day.
//  • One completion record per quest per day, so the same quest can't pay EXP twice that day.
//  • Undo deducts exactly what was awarded, even if the routine's EXP was edited later.

import { DIFFICULTY, DEFAULT_PROGRESSION, DEFAULT_RANKS } from './progression.js';
import { isScheduled, isValidKey } from './dates.js';
import { defaultRoutines } from './defaults.js';

export const CATEGORIES = ['Study', 'Fitness', 'Health', 'Self-care', 'Extra'];
export const PROFILE_ID = 'player';
const ALL_STORES = ['meta', 'profile', 'routines', 'completions', 'expLedger', 'dailyLog'];
const PROGRESS_STORES = ['routines', 'completions', 'expLedger', 'profile', 'dailyLog'];
const MAX_COUNT = 999;

export function newId(prefix = 'r') {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

/** Check and clean routine input. Returns { ok, errors, value }. */
export function validateRoutine(input = {}) {
  const errors = [];
  const name = String(input.name ?? '').trim();
  if (!name) errors.push('Name is required.');
  else if (name.length > 60) errors.push('Name must be 60 characters or fewer.');

  const description = String(input.description ?? '').trim().slice(0, 300);

  const category = CATEGORIES.includes(input.category) ? input.category : null;
  if (!category) errors.push('Choose a category.');

  const difficulty = DIFFICULTY[input.difficulty] ? input.difficulty : null;
  if (!difficulty) errors.push('Choose a difficulty.');

  const exp = Number(input.exp);
  if (!Number.isInteger(exp) || exp < 0 || exp > 1000) errors.push('EXP must be a whole number from 0 to 1000.');

  const target = Number(input.target ?? 1);
  if (!Number.isInteger(target) || target < 1 || target > 100) errors.push('Target must be a whole number from 1 to 100.');

  const unit = String(input.unit ?? '').trim().slice(0, 20);

  const s = input.schedule || {};
  let schedule = null;
  if (s.type === 'daily') schedule = { type: 'daily' };
  else if (s.type === 'days') {
    const days = [...new Set((s.days || []).map(Number))].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6).sort();
    if (!days.length) errors.push('Pick at least one day.');
    schedule = { type: 'days', days };
  } else if (s.type === 'once') {
    if (!isValidKey(s.date)) errors.push('Pick a valid date.');
    schedule = { type: 'once', date: s.date };
  } else errors.push('Choose a schedule.');

  return {
    ok: errors.length === 0,
    errors,
    value: { name, description, category, difficulty, exp, target, unit: target > 1 ? unit : '', schedule },
  };
}

function sortRoutines(list) {
  const cat = (r) => CATEGORIES.indexOf(r.category);
  return list.sort((a, b) => cat(a) - cat(b) || (a.order ?? 0) - (b.order ?? 0) || a.name.localeCompare(b.name));
}

export function createStore(db, { now = () => new Date() } = {}) {
  const ts = () => now().toISOString();

  return {
    db,

    /** First launch: create the player and default routines. Safe to call every launch. */
    init(playerName = 'Player') {
      return db.tx(ALL_STORES, 'readwrite', async (t) => {
        if (await t.get('profile', PROFILE_ID)) return { created: false };
        const time = ts();
        await t.put('meta', { key: 'schemaVersion', value: 1 });
        await t.put('meta', { key: 'createdAt', value: time });
        await t.put('profile', {
          id: PROFILE_ID,
          name: playerName,
          totalExp: 0,
          createdAt: time,
          progression: { ...DEFAULT_PROGRESSION },
          ranks: DEFAULT_RANKS.map((r) => ({ ...r })),
        });
        for (const r of defaultRoutines(time)) await t.put('routines', r);
        return { created: true };
      });
    },

    getProfile() {
      return db.tx(['profile'], 'readonly', (t) => t.get('profile', PROFILE_ID));
    },

    updatePlayerName(name) {
      const clean = String(name ?? '').trim();
      if (!clean || clean.length > 30) return Promise.resolve({ ok: false, errors: ['Name must be 1–30 characters.'] });
      return db.tx(['profile'], 'readwrite', async (t) => {
        const p = await t.get('profile', PROFILE_ID);
        p.name = clean;
        await t.put('profile', p);
        return { ok: true };
      });
    },

    async listRoutines() {
      return sortRoutines(await db.tx(['routines'], 'readonly', (t) => t.getAll('routines')));
    },

    /** Create (no id) or update (with id) a routine. */
    async saveRoutine(input) {
      const v = validateRoutine(input);
      if (!v.ok) return v;
      return db.tx(['routines'], 'readwrite', async (t) => {
        const existing = input.id ? await t.get('routines', input.id) : null;
        if (input.id && !existing) return { ok: false, errors: ['This routine no longer exists.'] };
        const time = ts();
        const routine = {
          ...(existing || {}),
          ...v.value,
          id: existing?.id || newId('r'),
          archived: existing?.archived || false,
          order: existing?.order ?? Date.now(),
          createdAt: existing?.createdAt || time,
          updatedAt: time,
        };
        await t.put('routines', routine);
        return { ok: true, routine };
      });
    },

    setArchived(id, archived) {
      return db.tx(['routines'], 'readwrite', async (t) => {
        const r = await t.get('routines', id);
        if (!r) throw new Error('Routine not found.');
        r.archived = !!archived;
        r.updatedAt = ts();
        await t.put('routines', r);
      });
    },

    /** Permanently delete an archived routine. EXP history in the ledger is kept. */
    deleteRoutine(id) {
      return db.tx(['routines', 'completions'], 'readwrite', async (t) => {
        const r = await t.get('routines', id);
        if (!r) return;
        if (!r.archived) throw new Error('Archive a routine before deleting it.');
        for (const c of await t.getAllByIndex('completions', 'byRoutine', id)) await t.delete('completions', c.id);
        await t.delete('routines', id);
      });
    },

    /** Quick one-time "extra" quest for a given day. */
    addExtraQuest({ name, difficulty = 'normal', dateKey }) {
      return this.saveRoutine({
        name, difficulty, category: 'Extra', description: '',
        exp: DIFFICULTY[difficulty]?.exp ?? 20, target: 1,
        schedule: { type: 'once', date: dateKey },
      });
    },

    /** Quests due on a day, each with that day's completion (if any). */
    getDay(key) {
      return db.tx(['routines', 'completions', 'dailyLog'], 'readonly', async (t) => {
        const [routines, completions, log] = await Promise.all([
          t.getAll('routines'),
          t.getAllByIndex('completions', 'byDate', key),
          t.get('dailyLog', key),
        ]);
        const byRoutine = new Map(completions.map((c) => [c.routineId, c]));
        const quests = sortRoutines(routines.filter((r) => !r.archived && isScheduled(r, key)))
          .map((r) => ({ ...r, completion: byRoutine.get(r.id) || null }));
        return { dateKey: key, quests, log: log || { dateKey: key, exp: 0, completed: 0 } };
      });
    },

    /**
     * Change a quest's progress for a day. `change` is { set: n } or { inc: ±n }.
     * EXP is awarded once when progress reaches the target, and taken back if it drops below.
     */
    updateProgress(routineId, key, change) {
      if (!isValidKey(key)) return Promise.reject(new Error('Invalid date.'));
      return db.tx(PROGRESS_STORES, 'readwrite', async (t) => {
        const r = await t.get('routines', routineId);
        if (!r) throw new Error('Quest not found.');
        const id = `${routineId}|${key}`;
        const c = (await t.get('completions', id)) ||
          { id, routineId, dateKey: key, count: 0, rewarded: false, expAwarded: 0, completedAt: null };
        const target = r.target || 1;

        let next = 'set' in change ? Number(change.set) : c.count + Number(change.inc || 0);
        if (!Number.isFinite(next)) throw new Error('Invalid progress value.');
        next = Math.min(Math.max(Math.round(next), 0), target === 1 ? 1 : MAX_COUNT);
        c.count = next;

        const profile = await t.get('profile', PROFILE_ID);
        const before = profile.totalExp;
        const time = ts();
        let delta = 0;
        let completedChange = 0;

        if (next >= target && !c.rewarded) {
          delta = r.exp;
          completedChange = 1;
          c.rewarded = true;
          c.expAwarded = r.exp;
          c.completedAt = time;
          await t.add('expLedger', { ts: time, dateKey: key, amount: delta, reason: 'complete', routineId, routineName: r.name });
        } else if (next < target && c.rewarded) {
          delta = -c.expAwarded;
          completedChange = -1;
          await t.add('expLedger', { ts: time, dateKey: key, amount: delta, reason: 'undo', routineId, routineName: r.name });
          c.rewarded = false;
          c.expAwarded = 0;
          c.completedAt = null;
        }
        await t.put('completions', c);

        if (completedChange !== 0) {
          profile.totalExp = before + delta;
          await t.put('profile', profile);
          const log = (await t.get('dailyLog', key)) || { dateKey: key, exp: 0, completed: 0 };
          log.exp += delta;
          log.completed = Math.max(0, log.completed + completedChange);
          await t.put('dailyLog', log);
        }
        return { delta, before, after: profile.totalExp, completion: c };
      });
    },

    /** Newest-first EXP history. */
    async getLedger({ limit = 50 } = {}) {
      const all = await db.tx(['expLedger'], 'readonly', (t) => t.getAll('expLedger'));
      return { entries: all.reverse().slice(0, limit), total: all.length };
    },

    /** Re-add the ledger and repair the cached total if they disagree. Run at startup. */
    verifyIntegrity() {
      return db.tx(['expLedger', 'profile'], 'readwrite', async (t) => {
        const entries = await t.getAll('expLedger');
        const sum = entries.reduce((a, e) => a + e.amount, 0);
        const p = await t.get('profile', PROFILE_ID);
        if (!p) return { ok: true, sum };
        if (p.totalExp === sum) return { ok: true, sum };
        const stored = p.totalExp;
        p.totalExp = sum;
        await t.put('profile', p);
        return { ok: false, repaired: true, stored, sum };
      });
    },
  };
}
