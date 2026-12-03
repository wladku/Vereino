# Run: record the owner decision on Q-WP12 in the web push spec (#1081, PR #1102)

- **Goal and trigger:** unattended cezar run (workflow `vereino-pr`) asked to record the owner decision of 2026-12-03 (comment "Owner decision (2026-12-03)" on #1081, author `wladku`, OWNER) in the spec of PR #1102.
- **Spec / issue / branch:** `.ai/specs/2026-12-02-vereino-web-push-notifications.md`; issue #1081; PR #1102, head `docs/issue-1081-web-push-spec` (worked on a detached HEAD, pushed with `git push origin HEAD:docs/issue-1081-web-push-spec`).

## Steps

1. Duplicate guard: no other queued or running run for #1102 or #1081.
2. Read the owner comment: Q-WP12 approved as drafted (settled delivery rows 30 days, dead subscriptions hard-deleted at once, unconfirmed subscriptions 60 days, devices and preferences deleted with the user; configuration constants). Q-WP08 stays open for the lawyer and blocks only production enablement.
3. Checked out `origin/docs/issue-1081-web-push-spec` detached, merged `origin/main` (21 commits behind, no conflicts).
4. Marked Q-WP12 resolved (2026-12-03) in the Open Questions table; updated the status line, the instance switch (Proposed Solution 9), the delivery-row retention note, the phase gate, the rollout line and the compliance verdict so only Q-WP08 blocks production enablement. REQ-WP10 and REQ-WP13 already state the approved values and needed no change.
5. Added changelog file `2026-12-03-owner-decision-q-wp12.md`.
6. `yarn verify`, commit, push.

## Decisions

- The status line keeps its lifecycle state `Draft` (Q-WP01 and Q-WP02 still wait for the owner); only the pending-question list was corrected.

## Files changed

- `.ai/specs/2026-12-02-vereino-web-push-notifications.md`
- `.ai/specs/changelog/2026-12-02-vereino-web-push-notifications/2026-12-03-owner-decision-q-wp12.md`
- `.ai/runs/2026-12-03-issue-1081-owner-decision-q-wp12.md`

## Commands and results

- `yarn verify`: all 25 steps passed (incl. `spec-changelogs:check`, `spec-questions:check`, `build`).

## Open problems / next steps

- Q-WP01, Q-WP02 (owner, before phase 1) and Q-WP08 (lawyer, before production enablement) remain open.
