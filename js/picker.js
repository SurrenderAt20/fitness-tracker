// Bottom-sheet number picker: scroll a wheel of values or type a number.
// Resolves to { value } when set (value is null if cleared) or undefined if cancelled.

const ITEM_H = 48;

const parse = (s) => {
  const t = String(s).trim().replace(',', '.');
  if (t === '' || Number.isNaN(Number(t))) return null;
  return Number(t);
};

export function openPicker({ title, unit = '', min, max, step = 1, decimals = 0, value = null, start, allowClear = false }) {
  return new Promise((resolve) => {
    const count = Math.round((max - min) / step) + 1;
    const valAt = (i) => +(min + i * step).toFixed(decimals);
    const idxOf = (v) => Math.max(0, Math.min(count - 1, Math.round((v - min) / step)));
    const show = (v) => String(Math.round(v * 100) / 100);
    const initial = value ?? start ?? min;
    const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const returnFocus = document.activeElement;

    const root = document.createElement('div');
    root.className = 'sheet-backdrop';
    root.innerHTML = `
      <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
        <h3 id="sheet-title"></h3>
        <div class="sheet-value">
          <input class="sheet-input" inputmode="${decimals ? 'decimal' : 'numeric'}" autocomplete="off" enterkeyhint="done">
          <span class="sheet-unit"></span>
        </div>
        <div class="wheel-wrap">
          <div class="wheel" tabindex="0" role="listbox"></div>
        </div>
        <p class="sheet-err" role="alert"></p>
        <div class="sheet-actions">
          <button type="button" class="ghost" data-a="cancel">Cancel</button>
          ${allowClear ? '<button type="button" class="ghost" data-a="clear">Clear</button>' : ''}
          <button type="button" class="primary" data-a="set">Set</button>
        </div>
      </div>`;

    const $ = (s) => root.querySelector(s);
    const input = $('.sheet-input');
    const wheel = $('.wheel');
    const err = $('.sheet-err');
    $('#sheet-title').textContent = title;
    $('.sheet-unit').textContent = unit;
    input.setAttribute('aria-label', `${title}${unit ? ` in ${unit}` : ''}`);
    wheel.setAttribute('aria-label', title);

    const frag = document.createDocumentFragment();
    const items = [];
    for (let i = 0; i < count; i++) {
      const el = document.createElement('div');
      el.className = 'wi';
      el.role = 'option';
      el.dataset.i = i;
      el.textContent = show(valAt(i));
      items.push(el);
      frag.append(el);
    }
    wheel.append(frag);

    let active = -1;
    let ignoreScrollUntil = 0;
    let raf = 0;

    const setActive = (i) => {
      if (active === i) return;
      if (items[active]) {
        items[active].classList.remove('on');
        items[active].setAttribute('aria-selected', 'false');
      }
      active = i;
      items[i].classList.add('on');
      items[i].setAttribute('aria-selected', 'true');
    };
    const jumpTo = (i, smooth) => {
      wheel.scrollTo({ top: i * ITEM_H, behavior: smooth && !reduceMotion ? 'smooth' : 'auto' });
    };

    wheel.addEventListener('scroll', () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const i = Math.max(0, Math.min(count - 1, Math.round(wheel.scrollTop / ITEM_H)));
        setActive(i);
        if (performance.now() > ignoreScrollUntil) {
          input.value = show(valAt(i));
          err.textContent = '';
        }
      });
    });

    wheel.addEventListener('click', (e) => {
      const it = e.target.closest('.wi');
      if (it) jumpTo(+it.dataset.i, true);
    });

    wheel.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        jumpTo(Math.max(0, Math.min(count - 1, active + (e.key === 'ArrowDown' ? 1 : -1))), false);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        commit();
      }
    });

    input.addEventListener('input', () => {
      err.textContent = '';
      const v = parse(input.value);
      if (v == null) return;
      ignoreScrollUntil = performance.now() + 300;
      const i = idxOf(v);
      setActive(i);
      jumpTo(i, false);
    });
    input.addEventListener('focus', () => input.select());
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        commit();
      }
    });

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

    function commit() {
      const raw = input.value.trim();
      if (raw === '' && allowClear) return close({ value: null });
      const v = parse(raw);
      if (v == null) {
        err.textContent = 'Type a number, or pick one from the list.';
        return;
      }
      if (v < min || v > max) {
        err.textContent = `Pick a number from ${show(min)} to ${show(max)}.`;
        return;
      }
      close({ value: decimals ? Math.round(v * 100) / 100 : Math.round(v) });
    }

    root.addEventListener('click', (e) => {
      if (e.target === root) return close(undefined);
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (a === 'cancel') close(undefined);
      else if (a === 'clear') close({ value: null });
      else if (a === 'set') commit();
    });
    document.addEventListener('keydown', onKey);

    document.body.classList.add('sheet-open');
    document.body.append(root);
    input.value = show(initial);
    ignoreScrollUntil = performance.now() + 400;
    const i0 = idxOf(initial);
    setActive(i0);
    requestAnimationFrame(() => {
      jumpTo(i0, false);
      wheel.focus({ preventScroll: true });
    });
  });
}
