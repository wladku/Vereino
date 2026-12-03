# Spec for volunteer duty sign-up (#1079, D-051)

- **Date:** 2026-12-02
- **Agent / tool:** Claude Code (Opus 5.5), cezar run `3c291e21`, om-auto-fix-issue → om-auto-write-spec → om-spec-writing (autonomous)
- **Trigger:** cezar picked issue #1079 (label `cezar`, opened by the owner)
- **Spec / issue / branch:** `.ai/specs/2026-12-02-vereino-volunteer-duty-sign-up.md`, #1079 (epic #1074, decision D-051), branch `docs/issue-1079-volunteer-duty-spec`
- **Status:** completed

## Goal

In one docs PR: the decision record D-051 from the epic text with its brief rows (decision log, superseded N16 and the Later item), and the spec for the new `duties` module with requirements, data model, contracts, ACL, notifications, phone-first screens, 3–5 vertical phases, tests, acceptance criteria and open questions with recommended defaults.

## Steps

1. Duplicate guard: no other queued or running run of #1079. Claimed #1079 (assignee, `in-progress`, `🤖` claim comment); renamed the branch.
2. Read the issue and the epic #1074 (owner decisions: module and additive migrations pre-approved; another module's contract, dependencies, sessionless routes and money flows need the owner; law, money and data deletion are not auto-decided).
3. Read D-046 and D-050 as record templates, the brief's N16, Later scope and decision log, and the parent lifts spec as the closest design.
4. Mapped reusable contracts in code: `activities.occurrenceFacts`, the session-page member and staff spots, the session-list row-badge spot, the Today spot, `groups.directory` (`rosterOn`, `listGroups`), `people.personDirectory` (`activeGuardians`, `publicNames`, `phonesOf`, `sectionCoordinatorIdsOn`), the departure and data-export contributor lists, foundation dispatch and club jobs (`dailyAt`, `everyMinutes`), club events whose parts are sessions.
5. Wrote D-051, the brief rows (D51, N16 superseded, Later item moved, sources range), the spec and its changelog entry.
6. Fresh-context review by a subagent; findings applied (see Decisions).
7. `yarn spec-questions:check`, `yarn spec-changelogs:check`, `yarn guard`.

## Decisions

- Settings (switch, cut-off) live in the module's own table and panel page, not in `club_core` (VD-D02): adding a column to `club_core` settings is another module's contract, which the pre-approval does not cover.
- No consent switch (VD-D03): signing up is the volunteer's own act; the legal basis is a lawyer item (Q-VD04).
- Notifications reuse the foundation primitives that `communication` is built on (`resolveMembers`, `dispatch`) rather than posting communication threads (VD-D07); push does not exist (N02), so "push/e-mail" is in-app + e-mail.
- Slots attach to sessions (club event parts included) from phase 1; event-level slots need a new `activities` read and wait for the owner (phase 5, Q-VD06).
- The `people` contributor list entries (Q-VD06a) block phase 1 and the `activities` club-event read (Q-VD06b) blocks phase 5: both are another module's contract (and erasure is data deletion), which the owner rule keeps out of auto-decide.
- Review findings applied (fresh-context subagent, 3 High / 6 Medium / 5 Low):
  - phones are read through the consent-gated `sharedContacts` instead of `phonesOf`, whose contract is limited to agreed lifts;
  - series edits and deletes (`activities.activity.updated` / `.deleted`, which carry no session ids) are reconciled, and the daily job repeats the reconcile;
  - Q-VD06 is split into (a), blocking phase 1, and (b), blocking phase 5;
  - an assignment made after the cut-off gets 12 h (new Q-VD11);
  - the occurrence view answers 200 to every reader the session page admits, so no refused read reaches `ISSUE-483`, and coordinators count as staff;
  - switching off uses one term (slots `closed`, sign-ups `cancelled`), with a transition table;
  - erasure decrements `taken` and clears the actor ids;
  - `/api/duties/my` starts from `membershipsOf`;
  - scope is checked before the minor rule (D-034);
  - staff get sign-up ids;
  - reminder keys include the slot start;
  - phase 2 title fixed; the `listGroups` caveat added; a move that ends past the window is clamped;
  - a "still unfilled 24 h before" notice goes to the coordinators;
  - a late taker still gets the 2 h reminder.
- Retention (Q-VD05) and the legal basis (Q-VD04) were not auto-decided (data deletion, law); both gate production enablement only.
- Status stays `Draft`: the decision session applies the defaults.

## Files changed

- `.ai/specs/research/decisions/D-051-volunteer-duty-sign-up.md` (new)
- `.ai/specs/product-brief.md` (D51 row, N16, Later, sources)
- `.ai/specs/2026-12-02-vereino-volunteer-duty-sign-up.md` (new)
- `.ai/specs/changelog/2026-12-02-vereino-volunteer-duty-sign-up/2026-12-02-initial-draft.md` (new)
- `.ai/runs/2026-12-02-issue-1079-volunteer-duty-spec.md` (this log)

## Commands and results

- `yarn spec-questions:check` — "Spec Open Questions are valid"
- `yarn spec-changelogs:check` — "Spec changelogs are valid"
- `yarn format:check` — "0 unformatted" (`.ai/` Markdown is outside its globs)
- `yarn guard` — "No blocking findings."
- `yarn verify` not run: the change is Markdown under `.ai/` only; the spec steps of the gate were run directly and CI runs the full gate.

## Open problems

- Q-VD04 (lawyer) and Q-VD05 (retention) need the owner before duties are switched on at a real club; Q-VD06a gates phase 1 and Q-VD06b phase 5.

## Next steps

- When the spec PR merges: file one story per phase with `om-backlog` (SDLC labels + `cezar`) and update the epic #1074 checklist.

## Lessons recorded

None.
