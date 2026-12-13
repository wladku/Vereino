# Run: issue #1529 — club access state in the core (spec)

- **Goal and trigger:** cezar `vereino-issue` run (om-auto-fix-issue) on #1529, labelled `cezar` by the owner on 2026-12-12.
  The issue asks to move every club-facing part of `pilot_register` (pilot dates, banner, reminders, lapse guards,
  `/club/lapsed`, public-intake refusal, linked-club hook) into a core module as a generic club access state, and to give
  the optional seams and usage counters generic names (D-063 follow-up).
- **Spec / branch:** `.ai/specs/2026-12-13-vereino-club-access-state.md`; branch `docs/issue-1529-club-access-state-spec`.

## Steps

1. Duplicate guard: no other queued or running run for #1529. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Classified as a feature (`feature` label). The issue requires a spec first and lists Ask First items (a migration in
   `club_core`, a route move, renamed DI seams) that no owner comment approves yet, so this run writes the spec on a
   design-only PR and stops before implementation.
3. Read the current seams: `pilot_register` (`lib/club-status.ts`, `lib/lapse.ts`, `lib/reminders.ts`,
   `services/lapse.ts`, `services/daily.ts`, `commands/pilots.ts`, `commands/interceptors.ts`, the page middleware,
   `di.ts`, widgets, `notifications.ts`), `foundation/lib/public-intake.ts`, `account_links/services/club-lapse.ts`,
   `foundation/services/dispatch.ts` (idempotency per key and organization), `club_core` (settings entity, offboarding).
4. Drafted the spec from `SPEC-000-template.md`, resolving the issue's open questions with autonomous defaults.
5. A fresh-context review subagent checked the draft against the issue and the code. It found 1 critical, 3 high,
   8 medium and 3 low issues. All were applied:
   - notices gated as today ("may act" for reminders, restrictions active for lapse notices);
   - an immediate post-commit sync after operator decisions;
   - the operator's copy decided from the register's own timestamps (DD-AS10);
   - the new callers of approved lookups listed for `AGENTS.md`;
   - the interceptor allow-list without the `pilot_register.` prefix (DD-AS11);
   - the reminder status rule (`trial` or `deciding`) and the `/club/lapsed` contact source;
   - `state: null` for rows that are not counted or whose club is deleted;
   - the tests that must change (ISSUE-1262, ISSUE-1282, fixtures);
   - a narrower REQ-AS07 and TEST-AS06;
   - BC and protected-seam notes, and the phase placement of the docs and the spec move;
   - push only for the ending type, and the stage shown without the "may act" check.

## Decisions

- Owner module: `club_core`, with a separate table `club_core_access_states` (not columns on `ClubSettings`: the
  settings form uses optimistic locking and a daily write would conflict with it).
- No data migration. The writer writes the state again, and `pilot_register access-state sync` runs once after the
  deploy, because a `club_core` migration must not read another module's table.
- The writer computes all dates. The core derives only the days left, the banner and which notice is due.
- The writer keeps starting the 90-day offboarding notice. `VEREINO_PILOT_LAPSE_RULE` keeps its name.
- Q-AS01 (migration) and Q-AS02 (contract changes and `AGENTS.md` entries) are Ask First items for the owner. The spec
  stays `Draft`.

## Files changed

- `.ai/specs/2026-12-13-vereino-club-access-state.md` (new)
- `.ai/specs/changelog/2026-12-13-vereino-club-access-state/2026-12-13-initial-draft.md` (new)
- `.ai/specs/changelog/2026-12-01-vereino-pilot-register/2026-12-13-issue-1529-access-state-spec.md` (new)
- `.ai/runs/2026-12-13-issue-1529-club-access-state-spec.md` (this log)

## Commands and results

- `yarn spec-changelogs:check`: valid.
- `yarn spec-questions:check`: valid.
- `yarn verify`: all 27 steps passed.

## Open problems / next steps

- The owner answers Q-AS01 and Q-AS02 on the issue or the PR. Q-AS03 to Q-AS05 have defaults that need no answer.
- Then `om-auto-implement-spec` builds phase 1 on its own implementation PR (`Closes #1529` on the last phase).
