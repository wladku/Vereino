# Run: issue #1677 — social sign-in and linking on club subdomains

- **Trigger:** Cezar run `6868c31c-d777-4304-ad90-84752beb84b9` (`om-auto-fix-issue 1677`, label `cezar`), 2026-12-16.
- **Issue:** #1677 (bug, priority-high, risk-medium), opened by the owner.
- **Spec:** `.ai/specs/2026-10-27-vereino-social-sign-in.md` (DD-S07, TEST-S05), reused.
- **Branch:** `fix/issue-1677-subdomain-sign-in-state`.
- **Duplicate guard:** no earlier queued or running run for #1677.

## Goal

Make Google and Facebook sign-in and linking work on `<club>.staging.vereino.org`, as the issue's acceptance criteria
describe.

## Steps

1. Read the issue. Its proposed direction (one central callback, a single-use hand-off token to the club host, the
   session set there) is DD-S07 of the social sign-in spec, approved on #631 and built in #783 (2026-11-26):
   `start` records the club (`clubLabelOfHost` → `clubCorePublicSite.clubForHost`), the callback on `APP_URL` writes a
   one-minute single-use hand-off marker, and `GET /api/foundation/identity/{provider}/handoff` on the club host checks
   the host and that host's state cookie, then signs in or links there.
2. Probed staging (no credentials, nothing changed): `start` on `victoria.staging.vereino.org` for Google and Facebook
   → `302` to the provider with `redirect_uri=https://app.staging.vereino.org/...`; the callback on
   `app.staging.vereino.org` with that `state`, without `code` or cookie → `303
   https://victoria.staging.vereino.org/login?identity=failed`. So the club was recorded and the DD-S07 path is live on
   staging. The hand-off route on the club host answers a random token with `303 /login?identity=invalid`.
   The issue's `curl` of `start` cannot show this: the state cookie is host-only on the start host either way.
3. Checked the other club-host suspects: the cross-site check of `src/proxy.ts` (#744) only refuses mutating methods;
   session and state cookies are `SameSite=Lax` (sent on the top-level GET redirects); the UI's `start` links are
   relative.
4. Ran `TEST-S05` locally and added a second test for what it did not cover: a club B user connects Google and Facebook
   from the profile on B's address, signs in with Facebook there, and a club A user tries to connect the same Google
   account on A's address.
5. Recorded the diagnosis in a lesson and the TEST-S05 row of the spec, with a changelog file.

## Decisions

- **No code change.** On `main` both flows end on the club's address with Google and Facebook (fake provider). The
  issue's alternative (parent-domain cookies) is the one DD-S07 rejected.
- **Probable cause on staging:** a provider account links to one user of the whole instance (unique (`provider`,
  `subject`), DD-S03). The owner's Google and Facebook were linked on `app.staging.vereino.org` (#849) to their user
  in one club; on another club's address the sign-in then answers `unlinked` (`reason: other_club`) and a link answers
  `failed` (`foundation.identity.subject_conflict`), and all of these render the same generic sentence. That matches
  both symptoms. Not confirmed: no access to the staging logs from this run (Railway CLI not signed in). The owner can
  confirm with the `Social sign-in failed` log line of an attempt (fingerprint and `reason`).
- **Not done:** making the generic outcomes tell the cause. REQ-S04 forbids it (no enumeration); a change is the
  owner's decision.

## Files changed

- `packages/app/.ai/qa/tests/foundation/identity/TEST-S05-club-address-sign-in.spec.ts` (helpers take a provider and
  a session; new test)
- `.ai/specs/2026-10-27-vereino-social-sign-in.md` (TEST-S05 row)
- `.ai/specs/changelog/2026-10-27-vereino-social-sign-in/2026-12-16-issue-1677-club-address-link-coverage.md`
- `.ai/lessons/social-sign-in-failure-read-the-fingerprint.md`
- `.ai/runs/2026-12-16-issue-1677-club-address-sign-in.md`

## Commands and results

- `yarn test:integration:vereino --filter TEST-S05`: 2 passed (2.4 min), both tests including the new one.
- `yarn lessons:check`: catalog valid. `yarn spec-changelogs:check`: valid.
- `yarn verify`: all 27 steps passed. `yarn guard`: no blocking findings.

## Open problems and next steps

- The owner checks the staging log line of a failed attempt on a club host. If it is `subject_conflict` or
  `not_linked`/`other_club`, the behaviour is as designed: unlink the identity in the other club, or link the
  accounts through `account_links`. Any other fingerprint is a new defect for a new issue with that line.
