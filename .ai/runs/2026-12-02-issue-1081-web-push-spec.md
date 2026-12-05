# Run: E38-S01 spec — push notifications in the installed web app (D-053)

- **Goal and trigger:** Cezar run `ef1b86ae` (`vereino-issue`, `om-auto-fix-issue`), triggered by the `cezar` label on #1081 (epic #1076). Docs only: the decision record D-053 with its brief rows, and the spec via `om-auto-write-spec`.
- **Spec / issue / branch:** `.ai/specs/2026-12-02-vereino-web-push-notifications.md`; #1081; `docs/issue-1081-web-push-spec` from `main` (f8aa814f).

## Steps

1. Duplicate guard (`/api/v1/runs`): no other queued or running run for #1081. Claimed the issue (assignee, `in-progress`, `🤖` claim comment).
2. Read the issue and the epic (both by the owner), D-045, D-046, D-048, the product brief's decision log and non-goals, the pilot register spec (the most recent comparable spec), `SPEC-000-template.md`, `.ai/guides/spec-delivery.md`, `om-auto-write-spec` and `om-spec-writing`.
3. Wrote `D-053-web-push-notifications.md` (frontmatter and structure of D-046/D-048), the brief row D53, N02 superseded for the installed web app, N12 and the D45 summary line updated. Committed.
4. A subagent gathered code facts: the PWA (`public/sw.js` has no push handler), foundation dispatch (channels `in_app` and `email`), the notification types of `activities`, `communication`, `lifts`, `people` and `pilot_register`, the key store (Vault holds only tenant DEKs; other secrets are sealed variables), the club profile and Today spots, `registerClubDataContributor`, the club rate limits.
5. Read the installed platform `notifications` module: `notifications.notification.created` is emitted for every created notification (also batches), persistent, with type and recipient; a `push` channel is listed but has no delivery strategy, and Vereino creates notifications with explicit `channels: ['in_app']`, so a platform strategy would never run.
6. Checked Web Push libraries on npm (version, licence, size, dependencies, release dates, weekly downloads) and the repository's licence allow-list (`scripts/check-licenses.mjs`: MPL-2.0 allowed for unmodified use).
7. Wrote the spec (three phases, Q-WP01…Q-WP12 with recommended defaults) and its changelog file; `check-spec-questions` and `check-spec-changelogs` pass.
8. Fresh-context review of the spec by a subagent (scope cohesion, facts, security, consistency); findings applied below.

## Decisions

- **Push copies in-app notifications** through the platform event (DD-WP01) instead of a third dispatch channel: it needs no change in `foundation`, `@vereino/core` or any sending module, and it also covers the session cancel/move notices that `activities` creates outside dispatch.
- **Own preference table** rather than platform notification preferences: five categories plus quiet hours; the platform gate never runs for Vereino's explicit channels.
- **Endpoint host allow-list** (SSRF) and **template-only lock-screen text** (no names at all, stricter than D-053) as hard rules.
- **Club jobs** for the sweep and cleanup so no new system-scope statement (and no `AGENTS.md` exception) is needed.
- **Instance switch** `VEREINO_WEB_PUSH`: the legal and retention questions (Q-WP08, Q-WP12) block only production enablement, as the epic says.
- Q-WP01 (dependency) and Q-WP02 (additive changes in `sw.js`, the `people` profile, the member shell and the Vault policy) are outside the epic's pre-approval and wait for the owner; the spec's status stays Draft.
- Did not touch the brief's source line "D-001…D-050": D-051 and D-052 are not on `main`, and editing that line would conflict with the PRs that add them.

## Files changed

- `.ai/specs/research/decisions/D-053-web-push-notifications.md` (new)
- `.ai/specs/product-brief.md` (D53 row, N02, N12, D45 summary)
- `.ai/specs/2026-12-02-vereino-web-push-notifications.md` (new)
- `.ai/specs/changelog/2026-12-02-vereino-web-push-notifications/2026-12-02-initial-draft.md` (new)
- this run log

## Commands and results

- `node scripts/check-spec-questions.mjs` → `Spec Open Questions are valid`
- `node scripts/check-spec-changelogs.mjs` → `Spec changelogs are valid`
- `yarn verify` and integration tests: see the PR body (docs-only change, no integration test added or edited).

## Open problems / next steps

- The owner answers Q-WP01 and Q-WP02; the other phase-1 questions take their defaults under the auto-decide policy.
- When the spec PR merges, file one story per phase with `om-backlog` (SDLC labels + `cezar`) and update the epic checklist (#1076).
- Q-WP08 and Q-WP12 go to the owner's single lawyer consultation; production keeps push off until then.
