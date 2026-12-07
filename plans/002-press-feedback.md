# 002 — Give every tappable control the same timed press feedback

- **Status**: DONE
- **Commit**: 5565a6f
- **Severity**: MEDIUM
- **Category**: Physicality & origin
- **Estimated scope**: 1 file (`css/style.css`), ~20 lines
- **Depends on**: 001 (uses `--ease-out` and `--dur-press`)

## Problem

This is a phone app used mid-workout. The browser's own tap highlight is
switched off:

```css
/* css/style.css:36 — current */
-webkit-tap-highlight-color: transparent;
```

So any control without its own `:active` style gives no feedback at all when
touched. Only four controls have one, and it snaps with no transition:

```css
/* css/style.css:347–352 — current */
.cell:active,
.bw-row:active,
.seg:active,
.check:active {
  transform: scale(0.97);
}
```

The most important buttons have nothing: Save workout (`.save`, line 423), the
picker's Set and Cancel (`.sheet-actions button`, line 793), the person switch
(`.who button`, line 72), the bottom tabs (`.tabs button`, line 650), the
number-of-sets pill (`.pill`, line 359), and the text buttons
(`.link`, line 368, and `.weighin`, line 129). Tapping Save feels dead until
the network answers.

## Target

One shared press rule: the same subtle scale on every tappable control, eased
in over 160 ms with the strong ease-out, and never on a disabled button.

```css
/* target — replaces css/style.css:347–352 */
.cell,
.bw-row,
.seg,
.check,
.save,
.pill,
.link,
.weighin,
.who button,
.tabs button,
.sheet-actions button {
  transition: transform var(--dur-press) var(--ease-out);
}
.cell:active,
.bw-row:active,
.seg:active,
.check:active,
.save:not(:disabled):active,
.pill:active,
.link:active,
.weighin:active,
.who button:active,
.tabs button:active,
.sheet-actions button:active {
  transform: scale(0.97);
}
```

Scale stays at `0.97`. Do not go below `0.95`.

## Repo conventions to follow

- Plain CSS, one file. Grouped selectors, one per line, as in the current
  `.cell:active, …` rule at `css/style.css:347`.
- Tokens come from `:root` (added by plan 001): `--ease-out`, `--dur-press`.

## Steps

1. Confirm plan 001 is applied: `grep -n "dur-press" css/style.css` shows the
   token in `:root`. If not, STOP and run plan 001 first.
2. In `css/style.css`, replace the whole rule at lines 347–352 (shown under
   Problem) with the two rules shown under Target, in that order.
3. Leave `-webkit-tap-highlight-color: transparent;` (line 36) as it is: the
   new press scale replaces the grey tap flash.

## Boundaries

- Do NOT add a press scale to `.wi` (wheel items in `js/picker.js`), `.xs-head`, `.h-head`
  or the date label: they scroll or expand, and a scale there fights the scroll.
- Do NOT add `transition` for `background`, `color` or `box-shadow`; only `transform`.
- Do NOT touch any `.js` file or `index.html`.
- Do NOT add a `prefers-reduced-motion` override: a 3% press scale is not position movement and stays.
- If a step doesn't match the code you find (drift since commit 5565a6f), STOP and report instead of improvising.

## Verification

- **Mechanical**: `grep -n "scale(0.97)" css/style.css` returns exactly one line, and
  `grep -n "transition: transform var(--dur-press)" css/style.css` returns exactly one line.
- **Feel check**: serve the folder (`python3 -m http.server 8737`), open it in a phone-sized
  viewport (or a real phone), and press and hold each of: Save workout, a set's kg cell, a set
  number circle, the "3 sets" pill, Skip today, Lasse/Audrius, the Log/History/Stats tabs, and
  the picker's Set and Cancel. Confirm:
  - every one shrinks slightly while held and returns when released;
  - the shrink eases in (not an instant jump), but is fast enough that a quick tap still shows it;
  - a disabled Save button (while saving) does not shrink;
  - in DevTools → Animations at 10% speed, the press curve starts fast and settles.
- **Done when**: all eleven control types above show the same press feedback, and nothing else changed.
