# Gap analysis: the app on `main` against the mockup and the product brief (#1541)

- **Date:** 2026-12-13. **Base:** `main` at `cf0744207`.
- **Sources:** the clickable mockup `docs/ux-concept/mockups/app.ts` (the model under D-031), `docs/ux-concept/README.md` §4, `.ai/specs/product-brief.md` (Key flows, Business rules), `.ai/specs/research/decisions/`.
- **Scope:** phone first for every role except the administrator (parent, guardian, adult member, ward, coach, coordinator, attendant, guest); the administrator panel on desktop.
- **Method:** four read-only comparisons (parent phone, staff phone, public pages, admin panel), each listing the visible elements of every mockup screen and grepping the app for them; every claim behind a filed story was re-checked in code before filing. The `om-gap-analysis` batch engine was not used: it grades requirements against the *platform* (Open Mercato) with a configured `platform` profile and interactive phase stops, and this repository has no `platform` config; the same evidence rule applies (mockup line + app file, re-checked).
- **Filter:** a story needs no migration, new module, new dependency, contract change or lawyer answer, and is not held work (D-063 operator tools, E33 VPS, Enterprise features). Everything else is an owner question below.

## Result

Most of the mockup is built: M-01, M-04–M-08, M-11–M-17, M-19 and almost every panel screen (B-01…B-33) match it. The gaps left are small.

### Filed stories (10)

| Issue | Screen | Role | Gap |
|---|---|---|---|
| #1544 | M-03 | guardian, member, ward | calendar card without cancellation reason and "declarations closed" (Today has both) |
| #1545 | M-02 | payer | Today payments row without the number of open charges |
| #1546 | M-10 | guardian | ward card without the medical certificate chip |
| #1547 | M-09 | payer | payment result without per-charge status and "Back to Today" |
| #1548 | M-23 | coordinator | no way to enter a player's medical date on the phone |
| #1549 | M-25 | coordinator | club event: no badge and no one-tap show/hide on the Events page |
| #1550 | M-18 | coach | order campaign deadline printed as a raw ISO date (bug) |
| #1551 | M-23 | coach, coordinator | group cards without category, level, league; squad header without "{n} medicals to renew" |
| #1552 | P-04 | guest | booking phone only at the bottom; no "No rates — ask by phone" |
| #1553 | P-02 | guest | participation requirements below the classes instead of a notice above them |

### Small but not filed (cap of 10; candidates for a later pass)

- P-07 event page: the "Tournament · {club}" line and "Questions: call the club, {phone}" (`app.ts:2647`, `:2650`); UI only.
- B-01 order campaigns widget: "Cash with coaches: X — settle" (`app.ts:2488`); reuses `GET /api/payments/cash-custody` behind a feature check.
- B-07 contracts table: a terms column for a management agreement (`app.ts:1490`); UI on `terms`.
- B-04 sections list: a "club logo" caption when the section inherits the logo (`app.ts:1439`).
- B-34 club events list: an "Open on the phone" header link (`app.ts:2635`).
- M-24 "My units": sessions link to the session page (`app.ts:2610`) — waits for the A05 spec (#1542), which touches the same screen.

### Questions for the owner (not stories)

1. **M-14 declaration link without place and "confirm by" deadline.** REQ-A07 (parity groups and activities spec) and D-031 §5 say a guardian sees "Confirm by …" and "deadline passed"; the link page shows neither and leaves its controls enabled after the deadline (a tap gets 409). It needs two additive response fields on `GET /api/activities/declaration-links/{token}` (the spec lists the route as unchanged). Approve the additive contract change?
2. **M-13 link request without the place:** the public session route omits the place by design (DD-17). Add it?
3. **M-09 "We have sent a confirmation by e-mail":** no e-mail goes to the payer after an online payment. Is Stripe's receipt enough, or a new notification?
4. **M-08 cash hint:** the mockup says "Cash is accepted by the treasurer"; under R07 coaches may accept cash too. Which wording?
5. **M-10 language:** the mockup applies the language on pick, the app on Save. Keep Save?
6. **P-01 facilities tile naming the booking mode** and **M-18 "{ordered} of {total} children"** and **a medical badge per group on `/club/groups`:** each needs an additive response field. Wanted?
7. **P-06 organiser's notes on one-off events:** only the internal `Activity.description` exists; may it be published, or a new field (migration)?
8. **P-07 files (rules, schedule) on a club event:** a new file kind, likely a migration, and it reverses DD-T10 "no PDF".
9. **B-07 free-text contract notes:** a new column (migration).
10. **Raw ISO dates in `club_core`** (section coordinators, contract dates): extend #1532's scope or file separately?
