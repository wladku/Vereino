# Run — issue #1403: full clickable addresses with copy and share

- **Trigger:** cezar `vereino-issue` run, `issue.labeled` on #1403 (owner feedback, 2026-12-10), skill `om-auto-fix-issue`.
- **Branch:** `feat/issue-1403-full-clickable-addresses-copy-share`
- **Spec gate:** `direct` — a UI improvement with the owner's acceptance criteria in the issue; the only contract changes are additive response fields (root `BACKWARD_COMPATIBILITY.md` §1 "Prefer additive").

## Goal

Every staff screen that shows an address meant to be opened by or sent to parents shows it in full (origin included, the
club's own address under D-036/DD-M02), as a link that opens in a new tab, with **Copy** and, where the phone offers a
share sheet, **Share**; while it does not work yet, the address it will have shows greyed out with the reason. Starts
with the publication page (`/backend/club/publication`), which showed only `/p/<slug>`.

## Steps

1. Duplicate guard: no other queued/running run for 1403. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. Audit (Explore subagent, read-only) of staff surfaces with shareable addresses — results in the table below.
3. `@vereino/core` `club-url.ts`: `ClubAddressBase`, `clubAddressBase(env)`, `clubPageAddress(base, slug, path, fallbackOrigin)`, `clubPathAddress(base, path, fallbackOrigin)` (unit tests, 100 %).
4. `@vereino/ui`: `ShareableAddress` / `ShareableAddressView` + `shareable-address-model.ts` (copy, Web Share with copy fallback, `AbortError` = cancelled, toasts through `notify`, `useSyncExternalStore` so the server markup has no Share button); labels from the new shared `foundation.address.*` keys (unit tests, 100 %).
5. `GET/PUT /api/club_core/settings` returns `addressBase` (`VEREINO_CLUB_DOMAIN`, `APP_URL`) so the panel can build the address live as the slug is typed; `GET /api/activities/club-events/{id}` returns `publicUrl`; `GET /api/open_events/events/{id}` returns `signupUrl` and `clubPageEnabled`.
6. Screens switched to `ShareableAddress` (see table). Help text of the slug field rewritten in plain language (en, pl).
7. Older tests that asserted the removed testids/relative hrefs updated (E06-S05, E02-S05); new `ISSUE-1403-full-club-page-address`.

## Audit — staff surfaces checked

| Surface | Before | After |
|---|---|---|
| Publication page (`club_core/components/PublicationForm.tsx`) | bare `/p/<slug>` + "Preview" | full address under the slug field, live while typing; link + Copy + Share; greyed with reason while off/unsaved |
| Section public panel (`SectionPublicPanel.tsx`) | "Open the public page", relative | full address, link + Copy + Share; greyed with reason until the section is public and the club page is on |
| Place form, public calendar (`PlaceForm.tsx`) | text "opens at /p/…" | full address, live; link + Copy + Share once saved with a public schedule and the page shows the places calendar |
| Group record (`groups/components/GroupRecord.tsx`) | "Public preview", relative | full section address, link + Copy + Share |
| Club event record, admin (`activities/components/ClubEventRecord.tsx`) | "Public page", relative | full address (server `publicUrl`), link + Copy + Share |
| Club event page, club (`activities/components/club/ClubEventDetailPage.tsx`) | "Public page", relative | same as above |
| Open event set-up, club (`open_events/components/club/OpenEventSetupPage.tsx`) | no address | sign-up form's full address, greyed with reason until page on + event public + sign-up on |
| Outline library entry (`training/components/club/LibraryEntryPage.tsx`) | "Public page", relative | full address, link + Copy + Share |
| Group sign-up code (`enrolment/components/club/GroupSignUpCode.tsx`) | full URL, QR, copy, share | unchanged (already compliant) |
| Invitation link (`people/components/InvitationShareDialog.tsx`) | full URL, QR, copy, share | unchanged (already compliant) |
| Order campaign / coach payments share text | full URL inside a copy text | unchanged (copy text, not an address field) |
| Thread / session share text (`communication/components/ThreadRecord.tsx`) | full URL inside a copy text | unchanged |
| Duties / lifts summaries | member `/club/…` links in copy texts | unchanged (members-only, sign-in) |
| Facility rental request links | no staff surface shows them | — |

## Decisions

- The full address is built by one pure function in `@vereino/core` on both sides: the server where it already knows the
  path (club events, open events) and the browser where the slug is typed live (publication, place), from `addressBase`.
- `APP_URL` and the club domain are public facts of the instance (every club link shows them), so exposing them to the
  admin panel leaks nothing tenant-specific.
- The order campaign link uses `new URL(request.url).origin` rather than `clubOrigin` — outside this issue, noted as a follow-up.

## Commands and results

- `yarn workspace @vereino/core test` — pass, 100 % coverage (`club-url.ts` 100/100/100).
- `yarn workspace @vereino/ui test` — 338 pass, 0 fail, 100 % coverage.
- `yarn typecheck`, `yarn typecheck:packages`, `yarn typecheck:qa`, `yarn lint` (0 errors), `yarn format:check` — clean.
- `yarn test:integration:vereino --filter ISSUE-1403` — 1 passed (1.7 m).
- E06-S05, E02-S05, J-001 — see the PR body.

## Open problems / next steps

- Follow-up: payment order campaign links use the request origin instead of the club's own address.
