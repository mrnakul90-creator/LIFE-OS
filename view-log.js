// views/log.js — EXP transaction history (every gain and deduction).

import { esc, fmt } from './ui.js';
import { formatLong } from './dates.js';

const REASONS = { complete: 'Completed', undo: 'Undone' };

export async function render(ctx) {
  const { entries, total } = await ctx.store.getLedger({ limit: ctx.state.ledgerLimit });
  const groups = [];
  for (const e of entries) {
    const last = groups[groups.length - 1];
    if (last && last.dateKey === e.dateKey) last.items.push(e);
    else groups.push({ dateKey: e.dateKey, items: [e] });
  }
  return `
    <div class="section-head first"><h2>EXP Log</h2><span class="muted small">${fmt(total)} entries</span></div>
    <p class="hint">Every EXP change is recorded here permanently. Undoing a quest adds a deduction; nothing is erased.</p>
    ${groups.length ? groups.map((g) => `
      <h3 class="group-title">${esc(formatLong(g.dateKey))}</h3>
      <div class="panel ledger">
        ${g.items.map((e) => `
          <div class="ledger-row">
            <div><div>${esc(e.routineName || 'EXP')}</div>
              <div class="muted small">${REASONS[e.reason] || esc(e.reason)} · ${new Date(e.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div></div>
            <div class="amount ${e.amount >= 0 ? 'pos' : 'neg'}">${e.amount >= 0 ? '+' : '−'}${fmt(Math.abs(e.amount))}</div>
          </div>`).join('')}
      </div>`).join('')
      : '<p class="empty">No EXP yet. Complete a quest on Home to start your log.</p>'}
    ${total > entries.length ? '<button type="button" class="btn ghost wide" data-act="more">Show more</button>' : ''}`;
}

export function bind(root, ctx) {
  root.onsubmit = null;
  root.onclick = async (e) => {
    if (!e.target.closest('[data-act=more]')) return;
    ctx.state.ledgerLimit += 100;
    await ctx.rerender();
  };
}
