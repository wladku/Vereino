# Run: #1552 — P-04 place calendar: booking phone in the header, "No rates — ask by phone"

- **Trigger:** cezar `vereino-issue` run `3bd32fb6-2f7c-4f85-8dea-437297bba981` (issue labelled `cezar`), skill `om-auto-fix-issue`.
- **Issue:** #1552 (feature, priority-medium, risk-low). No spec needed (mockup, D-031; README P-04).
- **Branch:** `feat/issue-1552-place-calendar-booking-phone`.

## Steps

1. Duplicate guard: only this run for #1552. Claimed the issue (assignee, `in-progress`, `🤖` claim comment).
2. Compared `PublicScheduleView.tsx` with the mockup (`docs/ux-concept/mockups/app.ts` `screenPublicPlace`, keys
   `p.screenPublicPlace.bookings*`, `p.screenPublicPlace.noRates`).
3. Implementation:
   - header: a `public-place-phone` line "Bookings by phone: <tel: link>" under the request mode line, when
     `page.phone` is set;
   - the bottom "Phone" block (`public-block-phone`) is removed — the header now carries the number, the mockup has
     no second copy; its key `facilities.public.phone.title` is removed from `en`/`pl`;
   - the rates block always renders; with no rates it shows `public-rates-empty` "No rates — ask by phone.";
   - new keys `facilities.public.schedule.bookingPhone`, `facilities.public.rates.empty` (en + pl).
4. TEST-028 (the public schedule integration test): asserts the header phone (text, `tel:` href, in the viewport at
   375 px before scrolling), no empty-rates line on the pitch with rates, and on the hall made public (no rates) the
   rates heading plus the empty line. The `publicPitch` fixture now returns the hall's id (`hall`).

## Decisions

- Kept the existing request-mode line ("Online requests" / "Booking by phone", testid `public-place-requests`)
  unchanged and added the phone as its own line, rather than merging both into the mockup's single sentence: older
  tests assert that line's text, and the two keys the issue scopes cover the change.
- Dropped the bottom phone block instead of showing the number twice; only TEST-028 asserted it.

## Commands and results

- `yarn test:integration:vereino --filter TEST-028` — `1 passed (3.0m)` (axe light/dark, 375 px, console without
  errors are part of the test).
- `yarn verify` — first run failed at `format:check` (`TEST-028-public-schedule.spec.ts is not formatted`); after
  `yarn format`, `yarn verify --from format:check` — `all 21 step(s) passed` (earlier steps passed in the first run).
- `yarn guard` — `No blocking findings.`
- No screenshots attached: the integration test drives the page at 375 px in the browser and asserts the result.

## Open problems / next steps

None known.
