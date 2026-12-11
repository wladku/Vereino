# Run: issue #1376 — create-club invitation on the club's own address

- **Trigger:** cezar run `f5f22af1-985c-4411-9da3-abfed9ce51db` (workflow `vereino-issue`), skill `om-auto-fix-issue`.
- **Issue:** #1376 (owner-filed bug, `priority-high`, `risk-medium`; #852 staging gate, REQ-M03).
- **Branch:** `fix/issue-1376-create-club-invitation-club-address`.
- **Spec:** `.ai/specs/2026-11-22-vereino-many-clubs-one-instance.md` (REQ-M03, *Risks* row "Platform e-mails and reset origin
  check").

## Goal

`club_core create-club` (shell, no request) built the first administrator's set-password link on `APP_URL`. With
`VEREINO_CLUB_DOMAIN` set it must link to `<slug>.<club domain>`, name the club as the sender, and the administrator must
end on the club's own address after setting the password.

## Steps and decisions

1. Duplicate guard: no other queued/running run for 1376. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Traced the paths that send account e-mail without a request: only `sendAccountInvitation` (create-club, its
   `--tenant/--org` re-invite, and `pilot_register init-operator-scope`, which administers no club and keeps
   `APP_URL`). `seed-pilot` creates invited users with `sendInviteEmail: false`; `restore-club` sends no mail. The
   re-send from the people screen is #1329 / PR #1333 (open) and is not touched here, to avoid duplicating it.
3. Found that a link on the club's address alone would not help: `instancePageRedirect` (owner's option (c) on #631)
   moved every `/reset…` page on a club host back to `APP_URL`. Read the installed platform routes: only
   `POST /api/auth/reset` (the reset *request*) checks the request origin; `/api/auth/reset/validate` and
   `/api/auth/reset/confirm` check none, and confirm answers a relative `/login?tenant=<id>`. So `/reset/<token>` can
   stay on the club host without any override (no Ask First item); only the exact `/reset` still moves.
   The owner's issue records this direction ("after set password on a club host the user lands on that club host's
   start page"); the spec's *Risks* row is narrowed accordingly with a changelog file.
4. `foundation/services/accounts.ts`: `sendAccountInvitation(..., variant, linkBase?)` builds the link on `linkBase`
   (else `APP_URL`), and a club invitation is sent as `"<club> via Vereino" <instance address>` (Q-M03,
   `foundation.email.senderName`); the operator variant keeps the default sender. Additive optional parameter.
5. `club_core/services/club-onboarding.ts`: `createClub` passes `clubOrigin(slug, env)`.
6. `club_core/lib/club-host.ts`: `INSTANCE_ONLY_PATHS = ['/reset']`, exact match (trailing slash tolerated); unit tests
   updated (`/reset/<token>` stays).
7. Integration test `club_core/ISSUE-1376-create-club-invitation-club-address.spec.ts`: second app process with the
   club domain (as TEST-M03), CLI with that domain; asserts link host `<slug>.localhost:<port>`, tenant hint, club
   sender; opens the link in the browser, sets the password, lands on `<club>/login?tenant=<id>`; the password signs in;
   `/reset` on the club host still moves to `APP_URL`.

## Files changed

- `packages/app/src/modules/foundation/services/accounts.ts`
- `packages/app/src/modules/club_core/services/club-onboarding.ts`
- `packages/app/src/modules/club_core/lib/club-host.ts`, `lib/__tests__/club-host.test.ts`
- `packages/app/src/app/(frontend)/[...slug]/page.tsx` (comment)
- `packages/app/.ai/qa/tests/club_core/ISSUE-1376-create-club-invitation-club-address.spec.ts`
- `.ai/specs/2026-11-22-vereino-many-clubs-one-instance.md` (*Risks* row), changelog file

## Commands and results

- `npx jest src/modules/club_core/lib/__tests__/club-host.test.ts` → 20 passed.
- `yarn typecheck` → passed.
- `yarn spec-changelogs:check` → valid.
- `yarn test:integration:vereino --filter ISSUE-1376` → 1 passed.
- `--filter TEST-M03` → 3 passed; `--filter TEST-M01` → 2 passed.
- `yarn verify` → all 27 steps passed.
- `yarn guard` → no blocking findings.
- PR #1382 opened (labels `review`, `bug`, `qa-self-verified`, `priority-high`, `risk-medium`); issue claim released.

## Open problems / next steps

- The **first** invitation from the people screen (`auth.users.create`, `sendInviteEmail`) and the platform password
  reset still build links on `APP_URL` (platform code; upstream change or override is Ask First, as PR #1333 notes).
- Merge order with PR #1333: both edit the import block of `foundation/services/accounts.ts`; a trivial conflict is
  possible whichever lands second.
- #1375 (an older session of another club on `APP_URL`) is separate.
