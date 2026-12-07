# 003 — Give the number picker a drawer curve and fade its backdrop in

- **Status**: DONE
- **Commit**: 5565a6f
- **Severity**: MEDIUM
- **Category**: Easing & duration
- **Estimated scope**: 1 file (`css/style.css`), ~20 lines
- **Depends on**: 001 (uses `--ease-out` and `--ease-drawer`)

## Problem

The bottom-sheet number picker (`js/picker.js`) opens every time a weight,
rep count, body weight or set count is entered: tens of times per workout.
Its entrance uses the weak built-in `ease-out` and starts already 60% visible,
and the dark backdrop has no transition at all, so the screen goes dark in one
frame while the sheet is still moving:

```css
/* css/style.css:673–694 — current */
.sheet-backdrop {
  position: fixed;
  inset: 0;
  z-index: 20;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  background: rgb(0 0 0 / 0.6);
}
.sheet {
  width: 100%;
  max-width: 560px;
  background: var(--surface);
  border-radius: 22px 22px 0 0;
  padding: 18px 16px calc(16px + var(--safe-b));
  animation: sheet-up 0.18s ease-out;
}
@keyframes sheet-up {
  from {
    transform: translateY(24px);
    opacity: 0.6;
  }
}
```

```css
/* css/style.css:696–703 — current */
@media (prefers-reduced-motion: reduce) {
  .sheet {
    animation: none;
  }
  .progress-bar i {
    transition: none;
  }
}
```

Closing removes the element instantly (`root.remove()` in `js/picker.js:133`).
That is correct for something opened this often and stays as it is.

## Target

- Sheet: 200 ms on the iOS-like drawer curve, from 24px below and fully transparent.
  The distance stays short because the sheet is opened so often.
- Backdrop: fades from transparent to its current colour over 150 ms with the strong ease-out.
- Reduced motion: no movement, but keep a 150 ms fade on the sheet so it doesn't pop.
- Close: unchanged (instant).

```css
/* target */
.sheet-backdrop {
  /* …existing declarations unchanged… */
  background: rgb(0 0 0 / 0.6);
  animation: backdrop-in 150ms var(--ease-out);
}
@keyframes backdrop-in {
  from {
    background-color: rgb(0 0 0 / 0);
  }
}
.sheet {
  /* …existing declarations unchanged… */
  animation: sheet-up 200ms var(--ease-drawer);
}
@keyframes sheet-up {
  from {
    transform: translateY(24px);
    opacity: 0;
  }
}
@keyframes sheet-fade {
  from {
    opacity: 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .sheet {
    animation: sheet-fade 150ms var(--ease-out);
  }
  .progress-bar i {
    transition: none;
  }
}
```

Keyframes (not transitions) are correct here: the sheet is mounted fresh each
time and is never reversed mid-entrance, because closing is instant.

## Repo conventions to follow

- Plain CSS in `css/style.css`; keyframes sit directly after the rule that uses them
  (exemplar: `@keyframes sheet-up` right after `.sheet`, line 690).
- Tokens from `:root` (plan 001): `--ease-out`, `--ease-drawer`.

## Steps

1. Confirm plan 001 is applied: `grep -n "ease-drawer" css/style.css` shows the token in `:root`.
   If not, STOP and run plan 001 first.
2. In `.sheet-backdrop` (line 673), add `animation: backdrop-in 150ms var(--ease-out);` as the
   last declaration, and add the `@keyframes backdrop-in` block directly after the rule.
3. In `.sheet` (line 682), replace `animation: sheet-up 0.18s ease-out;` with
   `animation: sheet-up 200ms var(--ease-drawer);`.
4. In `@keyframes sheet-up` (line 690), change `opacity: 0.6;` to `opacity: 0;`.
   Keep `transform: translateY(24px);`.
5. Directly after `@keyframes sheet-up`, add the `@keyframes sheet-fade` block from Target.
6. In the `@media (prefers-reduced-motion: reduce)` block (line 696), replace
   `animation: none;` inside `.sheet` with `animation: sheet-fade 150ms var(--ease-out);`.
   Leave the `.progress-bar i` part unchanged (plan 004 may change it).

## Boundaries

- Do NOT add an exit animation or change `close()` in `js/picker.js`.
- Do NOT change the translate distance to `100%`: the sheet is opened tens of times per workout and must stay quick.
- Do NOT touch `.wheel`, `.wi` or the wheel scroll behaviour.
- If a step doesn't match the code you find (drift since commit 5565a6f), STOP and report instead of improvising.

## Verification

- **Mechanical**: `grep -n "0.18s\|opacity: 0.6" css/style.css` returns nothing;
  `grep -n "backdrop-in\|sheet-fade" css/style.css` shows both keyframes defined and used.
- **Feel check**: serve the folder (`python3 -m http.server 8737`), open it in a phone-sized
  viewport, tap a kg cell to open the picker. Confirm:
  - the backdrop darkens smoothly instead of in one frame;
  - the sheet arrives fast and settles softly (iOS drawer feel), with no slow start;
  - tapping Set or Cancel closes it instantly, with no exit animation;
  - opening the picker ten times in a row never feels like waiting;
  - in DevTools → Animations at 10% speed, the sheet does most of its travel in the first third;
  - with `prefers-reduced-motion: reduce` emulated (Rendering panel), the sheet fades in without moving.
- **Done when**: both entrances use the tokens, the sheet starts at opacity 0, and reduced motion keeps a fade.
