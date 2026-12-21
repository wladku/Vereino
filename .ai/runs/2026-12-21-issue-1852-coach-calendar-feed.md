# Run: personal calendar feed, phase 2 — the coach's groups (E56-S03 #1852)

- **Trigger:** cezar run `a6996a93` (`/om-auto-fix-issue 1852`), the issue labelled `cezar` by the owner.
- **Spec:** `.ai/specs/2026-12-19-vereino-calendar-subscription-feed.md`, phase 2 (status line unchanged: the spec is
  implemented only when the staging exit gates of both phases, TEST-CF08, are recorded).
- **Branch:** `feat/issue-1852-coach-groups-calendar-feed`.
- **Approvals:** owner comment on #1771 (2026-12-20): Q-CF10…Q-CF12 and the defaults of Q-CF01…Q-CF09 and Q-CF13. No
  migration and no new route in this phase; L-CF1 and L-CF2 gate only the production switch-on.

## Goal

Build phase 2 exactly as the spec lists it: the `coach` perspective in the validator, the feed read through
`staffCalendar` in feed mode with the `activities.coach` check on every read, the option in the profile widget and its
texts; tests TEST-CF10, the coach part of TEST-CF09 and the unit additions.

## Steps

1. Duplicate guard: only this run was queued or running for #1852; no open PR referenced it. Claimed the issue
   (assignee, `in-progress`, claim comment).
2. `lib/calendar-feed.ts`: `coach` accepted (`CALENDAR_FEED_PHASE_PERSPECTIVES` = all three), the feature constant
   `CALENDAR_FEED_COACH_FEATURE`, `usablePerspectives` (the form drops `coach` once the member lost the feature); unit
   tests at 100 %.
3. `services/calendar.ts`: `staffCalendar` takes `StaffCalendarOptions`; in feed mode it reads neither declarations nor
   rosters and returns entries without `summary`. The page's `readCalendar`/`readCalendarItem` keep their behaviour.
4. `services/calendar-feeds.ts`: `holdsCoachFeature` (rbac, the club's scope); `available.coach` in the state; the feed
   read adds the coach entries only while the holder holds `activities.coach` (checked on every read), merged with the
   own and ward entries so a session appears once.
5. `commands/calendar-feeds.ts`: create and update refuse `coach` without the feature (403 `scope_denied`, after the
   422 of an empty or unknown list). Reissue keeps the stored perspectives; the read applies the check.
6. Profile section: "Sessions of the groups I coach" with a hint, shown only with `available.coach`, never ticked by
   default; a stored `coach` the member can no longer use is dropped from the form. Texts in en/pl with the vocabulary
   variants `__instruction` and `__classes` (the glossary check requires them for an English "coach"); the section
   uses `useVocabularyT`.
7. OpenAPI texts of `/api/activities/calendar-feed`; validator comment.
8. Tests: TEST-CF10 (new), the coach part of TEST-CF09 (a second test in the same file; the guardian part also asserts
   that the coach option is absent), TEST-CF04 (a guardian's `coach` is now 403, an unknown perspective 422).
9. Docs: ropa A24 (coaches as holders, the coached and substituted sessions), `docs/ops/calendar-feeds.md` (grants rule
   and the phase 2 staging check), `legal-verification.md` L-CF row; spec changelog entry.

10. PR #1855 opened (labels `feature`, `review`, `needs-qa`, `priority-medium`, `risk-medium`); UI screenshots posted
    as a PR comment from the `qa-evidence-pr-1855` branch.
11. Fresh-context review (a subagent given only the diff and the spec): one finding — a write refused by design (403
    `scope_denied`, a coach whose role ended while the page was open) threw the platform's `ForbiddenError` from the
    client, so the section failed silently. Fixed: the writes send `OWN_FORBIDDEN_HEADERS`, a 403 maps to `forbidden`,
    the section reloads (the coach option disappears) and shows `activities.calendarFeed.errors.accessChanged`; the
    coach part of TEST-CF09 now ends the role with the page open and checks this. No other finding (no scope leak beyond
    the coach grants, page calendar unchanged, 422/403 order, i18n parity).

## Decisions

- **Feature withdrawn in TEST-CF10 through the app, not the CLI.** The first run ended Marek's coach role today and ran
  `people sync-role-expiry --today <tomorrow>` in a CLI process. The feed (second app process) dropped the sessions, but
  the shared app's `GET /api/activities/calendar-feed` still answered `available.coach: true`: its cached ACL survived
  the CLI's invalidation (platform RBAC cache, 5-minute TTL). The test now ends the assignment as of yesterday, so the
  post-commit role sync runs in the app and clears its own cache. Production behaviour is the platform's: a role change
  made by the nightly sync reaches a running app's feature checks within the cache TTL.
- **Coordinators get no section-wide feed** (non-goal): the feed uses `staffCalendar(..., 'coach')`, whose scope is
  only the `coach` grants and the sessions the person is the coach of.

## Commands and results

- `yarn generate` — ok. `yarn typecheck` — ok.
- `npx jest src/modules/activities/lib/__tests__/calendar-feed.test.ts --coverage` — 18 passed, `calendar-feed.ts`
  100 % lines, branches, functions.
- `node packages/app/scripts/check-glossary.mjs` — 0 problems.
- `yarn test:integration:vereino --filter TEST-CF10` — first run failed (both attempts):
  `expect(withdrawn.body?.available.coach).toBe(false)` → `Received: true` (see *Decisions*). After the change:
  `--filter TEST-CF10` 1 passed (1.7m); `--filter TEST-CF09` 3 passed (2.4m; guardian, coach and the other spec's
  test of the same prefix); `--filter TEST-CF04` 2 passed (1.9m).
- `yarn format` — ok. `yarn verify` — failed at `typecheck:qa`
  (`TEST-CF10…spec.ts(48,61): error TS2418: Type of computed property's value is 'string | null'`); fixed with
  `String(pool.updatedAt)`; `yarn verify --from typecheck:qa` — all 24 steps passed.
- `yarn guard` — no blocking findings.
- After the review fix: `--filter TEST-CF09` — 3 passed (2.7m); full `yarn verify` — all 28 steps passed; `yarn guard` rerun before the push.

## Open problems / next steps

- Not confirmed and not reported upstream: why a role sync run in a CLI process did not clear the running app's cached
  ACL (shared sqlite cache in the integration runner). It looks like tenant-scoped RBAC cache entries that the CLI's
  invalidation does not reach; worth a look before relying on the nightly role sync for an immediate feature loss.

- TEST-CF08 (coach part) and the phase 2 exit gate are manual on staging: a coach's feed shows their groups and a
  substituted session, and loses them when the feature is withdrawn (`docs/ops/calendar-feeds.md` step 4).
- The spec moves to `implemented/` once both phases' staging gates are recorded.
