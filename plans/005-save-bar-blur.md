# 005 — Check the blurred Save bar for scroll stutter on a real phone

- **Status**: TODO (needs a person with a phone for step 1)
- **Commit**: 5565a6f
- **Severity**: LOW
- **Category**: Performance
- **Estimated scope**: 1 file (`css/style.css`), 3 lines, only if step 1 finds a problem

## Problem

The Save workout bar sticks to the bottom of the screen while the long list
of exercises scrolls under it, and it blurs what is behind it:

```css
/* css/style.css:391–400 — current */
.save-bar {
  position: sticky;
  bottom: calc(var(--nav-h) + var(--safe-b) + 8px);
  margin: 30px -6px 0;
  padding: 10px 12px 12px;
  background: rgb(15 18 22 / 0.92);
  border-radius: 20px;
  -webkit-backdrop-filter: blur(12px);
  backdrop-filter: blur(12px);
}
```

A backdrop blur on a sticky element has to be recomputed on every scroll
frame. On newer iPhones this is usually fine; on older ones it can make the
Log tab stutter while scrolling. This cannot be judged from the code alone,
so the plan starts with a check on a real device.

## Target

- If scrolling is smooth on a real phone: no change. Mark this plan WONTFIX.
- If scrolling stutters: drop the blur and make the background nearly opaque,
  which looks almost the same over the dark page:

```css
/* target — only if step 1 finds stutter */
.save-bar {
  position: sticky;
  bottom: calc(var(--nav-h) + var(--safe-b) + 8px);
  margin: 30px -6px 0;
  padding: 10px 12px 12px;
  background: rgb(15 18 22 / 0.97);
  border-radius: 20px;
}
```

## Repo conventions to follow

- Colours are written as `rgb(r g b / a)` with the page colour `#0f1216` = `rgb(15 18 22)`,
  as in the current `.save-bar` background.

## Steps

1. A person opens https://surrenderat20.github.io/fitness-tracker/ on the oldest phone
   either of you uses, goes to the Log tab on Upper One (6 exercises), and scrolls the
   list quickly up and down for ten seconds. Note whether it stutters compared with the
   History tab, which has no blurred bar.
2. If it is smooth: set **Status** to `WONTFIX (smooth on <phone model>)` and stop.
3. If it stutters: in `css/style.css`, in `.save-bar` (line 391), change
   `background: rgb(15 18 22 / 0.92);` to `background: rgb(15 18 22 / 0.97);` and delete the two lines
   `-webkit-backdrop-filter: blur(12px);` and `backdrop-filter: blur(12px);`.

## Boundaries

- Do NOT make the bar non-sticky or move it.
- Do NOT change `.progress`, `.save` or anything else in the bar.
- If a step doesn't match the code you find (drift since commit 5565a6f), STOP and report instead of improvising.

## Verification

- **Mechanical**: after step 3, `grep -n "backdrop-filter" css/style.css` returns nothing.
- **Feel check**: repeat step 1 on the same phone and confirm scrolling the Log tab is now as
  smooth as the History tab, and that the exercise rows passing under the bar are still hidden
  cleanly behind it.
- **Done when**: the plan is marked WONTFIX after a smooth check, or the blur is gone and the same phone scrolls smoothly.
