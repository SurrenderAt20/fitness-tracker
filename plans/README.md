# Animation plans

Written by the `improve-animations` audit on commit `5565a6f`. Each plan is
self-contained and can be handed to any agent. Plans 001–004 are applied; 005 waits for a check on a real phone.

| # | Plan | Severity | Status |
| --- | --- | --- | --- |
| 001 | [Add shared motion tokens and use them on the toast](001-motion-tokens.md) | LOW | DONE |
| 002 | [Give every tappable control the same timed press feedback](002-press-feedback.md) | MEDIUM | DONE |
| 003 | [Give the number picker a drawer curve and fade its backdrop in](003-picker-sheet-entrance.md) | MEDIUM | DONE |
| 004 | [Make the sets-done progress bar actually animate, on transform](004-progress-bar.md) | LOW | DONE |
| 005 | [Check the blurred Save bar for scroll stutter on a real phone](005-save-bar-blur.md) | LOW | TODO (needs a phone) |

## Order

1. **001** first: it adds the `--ease-out`, `--ease-drawer` and `--dur-press` tokens.
2. **002**, **003** and **004** next, in any order. Each depends only on 001.
   002 and 003 both edit `css/style.css` but different rules; 004 also edits `js/app.js`.
3. **005** whenever someone can test on a real phone. It is independent.

After applying plans, run `sh scripts/bump-version.sh` before committing so phones load the new files.

## Missed opportunities from the audit (built afterwards, together with per-exercise rings and tab and day transitions)

- A small pop (from `scale(0.94)` and `opacity: 0` to full size, 200 ms `cubic-bezier(0.23, 1, 0.32, 1)`) when a "New best" chip first appears, only on first appearance.
- A distinct "week complete" moment: the five week segments filling in order with a 40–60 ms stagger.
- A short height and opacity transition when rows expand in History and Stats.
