// views/home.js — player status panel + today's quests + extra quests.

import { esc, fmt, toast, openModal, confirmBox } from './ui.js';
import { DIFFICULTY, levelInfo, rankFor } from './progression.js';
import { formatLong } from './dates.js';

function questCard(q, removable = false) {
  const c = q.completion;
  const done = !!c?.rewarded;
  const target = q.target || 1;
  const count = c?.count || 0;
  const control = target > 1
    ? `<div class="counter">
         <button type="button" class="round" data-act="dec" aria-label="Decrease ${esc(q.name)}" ${count === 0 ? 'disabled' : ''}>−</button>
         <span class="count"><span><b>${count}</b>/${target}</span>${q.unit ? `<small>${esc(q.unit)}</small>` : ''}</span>
         <button type="button" class="round" data-act="inc" aria-label="Increase ${esc(q.name)}">+</button>
       </div>`
    : `<button type="button" class="check" data-act="${done ? 'undo' : 'complete'}" aria-pressed="${done}"
         aria-label="${done ? 'Completed. Tap to undo' : 'Mark complete'}: ${esc(q.name)}">${done ? '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>' : ''}</button>`;
  return `
    <article class="quest ${done ? 'done' : ''}" data-id="${esc(q.id)}">
      <div class="quest-main">
        <div class="quest-name">${esc(q.name)}</div>
        <div class="quest-meta">
          <span class="tag">${esc(q.category)}</span>
          <span>${DIFFICULTY[q.difficulty]?.label || ''}</span>
          <span class="exp">+${q.exp} EXP</span>
        </div>
        ${q.description ? `<div class="quest-desc">${esc(q.description)}</div>` : ''}
        ${target > 1 ? `<div class="mini-bar"><div style="width:${Math.min(100, (count / target) * 100)}%"></div></div>` : ''}
      </div>
      <div class="quest-actions">
        ${control}
        ${removable ? `<button type="button" class="icon-btn" data-act="remove" aria-label="Remove ${esc(q.name)}">✕</button>` : ''}
      </div>
    </article>`;
}

export async function render(ctx) {
  const { store, state } = ctx;
  const [profile, day] = await Promise.all([store.getProfile(), store.getDay(state.today)]);
  const li = levelInfo(profile.totalExp, profile.progression);
  const rk = rankFor(li.level, profile.ranks);
  const main = day.quests.filter((q) => q.category !== 'Extra');
  const extra = day.quests.filter((q) => q.category === 'Extra');
  const done = day.quests.filter((q) => q.completion?.rewarded).length;
  const pct = Math.round(li.progress * 100);

  return `
    <section class="panel status">
      <div class="status-top">
        <div>
          <div class="label">Player</div>
          <div class="player-name">${esc(profile.name)}</div>
        </div>
        <div class="rank-badge"><span class="label">Rank</span><span class="rank">${esc(rk.current.id)}</span></div>
      </div>
      <div class="level-row">
        <span class="level">LV. ${li.level}</span>
        <span class="muted">${fmt(li.expInLevel)} / ${fmt(li.expForNext)} EXP</span>
      </div>
      <div class="bar" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="Level progress"><div style="width:${pct}%"></div></div>
      <div class="stat-grid">
        <div><div class="label">Total EXP</div><div class="stat" data-testid="total-exp">${fmt(profile.totalExp)}</div></div>
        <div><div class="label">Today</div><div class="stat">${day.log.exp >= 0 ? '+' : ''}${fmt(day.log.exp)}</div></div>
        <div><div class="label">Quests</div><div class="stat">${done}/${day.quests.length}</div></div>
      </div>
      ${rk.next ? `<div class="hint">Next rank <b>${esc(rk.next.id)}</b> at LV. ${rk.next.minLevel}</div>` : ''}
    </section>

    <div class="section-head">
      <h2>Daily Quests</h2>
      <span class="muted small" data-testid="today">${esc(formatLong(state.today))}</span>
    </div>
    <div class="quest-list">
      ${main.length ? main.map((q) => questCard(q)).join('') : '<p class="empty">No routines scheduled today. Add some in Routines.</p>'}
    </div>

    <div class="section-head"><h2>Extra Quests</h2><span class="muted small">today only</span></div>
    <div class="quest-list">${extra.map((q) => questCard(q, true)).join('')}</div>
    <form class="add-extra" data-form="add-extra">
      <input name="name" maxlength="60" placeholder="Add a task…" aria-label="Extra quest name" autocomplete="off">
      <select name="difficulty" aria-label="Difficulty">
        ${Object.entries(DIFFICULTY).map(([k, d]) => `<option value="${k}" ${k === 'normal' ? 'selected' : ''}>${d.label}</option>`).join('')}
      </select>
      <button class="btn primary" type="submit">Add</button>
    </form>`;
}

async function applyProgress(ctx, id, change) {
  const { store, state } = ctx;
  const profile = await store.getProfile();
  const res = await store.updateProgress(id, state.today, change);
  if (res.delta > 0) toast(`+${res.delta} EXP`, 'good');
  else if (res.delta < 0) toast(`${res.delta} EXP`, 'bad');
  await ctx.rerender();
  if (res.delta > 0) {
    const a = levelInfo(res.before, profile.progression).level;
    const b = levelInfo(res.after, profile.progression).level;
    if (b > a) {
      const ra = rankFor(a, profile.ranks).current.id;
      const rb = rankFor(b, profile.ranks).current.id;
      await openModal({
        title: 'Level up',
        html: `<div class="levelup"><div class="label">The System</div><div class="big">LV. ${b}</div>
               ${rb !== ra ? `<div class="rankup">Rank up: <b>${esc(ra)}</b> → <b>${esc(rb)}</b></div>` : '<div class="muted">Keep going.</div>'}</div>`,
        submitLabel: 'Continue',
        cancelLabel: '',
      });
    }
  }
}

export function bind(root, ctx) {
  const busy = new Set();
  root.onclick = async (e) => {
    const btn = e.target.closest('[data-act]');
    const card = btn?.closest('.quest');
    if (!btn || !card) return;
    const id = card.dataset.id;
    if (busy.has(id)) return; // ignore taps while a save for this quest is running
    busy.add(id);
    btn.disabled = true;
    try {
      const act = btn.dataset.act;
      const name = card.querySelector('.quest-name').textContent;
      if (act === 'complete') await applyProgress(ctx, id, { set: 1 });
      else if (act === 'undo') {
        const exp = card.querySelector('.exp').textContent.replace('+', '−');
        if (await confirmBox('Undo quest?', `“${name}” will be marked not done and ${exp} will be deducted.`, { confirmLabel: 'Undo', danger: true })) {
          await applyProgress(ctx, id, { set: 0 });
        }
      } else if (act === 'inc') await applyProgress(ctx, id, { inc: 1 });
      else if (act === 'dec') await applyProgress(ctx, id, { inc: -1 });
      else if (act === 'remove') {
        if (await confirmBox('Remove extra quest?', `Remove “${name}”? Any EXP it already earned stays.`, { confirmLabel: 'Remove', danger: true })) {
          await ctx.store.setArchived(id, true);
          await ctx.rerender();
        }
      }
    } catch (err) {
      toast(err.message || 'Something went wrong.', 'bad');
    } finally {
      busy.delete(id);
      if (btn.isConnected) btn.disabled = false;
    }
  };
  root.onsubmit = async (e) => {
    if (e.target.dataset.form !== 'add-extra') return;
    e.preventDefault();
    const f = e.target;
    const name = f.name.value.trim();
    if (!name) { f.name.focus(); return; }
    const res = await ctx.store.addExtraQuest({ name, difficulty: f.difficulty.value, dateKey: ctx.state.today });
    if (!res.ok) { toast(res.errors[0], 'bad'); return; }
    toast('Extra quest added');
    await ctx.rerender();
  };
}
