# Run: #919 — spec "Parent lifts to sessions" (E32-S01, D-046)

- **Trigger:** cezar task (`om-auto-fix-issue 919`, feature route → `om-auto-write-spec`), unattended. Issue opened by the owner (`wladku`), labels `documentation`, `priority-medium`, `risk-medium`.
- **Issue / branch:** #919 (epic #918) / `docs/issue-919-parent-lifts-sessions`. Source decision D-046 read from PR #917's branch `docs/d-046-parent-lifts` (not merged at run time).
- **Deliverable:** design-only spec PR; nothing built.

## Steps

1. Claimed #919 (assignee, `in-progress`, `🤖` claim comment naming this worktree, branch and start time). No open PR referenced the issue.
2. Read D-046, the brief rows A09/D09/R15/D46, DD-40, `SPEC-000-template.md`, `.ai/guides/spec-delivery.md`, the invitation-link spec as the format model.
3. Code survey (subagent, read-only): `activities` occurrences, `occurrenceFacts`, cancel/update events and `change.kinds`; `groups` roster and coaching roles; `people` self consents (`SELF_CONSENT_KINDS`), `personDirectory`, departure and data-export contributors; `club_core` settings (`coachMayCancel` precedent, `club_core.settings.updated`); foundation dispatch and club jobs; member spots `vereino:club:occurrence:sections` and `vereino:club:today:sections`; roles.
4. Wrote `.ai/specs/2026-11-28-vereino-parent-lifts.md` (status Draft, 15 requirements, 15 tests, phases 1–2 plus a "later" phase 3 without requirements) and its changelog entry.
5. Fresh-context staff-engineer review (subagent). Applied its findings:
   - a driver's change of place or time now flags agreed lifts for the guardian's confirmation;
   - "eligible" vs "circle" separates the consent prompt from the data;
   - the switch-off cleanup listens to the existing `club_core.settings.updated` and reads the current value, so an action-log undo is covered too; the daily job repeats the reconciliation; no new `club_core` event;
   - a request declined or dropped by a driver returns to the guardian (`audience = returned`) instead of being published to the circle;
   - the unreachable `declined` status was removed;
   - a partial unique index now enforces one open offer per driver, session and direction;
   - the first phone reveal is audited;
   - tests now cover withdraw, decline-proposal and end;
   - the error order for minors is explicit;
   - notifications name no child;
   - R15 is now an enum `'none'`;
   - the `gathering` change is handled;
   - the seat counter no longer bumps the version;
   - whole-request seat rule;
   - no Transport tab for the administrator (the page renders the staff spot only for coach and coordinator readers);
   - the status line is the lifecycle state only;
   - an explicit Ask First section.
6. Static HTML mockups of M-P1…M-P6 and B-P1 rendered to PNG with the app's Playwright Chromium into `.ai/specs/assets/vereino-parent-lifts/`.

## Decisions

- The owner's choices stay as Open Questions Q-LF01…Q-LF12 with recommended defaults (the issue asks for that); none was applied silently, so the PR opens ready for review with the spec in `Draft`. Q-LF04 (notice text and legal basis, lawyer) is marked ⚠ and blocks switching lifts on at a real club, not the build.
- No current-app screenshots: they need a production build and a Testcontainers database; the touched screens are existing pages cited by file in the spec. Mockups only.

## Commands and results

- `yarn spec-questions:check` — first run failed: `Q-LF04: Blocking? must be no, phase N or phases N, M, not "no (blocks switching lifts on at a real club, not the build)"`; fixed, then valid.
- `yarn spec-changelogs:check` — valid.
- `yarn guard` — "No blocking findings."
- `yarn secrets:check`, `format:check` (2743 files, 0 unformatted), `glossary:check`, `lessons:check` — all pass. The code steps of `yarn verify` (generate, typecheck, lint, test, build) were not run: the change is markdown, HTML mockups and PNGs under `.ai/` only.

## Files

- `.ai/specs/2026-11-28-vereino-parent-lifts.md`
- `.ai/specs/changelog/2026-11-28-vereino-parent-lifts/2026-11-28-initial-draft.md`
- `.ai/specs/assets/vereino-parent-lifts/*` (3 HTML + 3 PNG)
- this log

## Open problems / next steps

- The owner answers Q-LF01…Q-LF12; the lawyer answers Q-LF04.
- After the answers, the spec moves to `Ready for implementation` and phase 1 is filed as one or two build stories (the review suggests splitting phase 1 into "data, commands, people and club_core additions" and "subscribers, notifications, screens").
- D-046 (PR #917) should merge before or with this PR; the spec links its path.
