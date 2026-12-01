# Run: fix #1005 — a staff-recorded image consent looked granted to the guardian

- **Trigger:** cezar `vereino-issue` run (task `6bfb63df-1646-476e-b366-1cf971becf4b`), issue labelled `cezar` on 2026-12-01.
- **Issue:** #1005 (bug, priority-medium, risk-low), found in post-merge QA of #896.
- **Branch:** `fix/issue-1005-staff-image-consent-display`
- **Spec:** `.ai/specs/implemented/2026-11-26-vereino-event-photos-and-image-consent.md` (BR-I04, BR-I05) — no spec change; display fix plus one owner re-grant rule.

## Goal

An image grant staff recorded for a guardian (before #896, or through an import) never counted for publishing (BR-I04), yet the ward page showed it as "Udzielona … przez: Administrator klubu" with the switch on, and B-10 as "udzielona". Show it as recorded by the club and not enough for photos, and let the guardian (or the adult) give their own grant in one step.

## Root cause

1. The member pages and B-10 render `consent.granted` without the BR-I04 author check.
2. `applyConsentChanges` treats granting a granted consent as no change (P-08), so the guardian switching on over a staff grant would have kept the staff author: `imagePublishable` stayed false.

## Steps and decisions

- `lib/image-consent.ts`: `imageGrantCounts` (owner's grant or carry-over), `imageGrantNotCounting` (API view, usable on the client) and `ownerImageGrantBase` — when the owner grants `image` over a grant that does not count, the command starts from "not given", so the owner's grant is recorded as a new decision with a consent event. Applied in `people.guardianships.set_consents`/create/update (via `changeConsents`) and `people.persons.set_own_consents`. Anything else is unchanged (adult own grant, carry-over at 18, staff withdrawal rules).
- Ward page (`ImageConsentSection`): with `notCounting` the switch is off, the state line reads "Wpisana przez klub {date} — nie wystarcza do publikacji zdjęć" and a hint asks the guardian to give it themselves. The guardian's row counts only for their own `byPersonId`; the adult's own section uses `ownImagePublishable`.
- Profile ward list (`ConsentList`, `imageOwner`) shows a warning tag; the Today summary no longer counts the club grant.
- B-10: guardianship card badge (warning, "wpisana przez klub {date}, nieważna dla zdjęć — poproś opiekuna…"); adult own consents panel shows the same for a staff-authored grant (`byRole` set).
- No data migration: switching off existing staff grants is a data decision (Ask First, as the issue says). The grant confirm dialog wording was left as is (the switch gives at once, no dialog on this page).

## Files

- `packages/app/src/modules/people/lib/image-consent.ts`, `lib/__tests__/image-consent.test.ts`
- `packages/app/src/modules/people/commands/guardianships.ts`, `commands/own-consents.ts`
- `packages/app/src/modules/people/components/club/{ImageConsentSection,ClubWardPage,OwnConsentsSection,ConsentList,ClubProfilePage,ClubTodayPage,member-client}.tsx|ts`
- `packages/app/src/modules/people/components/{GuardianshipsPanel,OwnConsentsPanel}.tsx`
- `packages/app/src/modules/people/i18n/{en,pl}.json`, `README.md`, consent route descriptions
- `packages/app/.ai/qa/tests/people/ISSUE-1005-staff-recorded-image-consent.spec.ts`

## Commands and results

- `npx jest src/modules/people/lib/__tests__/image-consent.test.ts --coverage` → 23 passed; `image-consent.ts` 100 % lines/branches/functions.
- `yarn typecheck`, `yarn typecheck:qa` → clean; eslint on changed files → 0 errors (5 pre-existing warnings).
- Integration and gate: see the Progress section below.

## Progress

- `yarn test:integration:vereino --filter ISSUE-1005` → first run failed at `yarn build` ("Expected ',', got 'ident'": an apostrophe added inside a single-quoted OpenAPI description in `api/me/consents/route.ts`); fixed, rerun → 1 passed (1.2m).
- Related ids on the changed commands: TEST-I01 → 1 passed; TEST-I02 → 1 passed; TEST-L11 → 2 passed.
- `yarn verify` → all 25 steps passed. `yarn guard` → no blocking findings.

## Open problems / next steps

- Existing staff-recorded grants stay in the data; whether to switch them off is the owner's call (issue Notes).
