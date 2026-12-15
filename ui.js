// ui.js — small DOM helpers: escaping, toasts and modal dialogs.

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

export const fmt = (n) => Number(n || 0).toLocaleString();

export function toast(message, kind = '') {
  const box = document.getElementById('toasts');
  if (!box) return;
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.textContent = message;
  box.appendChild(el);
  while (box.children.length > 3) box.firstChild.remove();
  setTimeout(() => el.classList.add('hide'), 2200);
  setTimeout(() => el.remove(), 2600);
}

/**
 * Show a modal containing a form.
 * onSubmit(form) may return { errors: [...] } to keep it open, or anything else to close.
 * Resolves with true/that value when submitted, or null when cancelled.
 */
export function openModal({ title, html = '', submitLabel = 'Save', cancelLabel = 'Cancel', danger = false, onSubmit, onMount }) {
  return new Promise((resolve) => {
    const wrap = document.createElement('div');
    wrap.className = 'modal-backdrop';
    wrap.innerHTML = `
      <form class="modal" role="dialog" aria-modal="true" aria-label="${esc(title)}" novalidate>
        <h3>${esc(title)}</h3>
        <div class="modal-body">${html}</div>
        <div class="form-errors" role="alert"></div>
        <div class="modal-actions">
          ${cancelLabel ? `<button type="button" class="btn ghost" data-cancel>${esc(cancelLabel)}</button>` : ''}
          <button type="submit" class="btn ${danger ? 'danger' : 'primary'}">${esc(submitLabel)}</button>
        </div>
      </form>`;
    document.body.appendChild(wrap);
    const form = wrap.querySelector('form');
    const errorsEl = form.querySelector('.form-errors');

    const onKey = (e) => { if (e.key === 'Escape' && cancelLabel) close(null); };
    function close(value) {
      document.removeEventListener('keydown', onKey);
      wrap.remove();
      resolve(value);
    }
    document.addEventListener('keydown', onKey);
    wrap.addEventListener('click', (e) => {
      if ((e.target === wrap && cancelLabel) || e.target.closest('[data-cancel]')) close(null);
    });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = form.querySelector('[type=submit]');
      btn.disabled = true;
      try {
        const res = onSubmit ? await onSubmit(form) : true;
        if (res && Array.isArray(res.errors) && res.errors.length) {
          errorsEl.innerHTML = res.errors.map((x) => `<div>${esc(x)}</div>`).join('');
        } else close(res ?? true);
      } catch (err) {
        errorsEl.textContent = err.message || String(err);
      } finally {
        btn.disabled = false;
      }
    });
    onMount?.(form);
  });
}

export async function confirmBox(title, message, { confirmLabel = 'Confirm', danger = false } = {}) {
  const res = await openModal({ title, html: `<p>${esc(message)}</p>`, submitLabel: confirmLabel, danger });
  return res === true;
}
