// Bottom sheet with a list to pick one from, in the same look as the number picker.
// openChoice({ title, filter, groups: [{ label, options: [{ value, label, sub, current }] }] })
// filter: true puts a row of buttons on top, one per group, to show only that group.
// resolves to the picked value, or undefined when cancelled.

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function openChoice({ title, groups, filter = false }) {
  groups = groups.filter((g) => g.options.length);
  return new Promise((resolve) => {
    const returnFocus = document.activeElement;
    const root = document.createElement('div');
    root.className = 'sheet-backdrop';
    root.innerHTML = `
      <div class="sheet choice" role="dialog" aria-modal="true" aria-labelledby="choice-title">
        <h3 id="choice-title">${esc(title)}</h3>
        ${
          filter
            ? `<div class="choice-filter" role="group" aria-label="Show">${['All', ...groups.map((g) => g.label)]
                .map((l, k) => `<button type="button" data-g="${k - 1}" aria-pressed="${k === 0}">${esc(l)}</button>`)
                .join('')}</div>`
            : ''
        }
        <div class="choice-list">${groups
          .map(
            (g, k) => `<section data-group="${k}"><p class="choice-group">${esc(g.label)}</p>${g.options
              .map(
                (o) => `<button type="button" class="choice-item${o.current ? ' current' : ''}" data-v="${esc(o.value)}"${
                  o.current ? ' aria-current="true"' : ''
                }><span>${esc(o.label)}</span>${o.sub ? `<small>${esc(o.sub)}</small>` : ''}</button>`
              )
              .join('')}</section>`
          )
          .join('')}</div>
        <div class="sheet-actions"><button type="button" class="ghost" data-a="cancel">Cancel</button></div>
      </div>`;

    const onKey = (e) => {
      if (e.key === 'Escape') close(undefined);
    };
    function close(result) {
      document.removeEventListener('keydown', onKey);
      document.body.classList.remove('sheet-open');
      root.remove();
      if (returnFocus && document.contains(returnFocus)) returnFocus.focus({ preventScroll: true });
      resolve(result);
    }
    root.addEventListener('click', (e) => {
      if (e.target === root || e.target.closest('[data-a="cancel"]')) return close(undefined);
      const chip = e.target.closest('[data-g]');
      if (chip) {
        const g = chip.dataset.g;
        for (const c of root.querySelectorAll('[data-g]')) c.setAttribute('aria-pressed', String(c === chip));
        for (const s of root.querySelectorAll('[data-group]')) s.hidden = g !== '-1' && s.dataset.group !== g;
        root.querySelector('.choice-list').scrollTop = 0;
        chip.scrollIntoView({ block: 'nearest', inline: 'center' });
        return;
      }
      const item = e.target.closest('.choice-item');
      if (item) close(item.dataset.v);
    });
    document.addEventListener('keydown', onKey);
    document.body.classList.add('sheet-open');
    document.body.append(root);
    (root.querySelector('.choice-item.current') ?? root.querySelector('.choice-item'))?.focus({ preventScroll: true });
    root.querySelector('.choice-item.current')?.scrollIntoView({ block: 'center' });
  });
}
