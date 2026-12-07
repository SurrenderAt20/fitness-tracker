# 004 — Make the sets-done progress bar actually animate, on transform

- **Status**: DONE
- **Commit**: 5565a6f
- **Severity**: LOW
- **Category**: Performance
- **Estimated scope**: 2 files (`css/style.css`, `js/app.js`), ~15 lines
- **Depends on**: 001 (uses `--ease-out`)

## Problem

Above the Save workout button sits a thin progress bar showing how many sets
are checked off. It has a width transition:

```css
/* css/style.css:416–422 — current */
.progress-bar i {
  display: block;
  height: 100%;
  background: var(--blue);
  border-radius: 2px;
  transition: width 0.25s ease-out;
}
```

But the transition never runs. Every tap re-renders the whole Log view with
`innerHTML`, so the bar is a brand-new element each time, born at its final
width:

```js
// js/app.js:350–355 — current
  const progress = total
    ? `<div class="progress"><div class="progress-bar"><i style="width:${Math.round((checked / total) * 100)}%"></i></div>
        <span>${checked} of ${total} sets done</span></div>`
    : '';
  html += `<div class="save-bar">${progress}<button type="button" class="save" data-act="save">${saveLabel}</button></div>`;
  viewLog.innerHTML = html;
```

```js
// js/app.js:453–457 — current (checking a set re-renders everything)
    case 'check':
      ex.sets[j].done = !ex.sets[j].done;
      touch();
      renderLog();
      break;
```

So checking a set makes the bar jump. And if it did animate, it would animate
`width`, which forces layout on every frame.

## Target

The bar is rendered at its previous fill, then moved to its new fill with a
`transform: scaleX()` transition (compositor-only), 250 ms with the strong
ease-out. The bar keeps full width; only its scale changes.

```css
/* target — css/style.css */
.progress-bar i {
  display: block;
  width: 100%;
  height: 100%;
  background: var(--blue);
  transform-origin: left center;
  transition: transform 250ms var(--ease-out);
}
```

```js
// target — js/app.js, inside renderLog()
  const ratio = total ? checked / total : 0;
  const prevBar = viewLog.querySelector('.progress-bar i');
  const prevRatio = prevBar ? Number(prevBar.dataset.ratio) : ratio;
  const progress = total
    ? `<div class="progress"><div class="progress-bar"><i data-ratio="${ratio}" style="transform:scaleX(${prevRatio})"></i></div>
        <span>${checked} of ${total} sets done</span></div>`
    : '';
  html += `<div class="save-bar">${progress}<button type="button" class="save" data-act="save">${saveLabel}</button></div>`;
  viewLog.innerHTML = html;
  const bar = viewLog.querySelector('.progress-bar i');
  if (bar && prevRatio !== ratio) {
    bar.getBoundingClientRect(); // commit the old scale so the change transitions
    bar.style.transform = `scaleX(${ratio})`;
  }
```

The `border-radius: 2px` on the inner bar is dropped: scaling would distort it,
and the track (`.progress-bar`) already rounds and clips it with `overflow: hidden`.

## Repo conventions to follow

- Rendering is string templates assigned with `innerHTML` in `renderLog()`
  (`js/app.js:286–356`); keep that pattern, do not introduce a framework or keep DOM nodes alive.
- Tokens from `:root` (plan 001): `--ease-out`.
- The existing reduced-motion block (`css/style.css:696`) already sets
  `.progress-bar i { transition: none; }`; keep it, so reduced motion gets an instant change.

## Steps

1. Confirm plan 001 is applied (`grep -n "\-\-ease-out" css/style.css` shows it in `:root`).
   If not, STOP and run plan 001 first.
2. In `css/style.css`, replace the `.progress-bar i` rule at lines 416–422 with the target rule.
3. In `js/app.js`, in `renderLog()`, replace the block at lines 350–355 (shown under Problem)
   with the target block. Keep the variable names `total`, `checked`, `saveLabel` and `html`
   as they are; they are defined earlier in the same function.
4. Do not change the `'check'` handler.

## Boundaries

- Do NOT change how or when `renderLog()` is called.
- Do NOT animate the "N of M sets done" text.
- Do NOT add any other motion to the Log view.
- If a step doesn't match the code you find (drift since commit 5565a6f), STOP and report instead of improvising.

## Verification

- **Mechanical**: `grep -n "transition: width" css/style.css` returns nothing; open the page
  and confirm the browser console shows no errors.
- **Feel check**: serve the folder (`python3 -m http.server 8737`), open it in a phone-sized
  viewport, scroll to the bottom of the Log tab and check off sets one by one. Confirm:
  - the blue bar grows smoothly from its previous length each time, instead of jumping;
  - unchecking a set shrinks it smoothly the same way;
  - checking three sets quickly never makes the bar flash back to zero;
  - in DevTools → Performance, checking a set shows no layout work for the bar during the transition;
  - with `prefers-reduced-motion: reduce` emulated, the bar changes instantly.
- **Done when**: the bar animates on `transform` on every check and uncheck, and nothing else in the view changed.
