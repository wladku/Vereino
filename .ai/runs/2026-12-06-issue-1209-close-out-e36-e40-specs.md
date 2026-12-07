# Run: close out the E36–E40 specs (#1209)

- **Trigger:** cezar run of `om-auto-fix-issue` for #1209 (label `cezar`, author `wladku`, owner), 2026-12-06.
- **Issue / branch:** #1209; branch `docs/issue-1209-close-out-e36-e40-specs` from `main` at `fe029a07`.
- **Specs:** volunteer duty sign-up (E36), open tournaments (E37), web push (E38), guardian account across clubs (E39), Google Play (E40).

## Goal

For each spec, check every acceptance criterion and test ID against the code and tests on `main`. Then:

- set the spec's status and add a changelog entry;
- file each gap an agent can build as a `cezar` story;
- tick the epic checklists of #1074–#1077 and #1118;
- open one docs PR with `yarn verify` green.

## Steps

1. Duplicate guard: no other run of #1209 was queued or running. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. Read the five epics and the state of their stories. Every phase story of E36–E39 is closed. For E40, #1192 is open with PR #1203, #1194 is open and in progress, and #1191 and #1193 are closed.
3. Ran five read-only audit subagents in parallel, one per spec. Each mapped every REQ, BR, AC and TEST id to the code and the integration tests. I checked each reported gap against the spec text and the code before filing it:
   - duties: spec line 120 and `commands/maintenance.ts`;
   - web_push: "Open for E38" in item 3 and `lib/push-copy.ts`;
   - account_links: `services/mails.ts`;
   - open_events: the TEST-OE01/OE04 files.
4. Filed the follow-up stories, all labelled `priority-medium`, `risk-low` and `cezar`:
   - #1217 (E36): the daily report of volunteers who lost eligibility;
   - #1218 (E37): integration tests for B-OE1 and `organiser_invalid`;
   - #1219 (E38): the club name in linked people's push titles;
   - #1220 (E39): the "account linked" e-mail and the TEST-GA11 export assertion.
5. Updated the epic checklists. I ticked the closed stories, added the new story to each epic, and wrote one close-out line per epic naming what is left (the agent story and the lawyer or owner items).
6. Spec edits:
   - E36, E38 and E39: status set to Implemented, acceptance criteria ticked, a "Close-out (2026-12-06, #1209)" section added, and the spec moved to `implemented/`. Links fixed in `AGENTS.md`, `docs/compliance/legal-verification.md`, `docs/ops/web-push.md` and the Google Play spec.
   - E37: Implemented confirmed, and a close-out section added.
   - E40: status set to In progress. No phase list is on the status line (AGENTS.md *Spec status line*); what is left is in the changelog entry.
7. Added one changelog file per spec, then ran `yarn verify`.

## Decisions

- **Implemented despite open follow-ups.** For E36, E38 and E39 every phase has landed and every acceptance criterion is met. The gaps are side behaviours named outside the AC list (the transitions table, the events table, the hand-over sentence in item 3) or test depth, so they became follow-up stories. Keeping the specs "In progress" for them would leave them open indefinitely.
- **Stale text recorded, not rewritten.** The audit found many places where the spec text differs from the build: error codes, columns, keys. A short Close-out section records them, and the code wins. Rewriting each contract table would grow the PR and conflict with open PRs.
- **Google Play spec kept to the status line and the line-8 links.** Open PR #1213 edits its Open Questions and verdict, and #1203 and #1194 still change the build. The stale points (GP-AC-07 409 vs 422, the `demo-vereino` slug, the generated Gradle project, the finder returning the origin only) are listed in its changelog entry for those PRs or a later edit.
- **No story for the push-off integration test (REQ-WP11) or the TEST-OE02 production flag.** Both are start-up settings that the integration runner cannot switch without a second server. The code paths have unit tests, and the close-out sections record the limit.
- **No story for the finder-lookup metric in the Google Play spec.** It is minor and not an acceptance criterion; the audit noted it.
- **Lawyer and owner items listed, not filed:** Q-VD04, Q-OE11, Q-WP08, Q-GA02, Q-GP11, Q-GP12, the owner's staging phone checks and the store steps.

## Files changed

- `.ai/specs/implemented/2026-12-02-vereino-volunteer-duty-sign-up.md` (moved)
- `.ai/specs/implemented/2026-12-02-vereino-web-push-notifications.md` (moved)
- `.ai/specs/implemented/2026-12-02-vereino-guardian-account-across-clubs.md` (moved)
- `.ai/specs/implemented/2026-12-02-vereino-open-tournaments-external-sign-up.md`
- `.ai/specs/2026-12-03-vereino-google-play-android-app.md`
- `.ai/specs/changelog/<each of the five specs>/2026-12-06-issue-1209-close-out.md`
- `AGENTS.md`, `docs/compliance/legal-verification.md`, `docs/ops/web-push.md` (links)
- `.ai/runs/2026-12-06-issue-1209-close-out-e36-e40-specs.md`

## Commands and results

- `node scripts/check-spec-changelogs.mjs`: valid.
- `node scripts/check-spec-questions.mjs`: valid.
- `yarn verify`: all 26 steps passed (exit 0).

## Open problems / next steps

- The four follow-up stories (#1217–#1220) are queued for cezar.
- E40 closes when #1203 and #1194 merge and the owner finishes the store steps.
- The lawyer batch blocks production enablement of all five epics.
