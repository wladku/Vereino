# Run log — #1124 web push phase 2 (messages, attendance, lifts; per-person cap; Today card)

- **Trigger:** cezar `vereino-issue` run `81f7ccdf-5f34-4bb6-b35c-9366323b226a` (issue labelled `cezar`), skill
  `om-auto-fix-issue` with the repo-local override.
- **Issue:** #1124 (E38-S03), epic #1076, spec `.ai/specs/2026-12-02-vereino-web-push-notifications.md` phase 2.
- **Branch:** `feat/issue-1124-web-push-phase-2`, stacked on `feat/issue-1123-push-subscriptions-phase-1` (PR #1134,
  phase 1, still open; the issue allows a stacked PR). The name `feat/issue-1124-pushes-messages-attendance-lifts` is
  held by the earlier run's worktree (below), so this run uses its own.

## Steps

1. Duplicate guard: no other queued or running run for #1124. The earlier run `8f0d4e8b` (15:19Z) stopped without a
   claim because phase 1 had no branch yet; its run log stayed on its local branch, never pushed.
2. Claim (assignee, `in-progress`, `🤖` comment naming this run). Approvals: Q-WP01/Q-WP02 and Q-WP06 defaults applied
   on #1081 (2026-12-03 00:05) — nothing Ask First is new: no dependency, no migration, no breaking contract.
3. Read the spec (phase 2, allow-list, cap, Today card) and the phase 1 module.
4. Implemented (slices a–c of the spec):
   - `web_push/lib/categories.ts`: allow-list entries for `messages`, `attendance`, `lifts` (twelve kinds;
     `lifts.session_cancelled`/`session_moved` excluded), `topic` group per entry, `shownCategories(liftsEnabled)`.
   - `web_push/lib/push-copy.ts`: fixed templates `message`, `attendanceRequest`, `lift`; `collapsedCopy`;
     `pushTopicKey` (session from the source or the linked session page; else the source).
   - `web_push/lib/cap.ts` + `services/outbox.ts` `applyCap`: six non-urgent pushes per device per rolling hour, the
     seventh as the collapsed notice, the rest `collapsed`; the device row is locked (`PESSIMISTIC_WRITE`) for the count
     and a send reserves its place with `sent_at` before the send (a retry gives it back), so parallel workers cannot
     send a seventh.
   - `lifts/services/club-switch.ts` + `lifts/di.ts`: read-only optional DI contract `lifts.clubSwitch`;
     `web_push/services/directory.ts` `clubLiftsOn`; `GET /api/web_push/config` lists `lifts` only while it is on.
   - Today card: `web_push/components/TodayPushCard.tsx`, widget `web_push.injection.today-push` on
     `vereino:club:today:sections` (priority 120, first), pure rule in `lib/client-state.ts`
     (`mayOfferOnDevice`, `mayOfferForAccount`, `offerSnoozed`), local flag `vereino.push.offer.dismissedAt` plus the
     server copy `offerDismissed`; the feature check moved into `push-client.ts` (`pushFeatureGranted`).
   - i18n en/pl; `docs/ops/web-push.md`; spec changelog file `2026-12-03-issue-1124-phase-2.md`.
5. Lesson `push-tag-groups-silence-a-newer-notice` recorded.
6. Tests: unit (`categories`, `push-copy`, `cap`, `client-state`, allow-list registration now also checks the lift kinds
   against `LIFTS_NOTICE_KINDS`); integration `ISSUE-1124-web-push-categories` (TEST-WP07, TEST-WP05 per-person part)
   and `ISSUE-1124-web-push-today-card` (TEST-WP06 card part).

## Decisions

- **Cap per device, not per account:** one notification reaches each device of a person once; counting per account
  would cap a two-device person after three notifications and leave the devices out of step.
- **Message `Topic` per message:** the stored notification has no thread id (source = message), and a shared per-category
  tag would replace an unread message notice silently (`sw.js` shows with `renotify: false`).
- **Lifts switch through `lifts`:** the issue names "the lifts module's public club switch helper"; none existed, so a
  read-only optional DI token was added (the `activities.occurrenceFacts` pattern), covered by Q-WP02 (reads only).
- **Today card first in the grid**, full width; renders nothing (and calls nothing) outside the installed app.
- "Not now" or an allowed/blocked permission hides the card; a failed subscribe keeps it with the reason.

## Commands and results

- `yarn install --immutable`, `yarn generate`: ok.
- `npx jest src/modules/web_push src/modules/lifts`: 17 suites, 95 tests passed; `web_push/lib` coverage 100 %.
- `yarn typecheck`: exit 0.
- Integration (local, Testcontainers, final build):
  - `--filter ISSUE-1124-web-push` → 3 passed (TEST-WP07, TEST-WP05 per-person, TEST-WP06 card).
  - `--filter ISSUE-1123-web-push-delivery` → 4 passed; `ISSUE-1123-web-push-profile` → 2 passed; `ISSUE-483` → 1 passed.
- Failures on the way, fixed:
  - TEST-WP07 attendance step: no in-app notice — the teen's own "yes" was `final` (`declarationStatus":"final"`): the
    lifts fixture's club does not ask guardians to confirm that match, so the test sets Żaki's group policy
    `guardian_confirm` first.
  - TEST-WP06 card: after "Turn on" and a reload the card showed again — the test's permission mock reset on every
    page load; it now remembers the answer like a browser does.
  - `ISSUE-1123-web-push-05` (phase 1 pacing) after the cap change: `Expected: <= 10, Received: 11` twice. The pacer
    counted a slot from when the send was let through, so a slow first and a fast eleventh request arrived in the same
    second; a slot now counts until its send finished (the `done` that `acquire` returns), which bounds arrivals strictly. Passed after.

- `yarn verify` (full run): all 25 steps passed (after fixing two lint errors in the card test's media-query mock and the
  retired Polish word "zajęcia" in the attendance push text, `glossary:check`).
- `yarn guard`: against `main` it blocks on phase 1's `web-push` dependency (#1134, Q-WP01 default on #1081); against the
  phase 1 branch (`--base origin/feat/issue-1123-push-subscriptions-phase-1`): no blocking findings.
- Screenshots of the Today card at 375 px, light and dark, taken by the card test (`testInfo.outputPath`).

## Follow-up run: red integration shard 5/9 (2026-12-03)

- Trigger: required check `integration (shard 5/9)` failed on run 47169134767: TEST-M06
  (`ISSUE-629-retire-club-schedules`) `Expected: 28, Received: 30` at `sweepScheduleCount()`, the same on the retry.
  Verdict: a real, deterministic failure, not a flake. Phase 1's two web_push club job types add two sweep schedules;
  the base branch had already raised the count to 30 (1394bda5), and this PR was behind its base (and conflicting).
- Fix: merged `origin/feat/issue-1123-push-subscriptions-phase-1` into the PR (no `main` merge needed, no history
  rewrite). Conflicts in `web_push/lib/pacing.ts` and `services/outbox.ts`: both branches had made a pacing slot count
  from the end of its send. Kept the base's pacer (`acquire` returns `done`, a send in flight counts as now, `done` is
  idempotent) and this PR's collapsed payload and topic in `deliverRow`; this PR's pacing unit test now asserts the base
  semantics (the first finish counts: 900 ms wait, not 1000).
- Checks: `npx jest src/modules/web_push` 12 suites, 60 tests passed, `web_push/lib` coverage 100 %; `yarn typecheck`
  exit 0. Integration (local; needed `yarn install --immutable` first for the `web-push` package):
  `ISSUE-629-retire-club-schedules` 1 passed, `ISSUE-1123-web-push-delivery` 4 passed, `ISSUE-1124-web-push-categories`
  2 passed.

## Follow-up run: red integration shard 2/9 (2026-12-03)

- Trigger: required check `integration (shard 2/9)` failed on run 47182827270 (head c0a1f541): TEST-WP01
  (`ISSUE-1123-web-push-01`) at `config.body` `toMatchObject({ categories: ['session_changes'] })`, received
  `['session_changes', 'messages', 'attendance']`, the same on the retry. Verdict: a real, deterministic failure, not a
  flake: phase 2 shows the new categories in `GET /api/web_push/config` by design, and the phase-1 test still asserted
  the phase-1 list (`toMatchObject` compares arrays exactly).
- Fix: the test now asserts the phase-2 list for a club with lifts off (`toEqual`); no product change. The profile
  test picks switches by name and needed no change. No base or `main` merge needed (PR mergeable).
- Checks: `yarn test:integration:vereino --filter ISSUE-1123-web-push-api` 1 passed (local; `--filter` matches the file
  name, not the test id; the worktree needed `yarn install --immutable` for `web-push`).

## Open problems / next steps

- Dark mode: the default `Button` (primary) on the card renders with almost no fill — the shared token, not this change.

- Phase 2 merges after phase 1 (#1134); this PR's base is the phase 1 branch until then.
- Phase 3 (reminders, panel page) is #1125's work; `reminders` stays hidden in the config until then.
