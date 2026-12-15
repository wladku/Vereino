# Run: training outlines in the person data export (#1638)

- **Trigger:** Cezar run `29dce068-6ba2-47ac-a273-44082cd7b924` (`vereino-issue`, `om-auto-fix-issue`), issue #1638 (owner, label `cezar`).
- **Spec:** `.ai/specs/2026-11-23-vereino-training-outlines-and-medical-expiry.md` (REQ-O04, *Security* → *Export and anonymisation*); person data export spec DD-X01, #1409 (extra contributors).
- **Branch:** `feat/issue-1638-training-data-export`.

## Steps

1. Duplicate guard: no earlier queued/running run for #1638. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Read the contract (`people/services/data-export.ts`, `people/lib/data-export.ts`) and the `lifts` contributor as reference.
3. Added the pure row mappers `training/lib/data-export.ts` (100 % unit-tested in `lib/__tests__/data-export.test.ts`) and the contributor `training/services/data-export-contribution.ts`, registered in `training/di.ts` as `people.dataExport.training`.
4. Integration test `packages/app/.ai/qa/tests/training/ISSUE-1638-training-data-export.spec.ts`.
5. `docs/compliance/data-subject-requests.md` names the sections; spec changelog file `2026-12-16-issue-1638-data-export-contributor.md`.

## Decisions

- `training` stays outside `DATA_EXPORT_CONTRIBUTOR_MODULES` (the issue forbids changes to `people/services/data-export.ts`); the #1409 path stamps its sections with the module id `training`.
- Both sections are always emitted (empty for a person without outlines), as the issue's acceptance asks; other contributors drop empty sections, so this is local to `training`.
- RoPA activity A16 for both sections (the shared outline library names authors and their terms; outlines themselves are coaching content).
- `originCredit` is left out (it may name another club's author, art. 15(4)); the row says `copiedFromLibrary` instead. Images are exported as attachment ids only (no bytes, no owner outline id).
- `publishedVisibility` is shown only while `publishedEntryId` is set.
- The name consent (`publishNameConsentAt`) is `people`'s and already in the subject record; `training` does not read `people` tables (no cross-module reads).
- Only live outlines (`deleted_at is null`), like the `activities` and `club_core` contributors.

## Commands and results

- `yarn jest src/modules/training/lib/__tests__/data-export.test.ts` — 7 passed.
- `yarn generate` — ok.
- `yarn test:integration:vereino --filter ISSUE-1638` — `1 passed (2.6m)`.
- `yarn verify` — all 27 steps passed. Lint warned once on `exportParts` (`?? []` on a non-optional type); the parameter became `Partial<OutlineParts>` (type-only, no runtime change), the unit test still covers 100 %, and a second full `yarn verify` passed all 27 steps.
- `yarn guard` — no blocking findings.

## Open problems / next steps

- None known.
