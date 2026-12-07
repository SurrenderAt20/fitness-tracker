# 001 — Add shared motion tokens and use them on the toast

- **Status**: DONE
- **Commit**: 5565a6f
- **Severity**: LOW
- **Category**: Cohesion & tokens
- **Estimated scope**: 1 file (`css/style.css`), ~10 lines

## Problem

The app has no motion tokens. Every duration and curve is typed by hand, each
one different, and all of them use the weak built-in CSS curves:

```css
/* css/style.css:688 — current (picker sheet) */
animation: sheet-up 0.18s ease-out;
```

```css
/* css/style.css:421 — current (progress bar) */
transition: width 0.25s ease-out;
```

```css
/* css/style.css:826 — current (toast) */
transition: opacity 0.2s, transform 0.2s;
```

Plans 002, 003 and 004 need shared curves. This plan adds them once, so the
other plans reference tokens instead of retyping values.

## Target

Three new custom properties in `:root`, and the toast using them:

```css
/* target — added to :root in css/style.css */
--ease-out: cubic-bezier(0.23, 1, 0.32, 1); /* strong ease-out for UI */
--ease-drawer: cubic-bezier(0.32, 0.72, 0, 1); /* iOS-like drawer curve */
--dur-press: 160ms; /* press feedback */
```

```css
/* target — css/style.css .toast */
transition: opacity 200ms var(--ease-out), transform 200ms var(--ease-out);
```

## Repo conventions to follow

- All design tokens live in the single `:root` block at the top of
  `css/style.css` (lines 3–20), grouped by kind with a blank line between
  groups. Exemplar: the font group `--cond`, `--sans` at lines 15–16.
- Values are lowercase, properties use kebab-case, no comments on the colour
  tokens. A short trailing comment on each motion token is fine.

## Steps

1. In `css/style.css`, inside `:root`, after the line `--safe-b: env(safe-area-inset-bottom, 0px);`
   (line 18) and before `color-scheme: dark;`, insert a blank line and then:

   ```css
     --ease-out: cubic-bezier(0.23, 1, 0.32, 1); /* strong ease-out for UI */
     --ease-drawer: cubic-bezier(0.32, 0.72, 0, 1); /* iOS-like drawer curve */
     --dur-press: 160ms; /* press feedback */
   ```

2. In `css/style.css`, in the `.toast` rule (around line 811), replace

   ```css
     transition: opacity 0.2s, transform 0.2s;
   ```

   with

   ```css
     transition: opacity 200ms var(--ease-out), transform 200ms var(--ease-out);
   ```

## Boundaries

- Do NOT change the sheet animation or the progress bar here; plans 003 and 004 do that.
- Do NOT touch any `.js` file or `index.html`.
- Do NOT add new dependencies.
- If a step doesn't match the code you find (drift since commit 5565a6f), STOP and report instead of improvising.

## Verification

- **Mechanical**: there is no build step. Run `grep -n "ease-out\|ease-drawer\|dur-press" css/style.css`
  and confirm the three tokens are defined once in `:root` and the toast uses `var(--ease-out)`.
- **Feel check**: serve the folder (`python3 -m http.server 8737`), open http://127.0.0.1:8737,
  save a workout so a toast appears, and confirm:
  - the toast rises the last 8px and fades in quickly, without a slow start;
  - in DevTools → Animations at 10% speed, the toast's motion is front-loaded (most of the travel happens early).
- **Done when**: the three tokens exist in `:root`, and `.toast` no longer uses a bare `0.2s`.
