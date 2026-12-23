# Run: #1899 — the administrator reads the invitation e-mail before sending it to every family

- **Trigger:** cezar run `0f75f0ca-6301-430a-bfe1-6b14a96af56f` (workflow `vereino-issue`), issue labeled `cezar` on 2026-12-23.
- **Issue:** [#1899](https://github.com/wladku/Vereino/issues/1899) (epic E53 #1756; finding M8 of the synthetic walkthrough, PR #1887). Owner approval recorded on the issue (2026-12-22).
- **Spec:** `.ai/specs/2026-12-19-vereino-family-invitations-after-import.md` (REQ-FI01 extended; changelog file `2026-12-23-issue-1899-email-preview.md`).
- **Branch:** `feat/issue-1899-admin-reads-invitation-email`.

## Goal

On `/backend/people/invitations`, before **Send**, the administrator opens the invitation e-mail as a guardian receives it: sender, subject and body in the club's language, fictional example recipient, inactive link. The text must come from the same template and catalogue keys as the real e-mail (test); opening the preview creates no account, link or delivery (test); en + pl, keyboard, no horizontal overflow. Out of scope: migration, new route, module, dependency, data-visibility change.

## Steps and decisions

1. Duplicate guard: no other queued/running run for #1899. Claimed the issue (assignee, `in-progress`, `🤖` claim comment naming this run).
2. Found the real e-mail: `people.persons.create_account` → `foundation` `createAccount` → `sendAccountInvitation(..., 'member')`, which renders `memberInvitationCopy` with `renderLocalized(localeForPerson(person, club default))` and sends `InviteUserEmail` as "<club> via Vereino".
3. **No drift by construction:** moved `memberInvitationCopy` and the sender display name (`clubSenderName`) to the pure `foundation/lib/invitation-copy.ts`; `sendAccountInvitation`, `sendInvitationAgain` and the new `memberInvitationPreview` all use them. Unit test `invitation-copy.test.ts` (en, pl, fallback) keeps lib coverage at 100 %.
4. **No new route:** the existing `GET /api/people/invitations/bulk` answers an additive `email` object (`locale`, `senderName`, `from`, `subject`, `preview`, `title`, `body`, `cta`, `hint`) from `bulkInvitationEmailPreview` (club name + club default locale). It reads only the club's name and language; it makes no token and sends nothing. Additive response field: no BC steps (`BACKWARD_COMPATIBILITY.md` §"Prefer additive"). OpenAPI updated. Same feature gate as before; no change to who sees what.
   - Why the club's default language and not each guardian's: the preview is one e-mail for a whole selection; the dialog says that a guardian with another chosen language receives it in that language (`localeForPerson`).
   - Why structured copy instead of the rendered HTML: no new dependency (`@react-email/render`) and the panel renders it with its own accessible components; the copy fields are exactly what `InviteUserEmail` prints.
5. **UI:** `InvitationEmailPreviewDialog` (platform `Dialog`, the app's focus-returning `DialogContent`), button **Preview the e-mail** next to **Send**: From / To (fictional "Anna Example", localized) / Subject, then the e-mail body in the club's language (`lang` set), an inactive button (`role="link"`, `aria-disabled`, no `href`) and a note that the preview sends nothing. i18n keys `people.invitations.bulk.emailPreview.*` in en and pl.
6. **Integration test** `ISSUE-1899-invitation-email-preview.spec.ts` on the TEST-FI01 families: the preview's language follows the club's (en, then pl); no family address or `/reset/` link in the answer; no account and no captured e-mail after the API read and after opening the dialog in en and pl (keyboard open with Enter, Escape closes, focus back on the opener; axe with the dialog open; no overflow at 375 px); then **Send** and every captured e-mail has the preview's subject and sender and contains its title, body, button and hint, plus the real `/reset/` link.

## Files changed

- `packages/app/src/modules/foundation/lib/invitation-copy.ts` (new), `lib/__tests__/invitation-copy.test.ts` (new)
- `packages/app/src/modules/foundation/services/accounts.ts`, `foundation/index.ts`
- `packages/app/src/modules/people/services/bulk-invitations.ts`, `people/api/invitations/bulk/route.ts`
- `packages/app/src/modules/people/components/InvitationEmailPreviewDialog.tsx` (new), `components/BulkInvitationsPage.tsx`
- `packages/app/src/modules/people/i18n/en.json`, `pl.json`
- `packages/app/.ai/qa/tests/people/ISSUE-1899-invitation-email-preview.spec.ts` (new)
- `.ai/specs/2026-12-19-vereino-family-invitations-after-import.md` (REQ-FI01), its changelog file

## Commands and results

- `npx jest src/modules/foundation/lib/__tests__/invitation-copy.test.ts` → 4 passed.
- `yarn generate`, `yarn typecheck` → exit 0.
- `yarn spec-changelogs:check` → valid.
- `yarn test:integration:vereino --filter ISSUE-1899` → `1 passed` (run twice: before and after the design-system fix of the dialog).
- `yarn test:integration:vereino --filter TEST-FI04` (older test of the same page) → `2 passed` (the filter also matches the activities TEST-FI04).
- `yarn verify` → first run failed at `lint`:
  - `foundation/lib/invitation-copy.ts` and its test imported `@open-mercato/shared/lib/i18n/translate` (`no-restricted-imports`, S4.9: pure lib code must not import the platform) → replaced by a local `InvitationTranslate` type that the platform translator satisfies;
  - two `no-confusing-void-expression` arrow handlers → braces.
  Second run failed at `ds:check` (`arbitrary-tailwind`: `max-h-[90vh]`, `grid-cols-[auto_minmax(0,1fr)]`) → `max-h-screen`, a flex row with a `w-16` label. Third run: `[verify] all 27 step(s) passed`.

## Open problems / next steps

- None in scope. The real check at the first club (walkthrough finding M8) stays as the report lists it.
