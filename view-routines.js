// views/routines.js — custom routine builder: create, edit, archive, restore, delete.

import { esc, toast, openModal, confirmBox } from './ui.js';
import { DIFFICULTY } from './progression.js';
import { CATEGORIES } from './store.js';
import { WEEKDAYS, describeSchedule } from './dates.js';

function routineRow(r) {
  return `
    <article class="routine" data-id="${esc(r.id)}">
      <div class="quest-main">
        <div class="quest-name">${esc(r.name)}</div>
        <div class="quest-meta">
          <span class="tag">${esc(r.category)}</span>
          <span>${esc(describeSchedule(r.schedule))}</span>
          <span>${DIFFICULTY[r.difficulty]?.label || ''}</span>
          <span class="exp">+${r.exp} EXP</span>
          ${r.target > 1 ? `<span>Goal ${r.target}${r.unit ? ' ' + esc(r.unit) : ''}</span>` : ''}
        </div>
      </div>
      <div class="row-actions">
        ${r.archived
          ? `<button type="button" class="btn small ghost" data-act="restore">Restore</button>
             <button type="button" class="btn small danger-ghost" data-act="delete">Delete</button>`
          : `<button type="button" class="btn small ghost" data-act="edit">Edit</button>
             <button type="button" class="btn small ghost" data-act="archive">Archive</button>`}
      </div>
    </article>`;
}

export async function render(ctx) {
  const all = await ctx.store.listRoutines();
  const active = all.filter((r) => !r.archived && !(r.category === 'Extra' && r.schedule.type === 'once'));
  const archived = all.filter((r) => r.archived);
  const groups = CATEGORIES.map((c) => [c, active.filter((r) => r.category === c)]).filter(([, l]) => l.length);
  return `
    <div class="section-head first">
      <h2>Routines</h2>
      <button type="button" class="btn primary" data-act="new">+ New</button>
    </div>
    <p class="hint">Routines become your quests on the days you schedule them. One-time extra quests are managed from Home.</p>
    ${groups.length ? groups.map(([c, list]) => `
      <h3 class="group-title">${esc(c)}</h3>
      <div class="quest-list">${list.map(routineRow).join('')}</div>`).join('')
      : '<p class="empty">No active routines. Tap “+ New” to create one.</p>'}
    ${archived.length ? `
      <details class="archived">
        <summary>Archived (${archived.length})</summary>
        <p class="hint">Archived routines don't appear as quests. Deleting one keeps its EXP history.</p>
        <div class="quest-list">${archived.map(routineRow).join('')}</div>
      </details>` : ''}`;
}

function formHtml(r) {
  const s = r.schedule || { type: 'daily' };
  const days = s.type === 'days' ? s.days : [1, 2, 3, 4, 5];
  return `
    <label>Name<input name="name" maxlength="60" value="${esc(r.name || '')}" required></label>
    <label>Description <span class="muted">(optional)</span><textarea name="description" maxlength="300" rows="2">${esc(r.description || '')}</textarea></label>
    <div class="two">
      <label>Category<select name="category">${CATEGORIES.map((c) => `<option ${c === (r.category || 'Study') ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
      <label>Difficulty<select name="difficulty">${Object.entries(DIFFICULTY).map(([k, d]) => `<option value="${k}" ${k === (r.difficulty || 'normal') ? 'selected' : ''}>${d.label}</option>`).join('')}</select></label>
    </div>
    <div class="two">
      <label>EXP reward<input name="exp" type="number" inputmode="numeric" min="0" max="1000" step="1" value="${r.exp ?? 20}"></label>
      <label>Daily goal<input name="target" type="number" inputmode="numeric" min="1" max="100" step="1" value="${r.target || 1}"></label>
    </div>
    <label class="unit-field" ${(r.target || 1) > 1 ? '' : 'hidden'}>Unit <span class="muted">(e.g. glasses, pages)</span><input name="unit" maxlength="20" value="${esc(r.unit || '')}"></label>
    <p class="hint">Daily goal 1 = a simple checkbox. More than 1 = a counter (EXP is given when the goal is reached).</p>
    <fieldset>
      <legend>Schedule</legend>
      <div class="seg">
        <label><input type="radio" name="stype" value="daily" ${s.type === 'daily' ? 'checked' : ''}>Every day</label>
        <label><input type="radio" name="stype" value="days" ${s.type === 'days' ? 'checked' : ''}>Some days</label>
        <label><input type="radio" name="stype" value="once" ${s.type === 'once' ? 'checked' : ''}>One time</label>
      </div>
      <div class="days" ${s.type === 'days' ? '' : 'hidden'}>
        ${WEEKDAYS.map((d, i) => `<label class="day"><input type="checkbox" name="days" value="${i}" ${days.includes(i) ? 'checked' : ''}><span>${d}</span></label>`).join('')}
      </div>
      <label class="once" ${s.type === 'once' ? '' : 'hidden'}>Date<input type="date" name="date" value="${esc(s.type === 'once' ? s.date : '')}"></label>
    </fieldset>`;
}

async function editRoutine(ctx, existing) {
  const r = existing || {};
  await openModal({
    title: existing ? 'Edit routine' : 'New routine',
    html: formHtml(r),
    submitLabel: 'Save',
    onMount(form) {
      const sync = () => {
        const type = form.querySelector('[name=stype]:checked')?.value;
        form.querySelector('.days').hidden = type !== 'days';
        form.querySelector('.once').hidden = type !== 'once';
        form.querySelector('.unit-field').hidden = Number(form.target.value) <= 1;
      };
      form.addEventListener('change', (e) => {
        if (e.target.name === 'difficulty') form.exp.value = DIFFICULTY[e.target.value].exp;
        sync();
      });
      form.target.addEventListener('input', sync);
      if (!form.date.value) form.date.value = ctx.state.today;
    },
    async onSubmit(form) {
      const type = form.querySelector('[name=stype]:checked')?.value;
      const res = await ctx.store.saveRoutine({
        id: existing?.id,
        name: form.name.value,
        description: form.description.value,
        category: form.category.value,
        difficulty: form.difficulty.value,
        exp: form.exp.value === '' ? NaN : Number(form.exp.value),
        target: Number(form.target.value),
        unit: form.unit.value,
        schedule: {
          type,
          days: [...form.querySelectorAll('[name=days]:checked')].map((x) => Number(x.value)),
          date: form.date.value,
        },
      });
      if (!res.ok) return res;
      toast(existing ? 'Routine updated' : 'Routine created', 'good');
      return true;
    },
  });
  await ctx.rerender();
}

export function bind(root, ctx) {
  root.onsubmit = null;
  root.onclick = async (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const act = btn.dataset.act;
    try {
      if (act === 'new') return await editRoutine(ctx, null);
      const id = btn.closest('.routine')?.dataset.id;
      const r = (await ctx.store.listRoutines()).find((x) => x.id === id);
      if (!r) return;
      if (act === 'edit') await editRoutine(ctx, r);
      else if (act === 'archive') {
        if (await confirmBox('Archive routine?', `“${r.name}” will stop appearing as a quest. Your EXP and history are kept. You can restore it anytime.`, { confirmLabel: 'Archive' })) {
          await ctx.store.setArchived(id, true);
          await ctx.rerender();
        }
      } else if (act === 'restore') {
        await ctx.store.setArchived(id, false);
        toast('Routine restored', 'good');
        await ctx.rerender();
      } else if (act === 'delete') {
        if (await confirmBox('Delete permanently?', `Delete “${r.name}”? This can't be undone. EXP you earned from it stays in your total and history.`, { confirmLabel: 'Delete', danger: true })) {
          await ctx.store.deleteRoutine(id);
          await ctx.rerender();
        }
      }
    } catch (err) {
      toast(err.message || 'Something went wrong.', 'bad');
    }
  };
}
