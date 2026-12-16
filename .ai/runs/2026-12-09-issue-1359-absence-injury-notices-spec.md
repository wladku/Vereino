# Run: #1359 — spec for absence and injury notices, decision record D-059 and brief update

- **Trigger:** cezar task `2f1c8316` (workflow `vereino-issue`, skill `om-auto-fix-issue`), issue #1359 labelled `cezar` (epic #1358, E44).
- **Issue / spec:** #1359; new spec `.ai/specs/implemented/2026-12-09-vereino-absence-and-injury-notices.md` (Draft); decision `.ai/specs/research/decisions/D-059-absence-and-injury-notices.md`.
- **Branch:** `docs/issue-1359-absence-injury-notices-spec`.
- **Route:** `spec-pr` (docs only, design only; no code, no migration).

## Steps

1. Duplicate guard: the runs API listed only this run for #1359. Issue and epic authored by the owner (`OWNER`). Claimed the issue (assignee, `in-progress`, `🤖` claim comment naming this run, worktree and branch).
2. Read D-006, D-022, D-026, D-029, D-034, D-038, D-050, D-054, D-056 (format), the product brief, `SPEC-000-template.md`, the grant settlement spec (style) and the "excused" rule in the SZSP and training specs.
3. A read-only subagent surveyed the `activities`, `people`, `groups`, `web_push` and `account_links` code. Findings that shaped the spec:
   - a declaration is `yes`/`no`/`unknown` with no reason, one session at a time, closed at the start (`writeDeclaration`, `lib/policy.ts`);
   - "excused" already exists as a derived status: a final `no` declared before the start (`pzpnAttendanceStatus`, `szspMappedStatus`). Writing notices as linked declarations therefore makes every report count them without any change;
   - coaches get no notification about declarations; coach units do not depend on attendance; there is no per-person attendance percentage report;
   - no person-level absence range exists anywhere; the medical expiry date (D-038) is the precedent for health data (encrypted, consent, read log).
4. Wrote D-059. Product brief: sources, a decision summary bullet, a scope line, row D59.
5. Wrote the spec (Draft): REQ-AN01…AN12, DD-AN01…AN10, one new table and one new column in `activities` (no new module), API and command contracts, 13 integration tests, two phases, Open Questions Q-AN01…Q-AN11 with recommended defaults; Ask First item Q-AN11.
6. Added the spec changelog entry. Checked the event and feature ids against `activities/events.ts`, `groups/events.ts` and `activities/acl.ts`, and fixed them (`activities.attendance.declare`, `activities.occurrence.generated` and `activities.occurrence.updated`).
7. A shell `cd` left the changelog entry under `packages/app/src/modules/.ai/`; moved it to `.ai/specs/changelog/` and removed the stray directory before committing.

## Decisions

- Notices stay in `activities` and become linked "no" declarations (DD-AN01, DD-AN02). This keeps one rule for "excused" and needs no change to SZSP, the CSV or the reports.
- The defaults keep health data to a minimum and reuse the existing rules: three categories, an encrypted note of at most 200 characters, no backdating, a ward's notices follow the declaration policy, and the category and note are kept for 30 days.
- No rendered mockups: the spec has text mockups, and the PR is design only.
- No backlog rows added: the stories are cut after the owner answers.

## Files changed

- `.ai/specs/research/decisions/D-059-absence-and-injury-notices.md` (new)
- `.ai/specs/product-brief.md`
- `.ai/specs/implemented/2026-12-09-vereino-absence-and-injury-notices.md` (new)
- `.ai/specs/changelog/2026-12-09-vereino-absence-and-injury-notices/2026-12-09-initial-draft.md` (new)
- this run log

## Commands and results

- `yarn spec-questions:check`, `yarn spec-changelogs:check`, `yarn format:check`: passed.
- `yarn verify`: see the PR body.

## Open problems / next steps

- The owner answers Q-AN01…Q-AN11 and the Ask First item on the PR. The spec then goes to `Ready for implementation` and the phase stories are filed.
- Lawyer list: Q-AN05 (legal basis, information text, who reads the note) and Q-AN06 (retention).
- D-057 and D-058 are not in the repository on this branch, so the brief's source line names D-059 separately.
