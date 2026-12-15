// app.js — starts the app, owns navigation and the day-change watcher.

import { openIndexedDB, MemoryAdapter } from './db.js';
import { createStore } from './store.js';
import { dateKey, msUntilMidnight } from './dates.js';
import { toast } from './ui.js';
import * as home from './view-home.js';
import * as routines from './view-routines.js';
import * as log from './view-log.js';
import * as settings from './view-settings.js';

const VIEWS = { home, routines, log, settings };
const DEFAULT_PLAYER = 'Nakul';

const state = {
  tab: 'home',
  today: dateKey(),
  storageKind: 'indexeddb',
  ledgerLimit: 100,
};

const viewEl = document.getElementById('view');
let ctx;
let renderToken = 0;

async function render() {
  const token = ++renderToken;
  const view = VIEWS[state.tab];
  try {
    const html = await view.render(ctx);
    if (token !== renderToken) return; // a newer render started
    viewEl.innerHTML = html;
    view.bind(viewEl, ctx);
  } catch (err) {
    console.error(err);
    viewEl.innerHTML = `<p class="warn">Couldn't load this screen: ${String(err.message || err)}</p>`;
  }
  document.querySelectorAll('.tabbar [data-tab]').forEach((b) => {
    b.setAttribute('aria-current', b.dataset.tab === state.tab ? 'page' : 'false');
  });
}

function switchTab(tab) {
  if (!VIEWS[tab] || tab === state.tab) return;
  state.tab = tab;
  try { localStorage.setItem('lifeos.tab', tab); } catch { /* preferences only */ }
  window.scrollTo(0, 0);
  render();
}

// ----- Day change: quests reset at local midnight; lifetime EXP never does -----
let midnightTimer;
function checkDate() {
  const k = dateKey();
  if (k !== state.today) {
    state.today = k;
    render();
    toast('New day. Quests reset, lifetime EXP kept.');
  }
}
function scheduleMidnight() {
  clearTimeout(midnightTimer);
  midnightTimer = setTimeout(() => { checkDate(); scheduleMidnight(); }, msUntilMidnight() + 500);
}

async function boot() {
  let db;
  try {
    db = await openIndexedDB();
  } catch (err) {
    console.warn('IndexedDB unavailable, using memory:', err);
    db = new MemoryAdapter();
    state.storageKind = 'memory';
    const banner = document.getElementById('banner');
    banner.textContent = 'Storage is blocked in this browser view, so progress will not be saved. Open the site in normal Chrome.';
    banner.hidden = false;
  }
  const store = createStore(db);
  ctx = { store, state, rerender: render };

  await store.init(DEFAULT_PLAYER);
  const integrity = await store.verifyIntegrity();
  if (integrity.repaired) console.warn('Total EXP repaired from ledger', integrity);

  if (state.storageKind === 'indexeddb') navigator.storage?.persist?.().catch(() => {});

  try {
    const saved = localStorage.getItem('lifeos.tab');
    if (VIEWS[saved]) state.tab = saved;
  } catch { /* ignore */ }

  document.querySelector('.tabbar').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]');
    if (b) switchTab(b.dataset.tab);
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { checkDate(); scheduleMidnight(); } });
  window.addEventListener('focus', checkDate);
  scheduleMidnight();
  await render();
}

boot().catch((err) => {
  console.error(err);
  viewEl.innerHTML = `<p class="warn">Life OS failed to start: ${String(err.message || err)}</p>`;
});
