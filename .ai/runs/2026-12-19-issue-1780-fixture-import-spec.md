# Run — spec for the fixture import from a file or a paste (#1780)

- **Goal and trigger:** cezar run `7141b59b` of workflow `vereino-issue` for #1780 (E58-S01; epic #1779, gap analysis P9). The run writes the design only, makes the club spec consistent on the format and opens a ready docs PR. It does not implement anything.
- **Spec:**
  - `.ai/specs/2026-12-19-vereino-fixture-import.md` (new, `Draft`);
  - REQ-039 rows of `.ai/specs/2026-10-20-vereino-club-management.md`, edited.
- **Branch:** `docs/issue-1780-fixture-import-spec`.

## Steps

1. **Duplicate guard.** The one other run for #1780 (`e229e04a`) was created later (21:28Z against 21:08Z) and was already cancelled, so this run went ahead. It claimed the issue: assignee, `in-progress`, and a `🤖` comment naming the run, worktree and branch.
2. **Read the context:**
   - gap analysis P9;
   - #593 with the owner decisions of 2026-11-24, 2026-11-26 and 2026-12-19;
   - epic #1779;
   - club spec REQ-039, V-14, the fixtures page and API rows, the data model row, TEST-054 and AC-039;
   - the spec template, `om-spec-writing` (`--autonomous`) and `.ai/guides/spec-delivery.md`.
3. **Re-checked the code references on current `main` `7bf8f5308`** (an Explore subagent, read-only):
   - `activities/data/entities.ts:40` still says the fixture fields "arrive with their stories", and `external_fixture_id` does not exist;
   - matches are one-off activities written by `writeOneOffEvent` (`activities.events.create`);
   - conflicts come from `findConflicts`, including the facility `occupancyProvider` in `preview` and `save` modes;
   - sessions move through `activities.occurrences.update`, and the `notify-occurrence-moved` subscriber tells the families;
   - external teams have no lookup by name;
   - the family import has a hardened CSV/XLSX reader (`people/lib/import-*.ts`, jszip + fast-xml-parser);
   - the coordinator role holds `activities.manage` with section scope;
   - no TEST-054 test exists.
4. **Wrote the spec.** The format follows the owner's decision: a template or a paste, with no ICS.
5. **Made the club spec consistent.** Edited:
   - REQ-039, which now drops "ICS or CSV" and links the new spec;
   - the fixtures page row, which is now `/club/fixtures`;
   - the API row, which now has preview and commit and no `format: ics|csv`;
   - the `external_fixture_id` index row;
   - TEST-054, which now uses a CSV template;
   - the AC-039 gap note.

   Added one changelog file per spec.
6. **Added the lawyer item L-FI01** (portal terms §VII.3) to `docs/compliance/legal-verification.md` under *Blocks only a later release*.
7. **Review.** A fresh-context subagent reviewed the spec (`om-spec-writing` step 8); the findings and fixes are under *Review*.

## Decisions

- **Dedicated spec instead of patching REQ-039 in place.** The issue allowed either. The design (key, preview, conflicts, paste parser, moved rule, undo) is too large for rows of the club spec.
- **The stored fixture key `external_fixture_id`** is an Ask First migration (Q-FI01), not decided. A key derived on every read would duplicate a match that was moved by hand or whose opponent was renamed.
- **Stateless preview and commit with a `previewHash` over the kept rows.** There is no staging table and no stored file. At most 200 rows, and the commit classifies the rows again under the schedule lock.
- **Our team detected as the name in every row.** This needs no new group field.
- **The CSV/XLSX reader moves to `@vereino/core`** because a second module now consumes it (AGENTS.md rule). It is framework-free and runs in the browser, too.
- **Open questions with recommended defaults:**
  - Q-FI02: who imports;
  - Q-FI03: a fixture without a time;
  - Q-FI05: postponed matches;
  - Q-FI06: matches missing from a later file;
  - Q-FI08: no notification for new matches.
- **Questions that block:** Q-FI01 (Ask First) blocks every phase, and Q-FI04 (the owner's paste sample) blocks phase 3.

## Results

- `yarn spec-questions:check` and `yarn spec-changelogs:check` passed.
- `yarn verify`: see the PR body.
- No integration test ran: the change is docs only and adds or edits no test.

## Review

A fresh-context subagent reviewed the spec (`om-spec-writing` step 8). It confirmed the cited code facts and reported 12 findings. All 12 were applied:

1. **Critical — reader location.** The reader runs in the browser (`people/components/imports/ImportUpload.tsx` is a client component), and the foundation barrel exports server services. The reader now moves to `@vereino/core`, together with `jszip` and `fast-xml-parser`, which is Ask First in Q-FI01. The move ships as its own phase 0 refactor PR.
2. **Critical — "one transaction".** Calling `activities.occurrences.update` inside the import would wait on its own `lockSchedule` from a second connection. Its body is now extracted into a `moveSession` helper that runs on the import's EntityManager. Opponents are created before the lock, and they survive a failed commit and an undo.
3. **High — conflicts.** The commit checks all kept rows in one `findConflicts('save')` pass, plus the opening hours, before writing, and answers `fixture_conflict` with the full list.
4. **High — postponed matches.** The moved rule moved into phase 1. A past D′ also counts if the match is still planned with no attendance or score.
5. **High — the key.** The key is now `date|H or A|opponent`, so our own team's spelling no longer changes it.
6. **Medium — another section.** A coordinator of another section gets 403 `scope_denied`, not 404.
7. **Medium — adoption.** Adoption is its own classification, `adopted`, with rules for a match with no opponent and for two candidates. Its undo clears the key.
8. **Medium — opponent names.** When two external teams share a name, the oldest one is picked deterministically.
9. **Medium — the hash.** The hash covers kept rows only, and the commit is disabled when `providerFailed`.
10. **Medium — past rows.** `past` now means the match's start is before now, not its date before today.
11. **Low — team not detected.** When no team is detected, the preview answers 200 with `ourTeam: null`.
12. **Low — loose ends.** Gathering and confirm-by are null, the undo uses the platform route, and `moveSession` keeps the activity's own fields.

The phases are now: 0 reader move, 1 template import with the moved rule, 2 undo, 3 paste.

## Open problems / next steps

- The owner answers Q-FI01 (Ask First) and the defaulted questions. Q-FI04 is needed before phase 2.
- After approval, the stories for phases 0–3 are filed under E58 #1779.
