# Run — spec for the "Start of the club" checklist (#1760)

- **Goal and trigger:** cezar run `1d9d2167` of workflow `vereino-issue` for #1760 (E54-S01; epic #1757, gap analysis P3). Write the feature spec only and open a ready docs PR; do not implement.
- **Spec:** `.ai/specs/implemented/2026-12-19-vereino-club-start-checklist.md` (new, `Draft`). Changelog: `.ai/specs/changelog/2026-12-19-vereino-club-start-checklist/2026-12-19-initial-draft.md`.
- **Branch:** `docs/issue-1760-club-start-checklist-spec`.

## Steps

1. Duplicate guard: one other run for #1760 (`ef721ea4`, queued) was created after this one (21:01Z against 20:56Z), so this run went ahead. Claimed the issue (assignee, `in-progress`, `🤖` comment naming the run, worktree and branch).
2. Read gap analysis P3 and P1, `docs/ops/clubs.md` §5, epic #1757, the spec template, `om-spec-writing` and `.ai/guides/spec-delivery.md`.
3. Re-checked the analysis's references on `main` `738761cc3`:
   - every step page exists under `packages/app/src/modules/*/backend/**/page.tsx`;
   - no setup widget exists;
   - the existing dashboard widgets and the optional-contributor pattern exist (`clubUsageCounts.<module>`, `@vereino/core` `usage-metrics.ts`);
   - `readStripeKeys`, `activeAccountUserIds` and `activeAccountSignIns` exist;
   - `club_admin` holds `dashboards.view` but not `dashboards.configure` (`packages/core/src/roles.ts`).
4. Read the platform dashboard host. `DashboardScreen` always draws the card, so a widget cannot hide itself. `GET /api/dashboards/layout` seeds default widgets only into a user's first stored layout. `PUT` needs `dashboards.configure`. These facts shaped DD-CS05, Q-CS06 and *Rollout*.
5. Wrote the spec and had a fresh-context subagent review it (`om-spec-writing` step 8). It found nine issues, and all nine were applied:
   - phase 1 named four steps in some places and five in others; it now has five, with the club page;
   - the families and coaches rules now read memberships through `groups.directory`, and the coach definition is asked as Q-CS11;
   - contributors are factories that capture the module container;
   - online payment also needs `enabled`;
   - the fold takes the catalogue as an argument;
   - `hintKey` was added to the step type;
   - REQ-CS07 moved to phase 1;
   - the status line holds the lifecycle state only.
6. `yarn spec-questions:check` and `yarn spec-changelogs:check` passed. `yarn verify` was run before the PR (see below).

## Decisions

- **One new read route (`GET /api/club_core/start-checklist`), marked as the Ask First item Q-CS10, not decided.** The epic expected "no route contract". But server-side DI contributors (the issue's requirement that the widget reads no other module's tables) need one server read. The alternative of calling ten list routes from the browser was rejected (DD-CS02).
- **"Hides when done" means a fold to one line.** The platform card cannot disappear, and a stored dismiss is refused by the epic. A real dismiss through the layout would need `dashboards.configure` for `club_admin`, which is left to the owner as Q-CS06 (default: no).
- **Three phases**, ordered as the runbook is: `club_core` + `groups` first (they must exist before the import), then `people`, then the optional `payments` steps.

## Results

- `yarn verify`: all 28 steps passed (exit 0) on the spec commit.
- `yarn spec-questions:check` and `yarn spec-changelogs:check` passed after the review fixes.
- No integration test ran: the change is docs only and adds or edits no test.

## Open problems / next steps

- The owner answers Q-CS01…Q-CS11. Q-CS10 (the route, widget id and core export) blocks every phase.
- After approval, the stories for phases 1–3 are filed under E54. E53 (#1759) adds "families invited" as described in *Architecture*.
