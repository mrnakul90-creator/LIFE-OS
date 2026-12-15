// db.js — storage layer.
// IndexedDB is the real database. MemoryAdapter is a fallback (and is used by tests)
// with the same API. Both expose: tx(storeNames, mode, async (t) => {...}).
// Everything inside one tx() either fully saves or fully rolls back.

export const DB_NAME = 'life-os';
export const DB_VERSION = 1;

// Shape of every store. Used by MemoryAdapter and documents the schema.
export const STORE_SPECS = {
  meta: { keyPath: 'key' },
  profile: { keyPath: 'id' },
  routines: { keyPath: 'id' },
  // id = `${routineId}|${dateKey}` → one record per quest per day (blocks duplicate EXP).
  completions: { keyPath: 'id', indexes: { byDate: 'dateKey', byRoutine: 'routineId' } },
  // Append-only history of every EXP change. Source of truth for total EXP.
  expLedger: { keyPath: 'id', autoIncrement: true, indexes: { byDate: 'dateKey' } },
  dailyLog: { keyPath: 'dateKey' },
};

// Migration n upgrades the database from version n-1 to n.
// Never change a released migration — add a new numbered one instead.
const MIGRATIONS = {
  1(db) {
    for (const [name, spec] of Object.entries(STORE_SPECS)) {
      const store = db.createObjectStore(name, { keyPath: spec.keyPath, autoIncrement: !!spec.autoIncrement });
      for (const [idx, field] of Object.entries(spec.indexes || {})) store.createIndex(idx, field);
    }
  },
};

function promisify(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function openIndexedDB(name = DB_NAME, version = DB_VERSION) {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('IndexedDB is not available.'));
    let req;
    try { req = indexedDB.open(name, version); } catch (e) { return reject(e); }
    req.onupgradeneeded = (ev) => {
      for (let v = ev.oldVersion + 1; v <= version; v++) MIGRATIONS[v]?.(req.result, req.transaction);
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => db.close(); // let a newer tab upgrade
      resolve(new IDBAdapter(db));
    };
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('Database upgrade blocked. Close other Life OS tabs and reload.'));
  });
}

class IDBAdapter {
  constructor(db) {
    this.db = db;
    this.kind = 'indexeddb';
  }

  tx(stores, mode, fn) {
    return new Promise((resolve, reject) => {
      let t;
      try { t = this.db.transaction(stores, mode); } catch (e) { return reject(e); }
      const os = (s) => t.objectStore(s);
      const api = {
        get: (s, k) => promisify(os(s).get(k)),
        getAll: (s) => promisify(os(s).getAll()),
        getAllByIndex: (s, idx, v) => promisify(os(s).index(idx).getAll(v)),
        put: (s, v) => promisify(os(s).put(v)),
        add: (s, v) => promisify(os(s).add(v)),
        delete: (s, k) => promisify(os(s).delete(k)),
        clear: (s) => promisify(os(s).clear()),
      };
      let result;
      let settled = false;
      const fail = (err) => { if (!settled) { settled = true; reject(err); } };
      t.oncomplete = () => { if (!settled) { settled = true; resolve(result); } };
      t.onabort = () => fail(t.error || new Error('Transaction aborted.'));
      Promise.resolve()
        .then(() => fn(api))
        .then((r) => { result = r; }, (err) => { try { t.abort(); } catch { /* already finished */ } fail(err); });
    });
  }
}

/** In-memory database with the same API. Data is lost when the page closes. */
export class MemoryAdapter {
  constructor() {
    this.kind = 'memory';
    this.data = {};
    this.seq = {};
    for (const s of Object.keys(STORE_SPECS)) { this.data[s] = new Map(); this.seq[s] = 0; }
    this.queue = Promise.resolve();
  }

  tx(stores, mode, fn) {
    const run = async () => {
      const snapshot = {};
      for (const s of stores) snapshot[s] = { map: new Map(this.data[s]), seq: this.seq[s] };
      const clone = (v) => (v === undefined ? undefined : structuredClone(v));
      const check = (s) => { if (!stores.includes(s)) throw new Error(`Store "${s}" is not part of this transaction.`); };
      const writable = () => { if (mode !== 'readwrite') throw new Error('Read-only transaction.'); };
      const keyFor = (s, v) => {
        const spec = STORE_SPECS[s];
        let k = v[spec.keyPath];
        if (k === undefined && spec.autoIncrement) { k = ++this.seq[s]; v[spec.keyPath] = k; }
        else if (spec.autoIncrement && typeof k === 'number' && k > this.seq[s]) this.seq[s] = k;
        if (k === undefined) throw new Error(`Missing key "${spec.keyPath}" for ${s}.`);
        return k;
      };
      const values = (s) => [...this.data[s].entries()]
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([, v]) => clone(v));
      const api = {
        get: async (s, k) => { check(s); return clone(this.data[s].get(k)); },
        getAll: async (s) => { check(s); return values(s); },
        getAllByIndex: async (s, idx, v) => {
          check(s);
          const field = STORE_SPECS[s].indexes[idx];
          return values(s).filter((x) => x[field] === v);
        },
        put: async (s, v) => { check(s); writable(); v = clone(v); const k = keyFor(s, v); this.data[s].set(k, v); return k; },
        add: async (s, v) => {
          check(s); writable(); v = clone(v);
          const k = keyFor(s, v);
          if (this.data[s].has(k)) { const e = new Error('Key already exists.'); e.name = 'ConstraintError'; throw e; }
          this.data[s].set(k, v); return k;
        },
        delete: async (s, k) => { check(s); writable(); this.data[s].delete(k); },
        clear: async (s) => { check(s); writable(); this.data[s].clear(); },
      };
      try {
        return await fn(api);
      } catch (e) {
        for (const s of stores) { this.data[s] = snapshot[s].map; this.seq[s] = snapshot[s].seq; }
        throw e;
      }
    };
    // Transactions run one at a time, like IndexedDB readwrite transactions.
    const p = this.queue.then(run, run);
    this.queue = p.catch(() => {});
    return p;
  }
}
