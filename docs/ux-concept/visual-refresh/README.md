# Visual refresh of the app: clickable proposal

**Date:** 2026-12-28 · **Status:** proposal for discussion, nothing here is decided

Open [`index.html`](index.html) in a browser. It works offline. The list at the top opens each of the 21 screens, and the buttons and links inside the screens work too. The texts are in Polish. All clubs, people, addresses and amounts are fictional.

The [current mockups](../mockups/index.html) stay the reference for behaviour. This proposal is about the look.

## What changes

- **The club's colour fills the top of every screen**, with a line drawing that fits the activity: pitch markings for a football club, building bricks for robotics classes. Focus rings and selected options use the same colour.
- **Today** opens with the next session: its name, time, place and child.
- **What waits for the guardian's decision is yellow.** After the decision the card turns white, with a green or a red bar.
- **Every child has a colour**, used in the calendar and next to the sessions.
- **The calendar** has more space between the days, and a click on a date shows that day alone.
- **Typefaces** are those of vereino.org: Manrope for headings and buttons, Roboto for text. The app uses system fonts today.

## New ideas, not in the app today

- A summary of the last class for guardians, written by the instructor.
- An instructor's day grouped by venue, with the time to get to the next one.
- A drawing for each preschool group.

## Not shown

- Closing a session after the attendance list, partial cash payments, receipt numbers, and a name printed on a kit item.
- The coach's Calendar, Messages and More tabs, the tabs of the classes screens, and the pages behind the side menu of the admin dashboard.
- Dark theme, the English version, and the loading, empty and error states.

## Files

| Path | What it is |
|---|---|
| `index.html` | the built mockup, generated: do not edit it |
| `screens/*.html` | one file per screen: a template and its data |
| `runtime.js` | the small template runtime, without dependencies |
| `shell.html`, `build.mjs` | the page around the screens and the build |
| `fonts/` | Manrope and Roboto, SIL Open Font License 1.1 (licence texts in the folder) |

After a change in any of them, run `node docs/ux-concept/visual-refresh/build.mjs`.
