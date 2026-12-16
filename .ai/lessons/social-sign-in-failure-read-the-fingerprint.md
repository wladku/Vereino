---
title: "A failed social sign-in on a club host: read the log fingerprint before redesigning the round trip"
modules: ["foundation", "account_links"]
areas: ["debugging"]
topics: ["social-sign-in", "club-domain", "oauth"]
---

# A failed social sign-in on a club host: read the log fingerprint before redesigning the round trip

**Context**: #1677 (2026-12-16). Google and Facebook sign-in and linking were reported as failing on
`victoria.staging.vereino.org` while they worked on `app.staging.vereino.org`. The report proposed a hand-off from the
central callback back to the club host. That hand-off already existed (DD-S07, #783): `start` records the club in the
state marker, the callback on `APP_URL` passes a one-minute token to `/api/foundation/identity/{provider}/handoff` on
the club host, and the session is set there. A probe on staging showed it was live: a callback without `code` for a
round trip started on the club host answered `303 https://victoria.staging.vereino.org/login?identity=failed`.
TEST-S05 passed for sign-in and for linking, with Google and Facebook.

**Problem**: The `/login` outcomes `unlinked`, `invalid` and `failed` render one sentence, and a failed link renders
one sentence on the profile (REQ-S04, no enumeration), so the browser never shows the cause. A `curl` of `start` looks
the same whether or not the club was recorded (the state cookie is always host-only on the start host). One cause looks
exactly like "club hosts are broken" but is designed behaviour: a provider account links to **one user of the whole
instance** (unique (`provider`, `subject`), DD-S03). If it is linked to the person's user in club X (for example on
`APP_URL`), then on club Y's address the sign-in answers `unlinked` (`not_linked`, `reason: other_club`) and a link
answers `failed` (`foundation.identity.subject_conflict`), unless the person's accounts are linked through
`account_links` (then club Y asks for its e-mail code).

**Rule**: Before changing the identity round trip, read the `Social sign-in failed` log line of the attempt. Its
`fingerprint` and `reason` name the step (`state_invalid` with `cookie_mismatch` / `handoff_*`, `callback_failed` with
`stage`, `not_linked` with `reason`, `subject_conflict`). To check that a club host records its club without a provider,
take `state` from the `start` redirect on the club host and open
`<APP_URL>/api/foundation/identity/<provider>/callback?state=<state>` without a cookie: `303` to the club host's
`/login?identity=failed` means the club was recorded; `303` to `APP_URL`'s `/login?identity=invalid` means it was not
(check `VEREINO_CLUB_DOMAIN` and the slug). Test a club-host flow with an identity that is not linked in another club.

**Applies to**: `foundation/api/identity/**`, `foundation/services/identity.ts`, `foundation/lib/identity.ts`,
`account_links/services/social-sign-in.ts`, TEST-S05.
