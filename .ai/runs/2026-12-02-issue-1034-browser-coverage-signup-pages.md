# Run — #1034 browser coverage of the sign-up confirmation, status and back-office pages

- **Trigger:** cezar run `a155712a-1ea0-4e8a-981d-f6ea9bfe6561` (`om-auto-fix-issue`, label `cezar` on #1034, 2026-12-02).
- **Issue:** #1034 (AC-J05 and the coverage criterion of `.ai/specs/implemented/2026-11-25-vereino-section-sign-up-form.md`).
- **Branch:** `test/issue-1034-browser-coverage-signup-pages`.

## Goal

Drive the public pages P-J3 (confirmation) and P-J4 (status) and the back-office pages B-J1 in a browser: confirm on
P-J3 and see the waiting number of a full group; on P-J4 see the state, withdraw through the dialog and ask for a new
link; each public page at 375 px without sideways scroll and axe clean in light and dark, in en and pl; the
administrator opens the B-J1 list and one application. Tests only; no behaviour change.

## Steps

1. Duplicate guard: no other queued or running run of #1034. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Read TEST-J02 (public form, the browser pattern), TEST-J03, TEST-J04, TEST-J05 and the two public views.
3. Extended `TEST-J03-confirmation-and-abuse.spec.ts`: per locale, a new application to the full group; the page is
   opened and reloaded (axe light/dark) without spending the link — one row stays `unconfirmed`; "Confirm" shows the
   confirmed state with waiting numbers 2 and 3; the confirmed state is scanned by switching the scheme on the rendered
   page (a reload would show the idle state again); the link used again shows "already confirmed". Renamed the local
   `page` (an `APIResponse`) to `opened`, since the test now takes Playwright's `page`.
4. Extended `TEST-J04-status-link.spec.ts`: per locale, a confirmed application; P-J4 shows `new`, the section and the
   withdraw button and never the e-mail address (axe light/dark); an unknown link shows "the link no longer works" with
   the new-link form (empty e-mail → field error; a filled one → sent); the e-mailed new link replaces the old one; the
   withdrawal dialog withdraws and the e-mail goes out. Then the administrator (signed in with `signInBrowser`) opens
   `/backend/enrolment/applications?tab=closed`, clicks the row and sees the application (axe with the platform
   baseline, light/dark).
5. Ticked AC-J05 and the coverage criterion in the spec; changelog file
   `2026-12-02-issue-1034-browser-coverage.md`.

## Decisions

- Extended TEST-J03/TEST-J04 instead of a new test id: the issue allows either, and the setup (club, section, groups,
  switches) is already there.
- Applications in the browser part keep English e-mails (the fixtures find tokens by English subjects); the page
  locale comes from the `locale` cookie, as in TEST-J02.
- PR #1045 (close-out VI) edits the same two spec lines with the gap note; whichever lands second resolves a one-line
  conflict in favour of the ticked lines.

## Commands and results

- `yarn typecheck:qa` — first failed: TEST-J03 had a local `const page` (the `APIResponse` of the confirmation
  page's GET) shadowing Playwright's `page`; renamed to `opened`, then green.
- `yarn qa-texts:check` — 0 problems; `yarn format:check` — 0 unformatted.
- `yarn test:integration:vereino --filter TEST-J04` — first run failed at `applicationIn` after `signInBrowser`
  (`expect(list.status).toBe(200)`): signing the browser in ended the administrator's API token (lesson
  `sign-in-browser-ends-the-api-token`). The lookup now runs before the sign-in; rerun: `1 passed (1.7m)`.
- `yarn test:integration:vereino --filter TEST-J03` — `1 passed (1.6m)`.
- `yarn verify` — `all 25 step(s) passed`. `yarn guard` — no blocking findings.

## Open problems / next steps

None known.
