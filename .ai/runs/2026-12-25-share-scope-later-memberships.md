# Run: the share scope counts guardianships and memberships that start later

- **Date:** 2026-12-25
- **Trigger:** owner request (cezar task), approved by the owner on 2026-12-25
- **Branch:** `fix/share-reach-counts-later-memberships`
- **Spec:** `.ai/specs/implemented/2026-11-26-vereino-invitation-link-and-qr.md` (IL-D03)

## Goal

The share scope of an invitation link (IL-D03) counts what a guardian's account reaches from today on: guardianships
and participant memberships that start later count like current ones, as staff roles already did (`hasStaffRole`);
ended ones do not.

## Steps

1. Read `shareSubjectOf` and its callers: `pendingFamilies` (`invitation-links.ts`), `bulkInvitationPlanWithHeld`
   (`bulk-invitations.ts`), `authorizeCoordinator` (`person-accounts.ts`) and `people.persons.share_invitation`
   (`commands/accounts.ts`).
2. `shareSubjectOf`: the guardianship read drops `validFrom <= today`; the participant groups of the wards and the
   guardian are read with the new optional `includeLater` of `ParticipantGroupFilter` (implemented in
   `groups/services/membership-contribution.ts`: it drops `validFrom <= today` from the membership read).
3. Checked the other sites:
   - `person-accounts.ts` (`authorizeCoordinator`) and `bulk-invitations.ts` (the coordinator's plan) decide through
     `shareSubjectOf`, so they follow the rule with no change of their own.
   - The guardianship reads at `pendingFamilies` and `bulkInvitationPlanWithHeld` select the candidate families of the
     children in today's groups; they decide nothing about reach (each candidate passes `shareSubjectOf`), so they keep
     the "active today" filter. Counting later guardianships there would only add families to the lists.
4. Integration test: a second test in `TEST-IL03` — guardianships and memberships starting later outside Żaki
   (refused for the coach and the coordinator, absent from the pending list and the coordinator's bulk plan, allowed for
   the administrator), starting later inside Żaki (allowed and listed), and ended ones outside (not counted).
5. Spec note on IL-D03 and a changelog file; lesson `reach-checks-count-what-starts-later`.

## Decisions

- An optional filter field instead of a change to the default of `participantGroups`: the lists and counters that use it
  (pending list, bulk selection, joined counter) stay on today's groups. The field is additive to an in-app DI type; no
  migration, dependency or public contract change.

## Files changed

- `packages/app/src/modules/people/services/invitation-links.ts`
- `packages/app/src/modules/people/services/membership-contribution.ts`
- `packages/app/src/modules/groups/services/membership-contribution.ts`
- `packages/app/.ai/qa/tests/people/TEST-IL03-invitation-link-scope.spec.ts`
- `.ai/specs/implemented/2026-11-26-vereino-invitation-link-and-qr.md`,
  `.ai/specs/changelog/2026-11-26-vereino-invitation-link-and-qr/2026-12-25-share-scope-later-memberships.md`
- `.ai/lessons/reach-checks-count-what-starts-later.md`

## Commands and results

- `yarn typecheck`: passed.
- `yarn lessons:check`: valid.
- `yarn test:integration:vereino --filter TEST-IL03`: 2 passed (3.8m). A first run failed in the test's own setup: a guardianship cannot be created with a last day in the past (409); the test now creates it and ends it through `POST /api/people/guardianships/{id}/end`.
- `yarn verify`: all 23 steps passed (`lint` first failed only on the local, ignored Playwright HTML report under `.ai/qa/test-results/`; removed and resumed with `--from lint`).
- `yarn guard`: no blocking findings.

## Open problems / next steps

None known.
