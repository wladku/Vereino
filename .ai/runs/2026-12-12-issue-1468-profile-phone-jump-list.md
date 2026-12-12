# Run: issue #1468 — profile on the phone: jump list, neutral medical status for a guardian who does not train

- **Trigger:** cezar `vereino-issue` run `55655531-86d8-4ba0-bc67-ffff93653cb8` (label `cezar` on #1468), skill `om-auto-fix-issue`.
- **Issue:** #1468 (filed from the phone review #1458). **Branch:** `feat/issue-1468-profile-phone-jump-list`.
- **Spec gate:** `direct` — a small member-page layout change, no new contract, schema or module.

## Goal

1. A jump list under the title of `/club/profile` on a phone (Details · Consents · Wards · Notifications · Account),
   each link ≥ 44 px, landing on its section with the heading in view.
2. The blocking question of the issue was answered by the owner on 2026-12-12: do **not** collapse "My consents" and the
   own medical block of an adult guardian who takes part in no group; keep them open and only remove the red status.

## Steps

1. Duplicate guard: no other queued or running run for #1468. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. `ProfileJumpList` (`people/components/club/ProfileJumpList.tsx`), rendered first on the page, `sm:hidden`. Links
   target section ids (`PROFILE_SECTION_IDS`) added to the details, guardian consents, own consents, wards and password
   sections and to `web_push`'s "Notifications" section; every target carries `scroll-mt-4`. "Consents" points at the
   guardian's consents in the form for a guardian, otherwise at "My consents"; "Wards" only for a guardian;
   "Notifications" only while the push section is in the DOM (it renders nothing without `web_push.use`), followed with
   a `MutationObserver` because the section comes from an injection widget that mounts later.
3. `MedicalSection` gets `neutralWhenMissing`; `ClubProfilePage` passes `profile.isParticipant !== true`. A red status
   (missing or expired) then shows a `neutral` tag; orange and green stay. `data-medical-status` keeps the server's
   status; the new `data-medical-tone` carries the tag tone. The ward page is unchanged.
4. i18n keys `people.club.profile.jump.*` in `en.json` and `pl.json`.
5. Integration test `ISSUE-1468-profile-jump-list` (guardian without a group and adult participant, 375 px, pl + en,
   light + dark axe, ≥ 44 px links, heading in viewport after each jump, hidden from `sm` up).

## Decisions

- Server payload not changed: `ownConsents` and `medical` stay for every adult (owner: keep them open); the client
  already had `isParticipant`.
- Only red is neutralised, following the owner's "remove only the red status".
- The header of `/club` is not sticky, so `scroll-mt-4` is enough for the heading to land in view.

## Files

- `packages/app/src/modules/people/components/club/ProfileJumpList.tsx` (new)
- `packages/app/src/modules/people/components/club/ClubProfilePage.tsx`
- `packages/app/src/modules/people/components/club/MedicalSection.tsx`
- `packages/app/src/modules/people/components/club/OwnConsentsSection.tsx`
- `packages/app/src/modules/web_push/components/ProfilePushSection.tsx`
- `packages/app/src/modules/people/i18n/en.json`, `pl.json`
- `packages/app/.ai/qa/tests/people/ISSUE-1468-profile-jump-list.spec.ts` (new)

## Commands and results

- `yarn generate && yarn typecheck`: green.
- `yarn format`: 1 file reformatted (class order).
- `yarn test:integration:vereino --filter ISSUE-1468`: first run failed — the test expected no "Notifications" link, but
  the push section is on the page in the test environment (`Received: [Dane, Zgody, Podopieczni, Powiadomienia, Konto]`);
  the expectation now includes it and its jump. Second run: `1 passed (1.9m)`.
- `yarn test:integration:vereino --filter E20-S12` (touch targets incl. `/club/profile`): `1 passed (2.1m)`.
- `yarn verify`: failed at `lint` (`@typescript-eslint/no-confusing-void-expression` in `ProfileJumpList.tsx` and the
  test); fixed with braces, `yarn verify --from lint`: all 23 steps passed. `yarn typecheck:qa` green, `yarn guard`: no
  blocking findings.

## Open problems / next steps

- None known.
