# Run: participation declarations confirmed in the app — spec (#1654)

- **Trigger**: cezar run `39eaa5d2` (`vereino-issue`), issue #1654 labelled `cezar` by the owner (epic E49 #1650, decision D-066).
- **Branch**: `docs/issue-1654-participation-declarations-spec`
- **Skill**: `om-auto-fix-issue` (feature route, design only → `om-spec-writing --autonomous`) with the repo-local override.

## Goal

One docs-only PR with the Draft spec `.ai/specs/implemented/2026-12-16-vereino-participation-declarations.md` and its changelog file. Every open question gets a recommended default, legal items are marked ⚠ for the batched lawyer list, and the Ask First item is listed for the owner's explicit yes. Nothing is built.

## Steps

1. Ran the duplicate guard: no other queued or running run of #1654. Claimed the issue: assignee, `in-progress`, and a `🤖` claim comment naming this run, the worktree and the branch.
2. Read D-066 from the branch of PR #1652 (not yet on `main`) without editing it. Also read D-022, D-029, D-041 and D-054, and used the D-059 absence notices spec as the style reference.
3. A read-only subagent mapped the existing pieces, and the key facts were rechecked by hand:
   - consent texts: `club_core_club_settings.consent_texts`, no versions;
   - the consent log: `people_consent_events`, append-only, with a wording hash;
   - acceptance timestamps in `enrolment`, `open_events` and `facilities`;
   - guardianships and `personScope`;
   - Today spots, foundation dispatches and the web push allow-list;
   - the print pages;
   - the data export, departure and club data contributors.
4. Market research on the web:
   - Jackrabbit Class: editing an agreed policy makes a new current version and asks families again; an edit before any agreement does not; an agreement history is kept.
   - TeamSnap: waivers are "an acknowledgement" rather than an e-signature; it keeps who agreed and when; it recommends an uploaded physical signature where enforceability matters.
5. Wrote the spec (three phases) and its changelog file. `yarn spec-questions:check` and `yarn spec-changelogs:check` pass.
6. A fresh-context subagent reviewed the spec against the code (see Decisions).
7. `yarn verify` (see Results).

## Decisions

- In code the feature is "documents" and "confirmations", never "declarations". `declaration` already names the attendance declaration (D-006, D-022, `activities_attendances.declared`).
- The design uses a new module `club_documents` rather than new consent kinds. Consent kinds are a closed list with withdrawal semantics; documents are club-defined, versioned and scoped (DD-PD01, DD-PD02). This is Ask First, Q-PD15.
- Who must confirm is computed from the roster at read time, so no request rows or membership subscribers are needed (DD-PD03).
- A missing confirmation is shown only, with no blocking (Q-PD07). There is no new club job, so `ISSUE-629` is unchanged. The print page needs no PDF dependency.
- The fresh-context review found 4 high, 5 medium and 4 low issues, all checked against the code. Every one was applied:
  - **"All clubs":** the list is closed (`account_links/lib/all-clubs.ts` `ALL_CLUBS_MODULES`, `ACTION_KINDS`), so phase 2 extends it.
  - **Group page:** it has no tab spot. A link widget on `vereino:club:group:actions` leads to a status page, as D-059's absences link does.
  - **Sign-up:** it now uses the existing DD-J17 question contract. Its pending answers go in a `club_documents` table, plus one optional `accepted` method, instead of a new column on `enrolment_applications`. The document text comes from a public page, which is a new caller of the D-024 slug lookup (Q-PD15, Q-PD17).
  - **Departure contract:** spelled out. Rows stay after departure, `hasHistory` is false, and `erase` deletes the subject's rows.
  - **Paper confirmations:** gained `recorded_by_person_id`.
  - **Reminders:** a true rolling 3-day limit through `foundationDispatch.existingKeys`, sharing one key namespace with the reminder at publish.
  - **Confirm and publish race:** confirm takes a share lock on the document and checks the current version.
  - **No birth date:** a person with no birth date and no guardian is "no confirmer".
  - **Phases:** the phase 1 and 2 split, its tests and its requirements realigned; added TEST-PD14 and TEST-PD15.
  - **Smaller fixes:** `AppendOnlyEntityBase` lives in `@vereino/db`; Q-PD16 asks about members outside groups; undo and `valid_from` are defined; a new ward spot `vereino:club:ward:sections`.

## Files changed

- `.ai/specs/implemented/2026-12-16-vereino-participation-declarations.md` (new)
- `.ai/specs/changelog/2026-12-16-vereino-participation-declarations/2026-12-16-initial-draft.md` (new)
- `.ai/runs/2026-12-16-participation-declarations-spec.md` (this log)

## Results

- `yarn spec-questions:check`: valid.
- `yarn spec-changelogs:check`: valid.
- `yarn verify`: "all 27 step(s) passed", on the first draft and again after the review fixes.

## Open problems / next steps

- The owner answers Q-PD01…Q-PD14, Q-PD16 and Q-PD17, and the Ask First item Q-PD15, on the spec PR.
- Q-PD01, Q-PD02, Q-PD11 and Q-PD14 go to the batched lawyer list. They block production enablement only.
- After approval, phase 1 is built in its own PR (`om-auto-implement-spec`).
