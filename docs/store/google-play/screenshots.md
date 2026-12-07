# Google Play phone screenshots

The phone screenshots of the listing (Google Play spec DD-GP10, REQ-GP12, #1194). They are taken **only in the demo
club** (`demo-vereino`, [`docs/ops/demo-club.md`](../../ops/demo-club.md)), which holds fictional data only (BR-GP5), so
no real person ever appears in the store. Never take them in a real club, nor on staging with real test accounts.

- **Size:** 1080×1920 pixels (portrait, 9:16), PNG, no transparency. `yarn verify` (`store-listing:check`) refuses
  any PNG in `screenshots/` of another size.
- **Language:** Polish screenshots for the default listing; English ones (the same list, the app in English) for the
  translation. Files: `screenshots/pl-01-today.png` … and `screenshots/en-01-today.png` …
- **How:** in Chrome on a desktop, device emulation 360×640 at device pixel ratio 3 (= 1080×1920), signed in to the
  demo club as the review account; or on a phone with that resolution inside the app. No address bar, no status bar
  notifications of other apps, light theme.
- **Status:** to be taken by the owner once the demo club exists on production (owner step of #1194).

| # | File (pl / en) | Screen | Shows |
|---|---|---|---|
| 1 | `pl-01-today.png` / `en-01-today.png` | Today of the review account (guardian) | next sessions of both children, one change, a to-do |
| 2 | `pl-02-calendar.png` / `en-02-calendar.png` | Calendar | the week with sessions and a match |
| 3 | `pl-03-session.png` / `en-03-session.png` | A session | time, place, attendance report |
| 4 | `pl-04-child.png` / `en-04-child.png` | A child's card | group, attendance, fees |
| 5 | `pl-05-messages.png` / `en-05-messages.png` | Messages | a club thread with a coach's reply |
| 6 | `pl-06-fees.png` / `en-06-fees.png` | Fees | due and paid fees |
| 7 | `pl-07-attendance.png` / `en-07-attendance.png` | Attendance list (coach role) | the coach taking attendance |
| 8 | `pl-08-find-club.png` / `en-08-find-club.png` | `/find-club` | the club finder the app opens with |
