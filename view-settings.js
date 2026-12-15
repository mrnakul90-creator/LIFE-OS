// views/settings.js — player name and honest storage status.

import { esc, fmt, toast } from './ui.js';

export const APP_VERSION = '0.1.0 (Phase 1)';

async function storageInfo() {
  const info = { persisted: null, usage: null };
  try {
    if (navigator.storage?.persisted) info.persisted = await navigator.storage.persisted();
    if (navigator.storage?.estimate) info.usage = (await navigator.storage.estimate()).usage;
  } catch { /* not supported here */ }
  return info;
}

export async function render(ctx) {
  const profile = await ctx.store.getProfile();
  const isIdb = ctx.state.storageKind === 'indexeddb';
  const info = isIdb ? await storageInfo() : {};
  return `
    <div class="section-head first"><h2>Settings</h2></div>

    <form class="panel stack" data-form="name">
      <label>Player name<input name="name" maxlength="30" value="${esc(profile.name)}" autocomplete="off"></label>
      <button class="btn primary" type="submit">Save name</button>
    </form>

    <h3 class="group-title">Data & storage</h3>
    <div class="panel stack">
      <div class="kv"><span>Where your data lives</span><b>${isIdb ? 'This phone (IndexedDB)' : 'Temporary memory only'}</b></div>
      ${isIdb ? `
        <div class="kv"><span>Protected from automatic clearing</span><b data-testid="persisted">${info.persisted === null ? 'Unknown' : info.persisted ? 'Yes' : 'Not yet'}</b></div>
        ${info.usage != null ? `<div class="kv"><span>Space used</span><b>${fmt(Math.ceil(info.usage / 1024))} KB</b></div>` : ''}
        ${info.persisted === false ? `<button type="button" class="btn ghost" data-act="persist">Ask Chrome to keep my data</button>
          <p class="hint">Chrome decides this itself. Adding the site to your Home screen usually helps.</p>` : ''}`
        : `<p class="warn">Storage is blocked here, so progress will be lost when this page closes. Open the site in normal Chrome (not incognito).</p>`}
      <p class="hint">Your data is saved only on this phone, in this browser, for this website address. It does not sync to other devices. It survives refreshes, closing Chrome and restarting the phone, but <b>clearing Chrome's site data deletes it</b>.</p>
      <p class="hint">Backup (export) and restore arrive in Phase 2.</p>
    </div>

    <h3 class="group-title">About</h3>
    <div class="panel"><div class="kv"><span>Version</span><b>${APP_VERSION}</b></div></div>`;
}

export function bind(root, ctx) {
  root.onclick = async (e) => {
    if (!e.target.closest('[data-act=persist]')) return;
    const ok = await navigator.storage?.persist?.().catch(() => false);
    toast(ok ? 'Chrome will keep your data' : 'Chrome declined for now. Try again after using the app more.', ok ? 'good' : '');
    await ctx.rerender();
  };
  root.onsubmit = async (e) => {
    if (e.target.dataset.form !== 'name') return;
    e.preventDefault();
    const res = await ctx.store.updatePlayerName(e.target.name.value);
    toast(res.ok ? 'Name saved' : res.errors[0], res.ok ? 'good' : 'bad');
    if (res.ok) await ctx.rerender();
  };
}
