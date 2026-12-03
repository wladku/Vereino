# Run log — #1112 open events phase 2 (public sign-up and the organiser's inbox)

- **Goal and trigger:** cezar task `19920149-892c-47fb-b213-1154867b0165` (workflow `vereino-issue`, event `issue.labeled` `cezar`), skill `om-auto-fix-issue` with the repo override. Implement phase 2 of `.ai/specs/2026-12-02-vereino-open-tournaments-external-sign-up.md` (E37-S03): REQ-OE03…REQ-OE10, REQ-OE16 (entries and links), REQ-OE17 (its routes); TEST-OE02, TEST-OE03, TEST-OE04, TEST-OE07, TEST-OE08.
- **Issue / spec / branch:** #1112 (epic #1075, spec story #1080); branch `feat/issue-1112-public-sign-up-confirmation`, stacked on phase 1 (#1111, PR #1116, branch `feat/issue-1111-open-event-setup`); worktree `/home/wkuc/vereino-cezar/.ai/cezar/worktrees/19920149-892c-47fb-b213-1154867b0165`.
- **Approvals checked before code:** the module's additive migrations pre-approved by the owner on #1075 (2026-12-02); the eight sessionless routes are listed in the spec and approved with it; deletion rules: owner decision Q-OE10 on #1080 (2026-12-03, delete not anonymise). Q-OE11 (lawyer) blocks production enablement only: the instance flag `OPEN_EVENTS_SIGNUP_PRODUCTION` keeps sign-up off on `VEREINO_ENVIRONMENT=production`.

## Steps

1. Duplicate guard at start: one run of #1112 (this one) and the phase 1 run `83e5e5f1` (#1111) created 0.1 s earlier. Phase 1 had no branch yet, so the run first stopped without claiming and commented on #1112. Told to continue, it waited for phase 1 (a background poll for its PR), then claimed #1112 (assignee, `in-progress`, 🤖 comment naming the run) on phase 1's first commit `fcf9c6a0` and fast-forwarded to the PR head `da471d1d` when #1116 opened.
2. Pure rules with 100 % unit coverage: `lib/states.ts` (DD-OE08 transitions, tabs), `lib/entries.ts` (normalised contacts, the BR-OE3 key source, birth-year check, full category, waiting numbers, freed places, R27/R28 cut-offs, event started/ended, the production flag rule, the DD-OE14 counts), `lib/fees.ts` (DD-OE10 tier claim), `lib/paths.ts`, `lib/club-jobs.ts`; `lib/club-tables.ts` lists the four new tables.
3. Entities `OpenEventEntry`, `OpenEventConfirmationLink`, `OpenEventEntryLink`, `OpenEventCategoryStats`; encryption map of the entrant's columns (team and club names plain, BR-OE9); migration `Migration20261203120740_open_events` generated offline with `yarn db:generate` (no DB reachable; a rerun reports no changes), header and `down()` added.
4. Services: token links scoped to the slug's club (`services/links.ts`, DD-OE07), entrant e-mails and organiser notices (`services/mail.ts`, `emails/templates.ts`, `notifications.ts`), the public target, waiting numbers, freed places, deletion and stats (`services/entries.ts`), reads (`services/entry-views.ts`), the operator read (`services/entrant-data.ts`); `services/directory.ts` gains `organiserUserIds` and `clubMailFacts`; the public board counts accepted entries for `full` and honours the production flag.
5. Commands (`commands/entries.ts`, `commands/shared.ts`): submit, confirm, withdraw, resend confirmation/link, accept (category row lock, re-count, `overLimit`), wait and reject (undoable), withdraw for the entrant, add by hand, cancel for event, expire-unconfirmed, daily, erase entrant. The phase 1 save refuses deleting a category with entries (409 `category_has_entries`) and switching sign-up on where the instance forbids it (422).
6. Routes: the seven sessionless routes of phase 2 and the member routes (`entries` list/add, `entries/{id}`, accept/waiting/reject/withdraw, `summary` for the Today tile); `next.config.ts` adds `no-referrer` / `no-store` for the token pages. Cancel subscriber extended; two club job workers; CLI `open_events expire-unconfirmed|daily|entrant-data`.
7. UI (two subagents with disjoint files, integrated and verified here): public form, confirmation and status pages and the "Sign up" button (P-OE1…P-OE4); organiser list, detail, decisions and add-by-hand (M-OE3), the Today tile (M-OE1), the back-office list and detail (B-OE1); the phase 1 list links to the entries.
8. Compliance pack: `retention.md` R27, R28; `ropa.md` A20; `dpia.md` D-17; `data-subject-requests.md` (entrant CLI); `legal-verification.md` Q-OE11.
9. Tests: fixtures `_fixtures/open-events.ts`; TEST-OE02, TEST-OE03, TEST-OE04, TEST-OE07; isolation inventory and seed for every new route (TEST-OE08 through `ISSUE-628-cross-club-isolation`).

## Decisions

- Unconfirmed entries of a cancelled event are left to the 24-hour rule (they cannot be confirmed: the confirmation finds the event closed and deletes the entry); open and accepted entries are cancelled and e-mailed.
- `accepted` stays withdrawable until the event starts (BR-OE8); a withdrawal of an accepted entry announces a freed place at once, the daily job repeats nothing the same day (group key per category and club day).
- The production flag cannot be switched at run time in an integration test (a start-up setting): its rule is unit-tested and the routes and the save call it.
- `GET /api/open_events/summary` is added for the Today tile (a member route; the spec's route list names only sessionless routes as complete).

## Commands and results

- `yarn db:generate` (offline) → `open_events: generated Migration20261203120740_open_events.ts`; rerun → `open_events: no changes`.
- `yarn jest src/modules/open_events/lib --coverage` → 37 tests pass, 100 % lines, branches and functions.
- `yarn verify` — first run failed at `secrets:check` (`entries.test.ts: [email]`, real-looking domains in a unit test → `.test` domains), then at `format:check` (fixed with `yarn format`), then at `test` (`Coverage for statements (99.58%) does not meet "./src/modules/open_events/lib/" threshold (100%)`: `lib/club-jobs.ts` untested → test added); resumed with `--from` each time until `test`, `test:scripts` and `build` passed; final full run at the end of the run (see the PR).
- Integration (`yarn test:integration:vereino --filter <ID>`, one id per run):
  - TEST-OE04 passed (26.5 s); TEST-OE07 passed (26.5 s); ISSUE-628 (TEST-OE08, the cross-club guard with every new route) passed (2.2 m).
  - TEST-OE02 failed first: `Test timeout of 600000ms exceeded.` — the browser part filled step 2 of the two-step form without pressing "Next"; fixed, rerun passed (13.8 s).
  - TEST-OE03 failed first: `Error: 1 e-mail(s) "Confirm your entry" to page-pl-…` — the Polish page pass sent its entry with `locale: 'pl'`, so the e-mail came in Polish; the page entries now use English e-mails (the page locale stays Polish through the cookie); rerun passed (24.8 s).

## Open problems / next steps

- Phase 3 (E37-S04): entry fees (`payments` charges, the fee on the status page and the `accepted` e-mail); phase 4 (E37-S05): start list, check-in, standings.
- The built-in information text for entrants is a draft until the lawyer answers Q-OE11; sign-up stays off in production until then.
- This PR is stacked on #1116 (phase 1): it targets that branch and should merge after it.
