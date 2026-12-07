# Run: tighten who may take a guardian's invitation link (#1259)

- **Trigger:** Cezar run `4f959690` (`om-auto-fix-issue`), queued by the owner on 2026-12-07 with the fix direction they chose.
- **Issue:** #1259 · **Branch:** `fix/issue-1259-fail-closed-acting-role` · **Spec:** `.ai/specs/implemented/2026-11-26-vereino-invitation-link-and-qr.md` (IL-D03)

## Goal

A coach or coordinator takes a guardian's personal invitation link (and sees the family in the pending list) only when
everything the activated account reaches lies in their own reach. The club administrator is unchanged.

## What the code now requires (coach or coordinator)

1. The guardian has at least one active ward, read from the guardian's active guardianships (not from group rows).
2. Every active ward is in at least one live participant group on the day, and every one of those groups is a coached
   group or a group of a coordinated section.
3. The guardian holds no participant membership of their own (owner decision 2026-12-07: no exception for adult
   participants who are guardians).
4. The guardian holds no current or future staff role (unchanged).

## Steps

1. Duplicate guard: no other queued or running run for #1259. Claimed the issue (assignee, `in-progress`, claim comment).
2. `lib/invitation-links.ts`: new `ShareSubject` type (wards with their groups, own groups, staff role);
   `shareActingRole(reach, subject)` applies the rules above.
3. `services/invitation-links.ts`: `wardGroupsOf` replaced by `shareSubjectOf`, which reads the active guardianships,
   keeps the active wards (`personActive`), reads the participant groups of the wards and the guardian in one call and
   the staff role. `pendingFamilies` and `people.persons.share_invitation` both use it, so list and link agree.
4. Unit tests (`lib/__tests__/invitation-links.test.ts`): ward in no group, second group of one ward outside the reach,
   own membership in and outside the reach, plus the earlier cases on the new signature.
5. TEST-IL03: three more invited guardians of a Żaki child — one also guarding a child in no group, two who are
   participants themselves (in Żaki, in the pool group) — absent from the coach's and the academy coordinator's list,
   404 for both, 200 for the administrator.
6. Spec: one note under the decision table (IL-D03 wording unchanged) and a changelog file.

## Decisions

- The guardian's own memberships are read with the same `participantGroups` call (live groups, active on the day), so
  no new method on the `groups` contribution contract was needed (no Ask First item).
- Without the `groups` module every ward has no group, so a coach or coordinator is refused (fail closed, as before).

## Files changed

- `packages/app/src/modules/people/lib/invitation-links.ts`
- `packages/app/src/modules/people/lib/__tests__/invitation-links.test.ts`
- `packages/app/src/modules/people/services/invitation-links.ts`
- `packages/app/src/modules/people/commands/accounts.ts`
- `packages/app/.ai/qa/tests/people/TEST-IL03-invitation-link-scope.spec.ts`
- `.ai/specs/implemented/2026-11-26-vereino-invitation-link-and-qr.md`, `.ai/specs/changelog/2026-11-26-vereino-invitation-link-and-qr/2026-12-07-issue-1259-share-subject.md`

## Commands and results

- `yarn workspace @vereino/app jest src/modules/people/lib/__tests__/invitation-links.test.ts`: 20 passed.
- `yarn typecheck` (after `yarn generate`): green.
- `yarn test:integration:vereino --filter TEST-IL03`: 1 passed (1.7 m).
- `yarn test:integration:vereino --filter TEST-IL02` (the coach's and coordinator's own path, unchanged): 1 passed (1.7 m).
- `yarn verify`: first run failed at `lint` (`restrict-template-expressions` on a number in the new unit test's
  template literal); fixed with `String(index)`, `yarn verify --from lint` then passed all remaining steps (generate,
  typecheck, typecheck:packages and typecheck:qa had passed in the first run).
- `yarn guard`: no blocking findings.

## Open problems / next steps

- None in code. The issue's remaining acceptance items (security re-review of the PR, advisory publication) are the
  owner's.
