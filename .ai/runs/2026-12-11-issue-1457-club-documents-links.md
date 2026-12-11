# Run — issue #1457: club rules and privacy-policy links on the public page and the sign-up form

- **Trigger:** Cezar run `e6017a0f-42ff-421d-9ea1-f11cbb4e60cb`, label `cezar` on #1457 (owner-filed), skill `om-auto-fix-issue`.
- **Issue:** #1457 — refs #195 (footer links), #469 (default privacy notice), E26 sign-up form (#799).
- **Spec:** none changed (minor UI change over existing settings; route `direct`).
- **Branch:** `feat/issue-1457-club-page-regulations-links`.

## Steps

1. Duplicate guard: no other run for #1457. Claimed the issue (assignee, `in-progress`, `🤖` claim comment with the check result).
2. Check (issue step 1): the club already has both settings, `rulesUrl` and `privacyPolicyUrl` on B-03 `/backend/club/publication` (#195, `club_core_settings`). The P-01 footer linked to the rules when set and always to the privacy policy (own URL, else `/p/<slug>/privacy`). The E26 form showed the rules link under the rules consent, the privacy link only inside the collapsed information text. **No migration needed**, so step 2 was built.
3. Footer rules and privacy links open in a new tab (`target="_blank"`, `rel="noopener noreferrer"`) in all five public frames: `club_core` `PublicFrame`, `enrolment` `PublicEnrolmentFrame`, `facilities` `PublicFacilitiesFrame`, `open_events` `PublicOpenEventFrame`, `activities` `PublicSessionView`.
4. `enrolment` `ApplyForm`: new `PrivacyPolicyLink` shown directly under the privacy consent (testid `enrolment-privacy-policy`, now with `data-source`), moved out of the collapsed information text.
5. `club_core` `PublicationForm` (B-03): an information `Alert` (`publication-links-hint`) above the form lists the saved links still empty; new keys `club_core.publication.linksHint.*` in en and pl.
6. New integration test `club_core/ISSUE-1457-club-documents-links.spec.ts`; `E19-S03` no longer clicks the footer privacy link (now a new tab) but checks `target` and opens the notice with `goto`.

## Decisions

- New tab for every footer document link, including the default notice, so a started sign-up form is never left (issue step 4); applied to all public frames for consistency, not only P-01.
- Polish labels: the footer already says „Regulamin” and „Polityka prywatności”; the form's privacy link reuses „Polityka prywatności”; the rules link keeps „Przeczytaj regulamin klubu”.
- The open-event signup form (`open_events`) is outside the issue and unchanged.

## Commands and results

- `yarn test:integration:vereino --filter ISSUE-1457` (first run) — failed at line 93: `Expected: 200 Received: 401` (`{"error":"Unauthorized"}`): `signInBrowser` ended the admin's API token (lesson `sign-in-browser-ends-the-api-token`). Fixed by taking a fresh token with `getAuthToken` after the sign-in.
- `yarn test:integration:vereino --filter ISSUE-1457` (rerun) — 1 passed (2.5m).
- `yarn test:integration:vereino --filter E19-S03` — 1 passed (1.7m).
- `yarn verify` — all 27 steps passed.
- `yarn guard` — no blocking findings.

## Open problems / next steps

- None known.
