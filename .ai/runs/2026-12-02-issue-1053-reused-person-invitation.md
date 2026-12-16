# Run: issue #1053 — a reused existing person is invited only at their stored e-mail

- **Trigger:** cezar `vereino-issue` task e4e1bb39 (`om-auto-fix-issue 1053`, label `cezar`).
- **Issue / branch:** #1053 (owner-filed from the security report #1032, A04) / `fix/issue-1053-enrolment-invite-stored-email`.
- **Spec:** `.ai/specs/implemented/2026-11-25-vereino-section-sign-up-form.md` (DD-J10, DD-J11, Q-J08); changelog file
  `.ai/specs/changelog/2026-11-25-vereino-section-sign-up-form/2026-12-02-issue-1053-reused-person.md`.

## Steps

1. Duplicate guard (no other run for 1053), claim (assignee, `in-progress`, `🤖` comment naming worktree and branch).
2. Root cause: `enrolment/commands/accept.ts` passed the typed `app.guardianEmail` to `people.persons.create_account`
   for every invitee, including a reused possible duplicate, and created the guardianship of a reused child without
   any check; `create_account` also fills an empty `person.email` with that address.
3. Fix:
   - `people.personDirectory.emailsOf(scope, ids, em?)` (new read, decrypted e-mail of live persons).
   - `enrolment/lib/accept.ts`: `invitationAddress(typed, reused, stored)` and `needsGuardianConfirmation(...)`, unit
     tested.
   - Accept command: a reused invitee is invited only at the stored address (`invitationNote: 'stored_address'` when it
     differs from the typed one); without a stored address no invitation (`'no_stored_address'`). The acceptance
     e-mail to the applicant mentions an invitation only when it went to their address. A reused child gains a guardian
     it does not have yet only with `confirmNewGuardian: true`, else 409 `guardian_confirmation_required` (checked
     before any write).
   - Detail route: each duplicate candidate gains `wardIds` (the candidates it guards today); the accept sheet shows a
     warning with a confirm checkbox (`enrolment-accept-new-guardian`, `enrolment-accept-confirm-guardian`) and the
     result notice names the invitation note (`enrolment-accept-invitation-note`). i18n en + pl.
4. Tests: new `ISSUE-1053-reused-person-invitation` (API: stored address, no stored address, unconfirmed 409 with
   nothing written, confirmed 200; browser: warning shows for a new guardian of an existing child and hides for the
   child's own guardian); TEST-J07 updated (its reused child with a new guardian now sends `confirmNewGuardian`).

## Decisions

- Invite at the stored address rather than refuse when the typed one differs: the invitation reaches the real person,
  and the coordinator sees why. A reused person without a stored address gets no invitation (inviting at the typed
  address would hand the record to the applicant).
- The confirmation is enforced server-side (not only in the sheet), so an API client cannot skip it.
- Contract: additive request field, response fields (`invitationNote`, `wardIds`), new error code and DI method; the
  one behaviour change (reused child + new guardian needs the flag) is what the issue asks, and the only client (the
  sheet) is updated in the same PR.

## Commands and results

- `yarn typecheck` — exit 0.
- `jest src/modules/enrolment/lib/__tests__/accept.test.ts` — 11 passed.
- `yarn test:integration:vereino --filter ISSUE-1053` — first run failed: the sheet's default group was Orliki, so the
  later accept into Orliki answered 409 `participant_already_in_group` (test bug); after picking Żaki explicitly:
  1 passed (1.5m).
- `yarn test:integration:vereino --filter TEST-J07` — 1 passed (1.5m).
- `yarn verify` — first run failed at `lint`: `no-unnecessary-type-conversion` on `String(ewaRecord.userId)` in the new
  test; fixed, `yarn verify --from lint` passed, then a full run: all 25 steps passed.
- The provider usage limit interrupted the run once; cezar autosaved the tree as an unsigned commit, which was rewritten
  as the signed-off fix commit.

## Open problems / next steps

- None known.
