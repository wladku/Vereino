# Run — decision record and spec for the coach's match call-up (#1878)

- **Goal and trigger:** cezar `vereino-issue` run on the `cezar` label of #1878 (gap analysis round 2, P18; owner decision on #1859, 2026-12-22): write a decision record and a spec with Open Questions and recommended answers, docs only.
- **Issue / spec / branch:** #1878; `.ai/specs/implemented/2026-12-22-vereino-match-call-up.md`; `.ai/specs/research/decisions/D-071-coach-match-call-up.md`; branch `docs/issue-1878-coach-match-call-up-squad`.

## Steps

1. Duplicate guard (`/api/v1/runs`): no other run for 1878. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. Read the sources the issue names: `lifts/services/directory.ts` (`LIFTS_CALLED_UP`, `sessionParticipants` narrows every session, so a squad-less session must return the roster unchanged), `activities/services/calendar.ts` (`calledUpChildren`, R15 gate `showCalledUpChildren = consented`), `MatchSquad.tsx` and `CoachSessionBlock.tsx`, the attendance list route (`activities.coach`), `web_push/lib/categories.ts` (category `attendance`), D-046, the parent lifts spec (LF-D05), the push spec non-goals, brief R15 and A09.
3. Wrote D-071 and the spec (`om-spec-writing --autonomous`), added the changelog entry and the brief row D71.
4. A fresh-context subagent reviewed the spec (scope, code facts, privacy, Open Questions); findings applied below.
5. Doc checks and the full `yarn verify` gate.

## Decisions

- Squad owned by `activities` (two tables), not a new module: tightly bound to sessions and attendance; `lifts.calledUp` already decouples lifts. Asked as Q-SQ01 (Ask First).
- "No squad = whole group" so nothing changes until a coach sends one; trainings untouched.
- Open Questions kept with recommended answers instead of autonomous "resolved assumptions": the issue asks for Open Questions with recommended answers and states the Ask First items return to the owner before phase 1.
- Brief row D71 added (as D70 did), no change to A09's text.

## Files changed

- `.ai/specs/research/decisions/D-071-coach-match-call-up.md` (new)
- `.ai/specs/implemented/2026-12-22-vereino-match-call-up.md` (new)
- `.ai/specs/changelog/2026-12-22-vereino-match-call-up/2026-12-22-initial-draft.md` (new)
- `.ai/specs/product-brief.md` (row D71)
- this run log

## Commands and results

- `yarn spec-changelogs:check`, `yarn spec-questions:check`, `yarn glossary:check`, `yarn secrets:check`, `yarn format:check`: all green.
- `yarn verify`: see the PR body.

## Open problems / next steps

- Owner decision on Q-SQ01 to Q-SQ12; L-SQ01 to the lawyer list. Build starts after E53 and E54.

## Review findings applied (fresh-context subagent)

- C1: `lifts.callerOn` answers 404 outside the circle (`lifts/services/session.ts`), so narrowing alone would lock families out of agreed lifts → DD-SQ10 (lifts keeps parties of existing lift records in the circle), Q-SQ08 now blocks phase 1, TEST-SQ03 extended.
- H1: `people.departure.activities` is an undoable hand-over, not an erasure → DD-SQ11, no deletion on departure; person data export added; Q-SQ12.
- H2/H3: picker decoupled from the medical read and lists only `onRoster` rows.
- H4: in-club out-of-scope answers 403 `scope_denied` (as the attendance list) with `nullWhenForbidden`; 404 only across clubs.
- M1–M5: `foreign-ref` probe; racing first send → 409; push via `registerPushAllowListEntry`, in-app only (no e-mail fallback exists for activities notices); TEST-O04 named; `sent_by_user_id`.
- L1–L4: pickers aligned to `COACH_KINDS` in spec and D-071; feed leaves `calledUp` out; Q-SQ10 note; withdrawal notice symmetric.
