# One guardian account across several clubs

**Date**: 2026-12-02
**Status**: Implemented — all five phases and the panel switcher built (#1139, #1140, #1141, #1142, #1143, #1148), close-out #1209 (2026-12-06) (D-054, epic E39 #1077, spec story #1082; the owner pre-approved one new module and its additive migrations on #1077; Q-GA01 and Q-GA04 defaults applied on #1082 (2026-12-02), Q-GA03 answered by the owner (2026-12-03); Q-GA02 (lawyer) blocks production enablement only)

## TLDR

A parent whose children train in two clubs on the same Vereino instance today has two accounts with the same e-mail,
two passwords and two addresses (many-clubs spec, DD-M01). D-054 gives that person **one account**. The club accounts
stay separate records in each club's tenant — each club keeps its own people, roles and data and stays a separate
controller — and a new module `account_links` ties them together with one opaque **account id**. The person links a
second club explicitly, signs in at any of their clubs with the same password, switches clubs on the phone with a
**club switcher** (Today, calendar, messages and payments stay scoped to the chosen club), and gets a guardian-only
**"Wszystkie kluby"** view with one combined calendar and what needs action in each club. No existing route widens
its scope: the only cross-club steps are the new routes of `account_links`, each of which works in one club's scope at
a time, for the person's own account only. The smallest coherent outcome is phase 1: a second club's invitation links
to the existing account and the switcher moves between the two clubs.

## Problem Statement

- **Today.** One club = one `directory:tenant` with one organization (many-clubs DD-M01). `auth:user` is
  tenant-scoped and its e-mail is unique per tenant only (`users_tenant_email_hash_uniq`), so the same e-mail invited by
  club A and club B produces two unrelated users. Each signs in at its own club address (`<slug>.<VEREINO_CLUB_DOMAIN>`,
  DD-M02); a session for A opened on B's address is redirected back to A (`sessionHostRedirect`, J-M02).
- **Pain.** Two passwords, two addresses, two Today screens to check, and in-app notifications that do not say which
  club they come from (e-mails do: `foundation/services/email-render.ts`). A guardian easily misses a declaration or an
  unpaid charge in "the other" club.
- **Evidence.** D-014 recorded one family with children in a football academy and at dance classes; A06 is untested.
  D-054 (2026-12-02) releases the work now that several clubs share one instance (D-034) and four more clubs are
  interested. The spec therefore measures adoption rather than assuming it.
- **Why existing behavior is insufficient.** The platform can switch organizations inside one tenant
  (`om_selected_org`) but never tenants; a tenant override is honoured only for a super-admin. One session cannot span
  clubs by design, and must not start to: the tenant is the isolation boundary.

## Overview and Success Measures

- **Primary outcome:** linking is used when offered: ≥ 70 % of "Mam już konto w innym klubie" offers that a person
  starts end linked, and the number of accounts with ≥ 2 memberships reaches ≥ 50 % of the baseline count within three
  months of production enablement.
- **Leading indicators:** link requests started and completed (`account_links` events); switcher use per week; share
  of "Wszystkie kluby" visits among linked accounts; zero isolation-guard failures.
- **Baseline:** 0 linked accounts. The number of e-mails with users in ≥ 2 tenants is counted once by the phase 1 CLI
  (`account_links status --baseline`, counts only) right after phase 1 deploys, while the switch is still off.
- **Market / product reference:** Google Workspace / Slack "switch workspace" (one identity, one session per
  workspace, data never merged — adopted: the switcher and the handoff to each workspace's own address); TeamSnap and
  Spond (one parent account across teams with a combined schedule — adopted: one combined calendar; rejected: a team
  directory visible across teams, since each club is a separate controller); social identity providers (rejected as
  the only path: many guardians have no Google or Facebook account, so the account must also work with a password).

## Goals

- **REQ-GA01** — A person invited by a second club links that club's account to their existing account after an
  explicit confirmation while signed in at their first club; no second password is created.
- **REQ-GA02** — A linked person switches to another linked club without signing in again; each club's screens show
  only that club's data and branding.
- **REQ-GA03** — A linked person signs in at any of their clubs' addresses with the same password, which stays the same
  when they change it themselves, and with their social provider.
- **REQ-GA04** — A guardian sees "Wszystkie kluby": one combined calendar of their own and their wards' sessions and,
  per club, what needs action (undeclared attendance, unpaid charges, unread messages, pending consents and
  invitations), each item naming its club and opening it in that club.
- **REQ-GA05** — A person with an existing second account merges it into their account only after proving both e-mail
  addresses; they can unlink a club again.
- **REQ-GA06** — Staff of one club never see any data of another club, nor learn that a person has an account in
  another club, nor gain any way into the person's other club accounts; the cross-club isolation guard proves it for
  every new route and the combined views.
- **REQ-GA07** — Second factor and session rules follow the strictest club role the person holds in any linked club.
  A merge of an existing second account that raises the strictest role of either side (second factor or staff
  session) ends that side's sessions in every club it links, at once (#1183); a merge that raises neither leaves them.
- **REQ-GA08** — Notifications to a linked person name the club they come from (in-app, e-mail, and push when D-053
  ships).

## Non-goals

- One `auth:user` row across tenants, or a session that spans tenants. Each club keeps its own user (DD-GA01).
- Any staff, coach or treasurer view across clubs. "Wszystkie kluby" covers the person's own and their wards' items as
  a member or guardian only; a coach of club A sees club A's groups only.
- Moving or copying records between clubs (a child's data, consents, payments). Each club keeps its records.
- Linking by matching e-mail without the person's confirmation (D-054 §4).
- Online payment across clubs in one checkout. Payments stay per club; the combined list links to each club's
  payment page.
- A club directory, a search of clubs by name, or any way to find which other clubs a person belongs to, for anyone
  but that person.
- A link offer on the platform's password setup page (`/reset/[token]`, reached from the platform invitation e-mail):
  that page is installed platform UI. A person who set a second password there merges the accounts (phase 4).

## Proposed Solution

A new Vereino module **`account_links`** (pre-approved on #1077) owns one table of **memberships**: one row per club
account that belongs to an account, stored **in that club's tenant**, carrying the opaque `account_id` shared by the
person's rows. There is no global account table: an account exists while it has rows, and a club's rows leave with the
club's data. Every cross-club step starts from a club user resolved in that club's scope (the session user, the user
authenticated by a sign-in in progress, or the subject of a command in that club), reads that user's own membership
row, and then runs one narrow system-scope read — "the memberships of this account id" — which returns ids and scope
only. Each further step works in one found club's scope with that club's own user.

- **Linking (phase 1).** On club B's invitation page `/club/i/[token]` (people) the person taps "Mam już konto w
  innym klubie" and types the address of their club A. B records a short-lived **link request** (a handoff code of
  purpose `link-request`, in B's scope) and sends the browser to A's address. Signed in at A, the person confirms; A
  checks that A's user and B's invited user have the same e-mail hash and returns a **link handoff** to B. B activates
  its invited user with a copy of A's password hash, writes both membership rows and signs the person in at B.
- **Switching (phase 1).** Sessions stay per club address. The switcher asks the current club for a one-time handoff
  code for the target membership and opens the target address with it; after a "Kontynuuj jako …" tap the target club
  redeems the code (single use, 60 s, host-bound) and e-mails a one-time code to its own user's login address; the
  session is issued only after that code is verified (DD-GA06, owner decision of 2026-12-07 on #1222).
- **Strictest role (phase 1).** At sign-in and at every handoff redeem the second factor is required when any linked
  user holds `foundation.second_factor.required` in its club, and the staff idle timeout applies when any linked user
  is staff (`isStaffAccount`). Foundation asks `account_links` through an optional DI hook, so foundation never imports
  the module.
- **One password and social sign-in (phase 2).** Each club user keeps its own password hash, so the platform login is
  unchanged and no club's credentials open another club. The hash is copied at link time and again whenever the person
  changes their password themselves (`/club/profile/password`); a reset that club staff start changes that club's user
  only. A social sign-in at B whose identity link sits on A's user signs the person in as B's user.
- **"Wszystkie kluby" (phase 3).** Two read routes fan out over the account's memberships. Each module that has items
  registers an optional DI contributor (`account_links.allClubs.<module>`) that, given one club's trusted scope and that
  club's user id, returns calendar entries or action items through its existing services and ACL checks.
- **Merge and unlink (phase 4).** Merging proves both e-mails with one-time codes; the joining club user keeps its
  record, takes the receiving account's password hash and joins the account. Unlinking removes the row; the club
  account keeps its current password.
- **Club names in notifications (phase 5).** In-app notifications of linked people carry the club's short name; the
  push payload of E38 carries it too.

### Design Decisions and Alternatives

| Decision | Rationale | Alternative considered | Why rejected / deferred |
|---|---|---|---|
| **DD-GA01** Keep one `auth:user` per club; link them with an opaque `account_id` on per-club membership rows | Keeps DD-M01: the tenant stays the boundary for every platform query, role, encryption key and club deletion; each club remains the controller of its user record | One global user (tenant `null`) with memberships in several tenants | The platform's user, role and ACL model is tenant-scoped; a tenant-less user would be a super-admin-like exception touching every route; breaks per-club export and deletion |
| **DD-GA02** No global account table; an account is the set of membership rows sharing `account_id`; rows are hard-deleted | Nothing personal lives outside a club; a club's or a person's row leaves with the club's data | A global `accounts` table or a configured "accounts" tenant (like the library or operator tenant) | A third non-club tenant and a deletion path for orphaned accounts, for no data it would hold |
| **DD-GA03** One new system-scope read: `membershipsOfAccount(accountId)` on `account_links_memberships.account_id`, returning `id`, `tenant_id`, `organization_id`, `user_id`, `is_origin` only. The `accountId` always comes from a membership row read in one club's scope for a user resolved there: the session user, the user a sign-in in progress has authenticated, or the subject of a command or contributor running in that club | Needed for every cross-club step; same shape as the DD-M07 sweep reads (ids and scope only) and D-027 (one key, narrows at once) | Find the other clubs by e-mail hash across `users` | An e-mail match is exactly the implicit linking D-054 forbids; it would also find accounts the person never linked |
| **DD-GA04** Switching = one-time handoff code issued on the source address and redeemed on the target address (`createTokenLinkService`, single use, 60 s), then `issueUserSession` for the target club's user | Session cookies stay per club host; nothing is shared across subdomains; the redeem checks host club = the code's club | A cookie on the parent domain `.VEREINO_CLUB_DOMAIN` | Every club's address would receive every other club's session cookie; one compromised club page could read it |
| **DD-GA05** The redeem routes are sessionless and do one system-scope lookup of the code hash (the P-10 `peek`/`redeem` pattern); the page asks "Kontynuuj jako {imię} w {klub}" before redeeming | The target address has no session yet; the confirmation tap stops a login-CSRF link (an attacker's own code sent to a victim) | Pass the session token in the URL; redeem without a tap | Leaks a long-lived credential into history and logs; a silent redeem signs a victim into the attacker's account |
| **DD-GA06** Each club user keeps its own password hash; `account_links` copies the hash into every linked user (each write in that user's club scope) at link, at merge, and after a self-service password change; a staff-started reset or setup changes that club's user only and is never copied. A self-service change is copied only while both club users still have the same login e-mail (`email_hash`, as compared at the link, BR-GA5). Every step from one club into the person's linked user of another club — the redeem of a `link` or `switch` code (including the admin panel's switch) and a social sign-in through the identity link of another club — needs a fresh proof from the target club itself: a one-time code e-mailed to the target user's own login address (the staff second-factor code, `withSecondFactor` with `stepUp`), for every role; a provider sign-in that arrived through another club's link never counts as the target club's second factor (owner decision of 2026-12-07 on #1222) | "Sign in once with one password" without delegation: no club's staff can, through its own user, open the person's account in another club; the platform login, reset and second-factor gate stay untouched | Delegate sign-in at B to the password of a primary user in A | Club A's administrator could reset A's password or change its e-mail and then sign in as the person at B, including a staff role there (review finding C1) |
| **DD-GA07** Strictest role through an optional DI hook `foundation.sessionPolicy` that `account_links` registers; foundation's `holdsSecondFactorRequirement` and staff-session rule OR in the hook's answer; a hook error fails closed | Foundation stays free of `account_links` imports; without the module the rule is unchanged | Copy the requirement into every linked user's roles | Would change another club's roles and its audit trail |
| **DD-GA08** "Wszystkie kluby" via optional DI contributors per module, called once per club in that club's scope with that club's user id; each contributor re-checks the club user's features with `rbacService` in that tenant | Same pattern as `club_core.clubExport.<module>`; no module imports; a module without a contributor contributes nothing | One SQL query across tenants | A cross-tenant query is exactly what the isolation rule forbids |
| **DD-GA09** Linking starts on the invited club's side (a link request bound to the invitation) and is confirmed on the origin club's address while signed in; the e-mails are compared by `email_hash` (global, deterministic `computeEmailHash`), never decrypted across tenants; the raw invitation token never leaves B's address | D-054 §4; the reusable invitation token is not carried into A's URLs and logs; no cross-tenant decryption | Send the invitation token to A and check it there | Spreads an activation credential across clubs and adds a new caller of the invitation lookup on A |
| **DD-GA10** Merge of an existing second account: started on the joining club's address, continued through a `merge` handoff on the receiving club's address, where the merge request lives; both e-mails proven by 6-digit codes (the second-factor code mailer) | D-054 §4 "only by the user after proving both e-mails"; the request is reached only through its redeemed handoff, never by an id from the request | Password of the second account as proof | A password proves knowledge, not the mailbox |
| **DD-GA11** The club switcher and "Wszystkie kluby" appear only when the account has ≥ 2 memberships; for everyone else the member pages are unchanged. E39-S07 (#1148, owner decision of 2026-12-03 on #1077): the same switcher, without "Wszystkie kluby" and the to-do dots, sits in the admin panel's top bar (spot `backend:topbar:actions`) and opens the other club's `/backend` | Zero change for single-club users and their tests | Always show a switcher | Noise for the large majority |
| **DD-GA12** Club name in in-app titles for linked people only: a `{club}: ` prefix when the recipient's user has a membership row in its own club (BR-GA4 makes that equal to "≥ 2 clubs"); e-mails already carry it; push (D-053) carries it in its payload | Smallest change; no cross-club read; single-club guardians see no difference | Always prefix | Changes every existing notification text and test for no benefit |

## Domain Vocabulary and Business Rules

| Term / invariant | Precise meaning or rule | Source of truth | Failure behavior |
|---|---|---|---|
| Club account | The `auth:user` of one club (tenant + organization), linked to that club's person record | `auth`, `people` | unchanged |
| Account | The set of membership rows sharing one `account_id` (random UUID v4, never derived from personal data) | `account_links_memberships` | an account with no rows does not exist |
| Membership | One row: (`tenant_id`, `organization_id`, `user_id`, `account_id`, `is_origin`, `linked_via`) | `account_links` | — |
| BR-GA1 | A club user belongs to at most one account: unique (`user_id`) | DB unique index | 409 `account_links.already_linked` |
| BR-GA2 | An account has at most one membership per club: unique (`account_id`, `tenant_id`) | DB unique index | 409 `account_links.club_already_linked` |
| BR-GA3 | Every command that adds or removes rows of an account holds a transaction-level advisory lock on `account_id`, and re-reads the account's rows under it | command | 409 `account_links.conflict`, retry |
| BR-GA4 | A single-club person has **no** row. The first link creates two rows (`linked_via = origin` for the existing club, `invitation` or `merge` for the new one). When removing a row leaves one row, that row is removed too | commands, contributors | — |
| BR-GA5 | Linking requires a signed-in user at the origin club, a live link request of the invited club bound to an unexpired invitation, and equal `email_hash` of the origin user and the invited user | link commands | 403 `account_links.email_mismatch`, nothing written |
| BR-GA6 | A handoff code is single use, valid 60 s, bound to (purpose, source membership or user, target club) and redeemable only on its target club's address | `account_links_handoffs` | 404 for unknown or wrong host, 410 for expired or used |
| BR-GA7 | Strictest role: second factor required ⇔ any linked club user holds `foundation.second_factor.required`; staff session ⇔ any linked club user's roles make `isStaffAccount` true | `foundation.sessionPolicy` hook | evaluated at sign-in and at every handoff redeem; a hook failure fails closed; a merge that raises a side's rule ends that side's sessions in its transaction (#1183) |
| BR-GA8 | Password sync: copied only by a self-service change of the person's own password, at link and at merge; never from a staff-started reset, setup or e-mail change | `account_links` subscriber on the self-service password route | a failed copy to one club leaves that club's old password and is retried by the club job; the profile shows "Hasło w klubie X nie zostało jeszcze zmienione" until it succeeds |
| BR-GA9 | Combined views list only the caller's account; each club's part is computed with that club's user and that club's grants | `account_links` + contributors | a club whose contributor throws is shown as unavailable; the others still render |
| BR-GA10 | Unlink deletes the caller's row (BR-GA4 applies); the unlinked club account keeps its password | unlink command | — |
| BR-GA11 | Club deletion: `club_core.clubDeleteBeyondTenant.account_links` removes the deleted club's rows from every account and applies BR-GA4 to what remains; person departure: `people.departure.account_links` does the same for the departing user | contributors | the offboarding run fails and is retried, as other contributors |

## Users, Permissions, and Scope

| Actor | Allowed outcomes | Scope rule | Required feature IDs |
|---|---|---|---|
| Member or guardian with a club account | link a second club, switch, see "Wszystkie kluby", change the shared password, merge, unlink | the session's own user; the account from that user's own row | `account_links.use` (new; in `defaultRoleFeatures` of every member and staff role) |
| Staff (coach, coordinator, treasurer, club administrator) | the same for their own account; nothing about anyone else's account | as above | `account_links.use` |
| Club administrator | nothing new: admin screens show no link status of members; staff-started resets stay in their club (BR-GA8) | — | — |
| Operator (shell) | `account_links status [--baseline]` prints counts only | shell only | shell access |

- **Trusted scope.** Every authenticated route derives `tenantId`, `organizationId` and `userId` with
  `commandContextForRequest`. The sessionless routes take the club only from the host (`clubFromHost`) and the subject
  only from the redeemed code.
- **System scope, exhaustively (new), each listed with its callers:**
  1. DD-GA03 `membershipsOfAccount` in `account_links/data/queries.ts` — callers: `me`, `handoffs`, `link-confirmations`,
     the redeem routes, `all/*`, the `foundation.sessionPolicy` hook (at sign-in, for the authenticated user), the
     password-sync subscriber, the stricter-role subscriber (`gainsSecondFactorRequirement` in one club ends the
     person's sessions in every linked club), the social sign-in mapping, unlink, merge, and the club-deletion and
     departure contributors.
  2. DD-GA05 the handoff code lookup in `account_links/services/handoffs.ts` (P-10 `peek`/`redeem`) — callers: the two
     redeem routes, `link-confirmations` and (phase 4) `merges/requests`.
  3. The `account_links status --baseline` count of `email_hash` values present in ≥ 2 tenants — shell only, counts
     only, run once.

  Reused lookups with new callers: the D-024 public-slug lookup (the origin club address typed in J-GA01, and the
  receiving club in J-GA05); the Q-IL05 invitation token lookup (`POST /api/account_links/link-requests`, on the
  invitation's own club address only). All join the exception list of `AGENTS.md` in the phase 1 PR, after the owner's
  confirmation (Q-GA01; default applied on #1082, 2026-12-02).
- **Writes outside the request's club.** `link-confirmations` (on A) writes a handoff row in B's scope; the link
  redeem (on B) writes A's membership row in A's scope; the password sync writes each linked user in its club's scope;
  the club-deletion contributor deletes rows in the remaining clubs' scopes. Each write runs in the target club's
  scope, and its audit entry is written there.
- **Host rule unchanged.** A session whose tenant differs from the host's club is still redirected to its own club
  (J-M02). The switcher is the only way into another club, and it always lands on that club's address with that
  club's session.

## Reuse and Ownership Map

| Capability | Reuse / extend / app-own | Existing module or new module | Integration seam | Why |
|---|---|---|---|---|
| Club accounts, roles, sessions | reuse | `auth`, `foundation` (`issueUserSession`, `setSessionCookies`, second-factor gate) | public helpers of `@/modules/foundation` | one session issuer and gate |
| Account and memberships | app-own | **`account_links`** (new) | — | D-054 |
| Handoff codes | reuse | `foundation` `createTokenLinkService` (P-10) | DI | single-use hashed codes exist |
| E-mail codes (merge) | reuse | `foundation` second-factor challenge mailer and dispatch | public helper | same template family |
| Invitation activation | extend (additive) | `people` `invitation-links.ts` | new exported helpers `peekInvitationForLink`, `activateInvitedUserForLink` + injection spot `vereino:club:invitation:actions` on `/club/i/[token]` | people owns invitations |
| Password change | extend (additive) | the Vereino wrapper `src/app/api/auth/profile/route.ts` (behind `/club/profile/password`, which saves through `PUT /api/auth/profile`) | event `foundation.password.self_changed` (new, payload ids only), emitted after a successful own change | the wrapper already renews the session after an own change (`renewOwnSession`, #876) |
| Second factor, staff session | extend (additive) | `foundation` `second-factor/requirement.ts`, `staff-session.ts` | optional DI `foundation.sessionPolicy` | DD-GA07 |
| Social sign-in | extend (additive) | `foundation/services/identity.ts` `findLinkForSignIn` | optional DI `account_links.socialSignIn` maps the found user to the host club's membership | DD-S03 unchanged |
| Combined calendar and actions | extend (additive) | `activities`, `payments`, `communication`, `people` | optional DI `account_links.allClubs.<module>` | DD-GA08 |
| Member shell (switcher) | extend | `people/components/club/ClubFrame.tsx` | injection spot `vereino:club:shell:header` | — |
| Notifications | extend | Vereino notification types of `communication`, `activities`, `payments`, `people` | `foundation` helper `clubTitlePrefix(recipient)` | DD-GA12 |
| Club export and deletion | reuse | `club_core` offboarding, `registerClubDataContributor`, `registerClubDeleteBeyondTenant` | `ACCOUNT_LINKS_CLUB_TABLES`, `club_core.clubDeleteBeyondTenant.account_links` | BR-GA11 |
| Person departure | reuse | `people.departure.<module>` contributor | DI | BR-GA11 |

## Architecture and Data Flow

```text
Link (phase 1)
B /club/i/<tokenB> (no B session) → "Mam już konto w innym klubie" + A's address
   → POST /api/account_links/link-requests {invitationToken, originSlug}   sessionless, B host, B scope
       → handoff (purpose link-request, B scope, bound to invitation link id) → A's address /club/link/<code>
A (signed in) → "Połącz konto z klubem B?" → POST /api/account_links/link-confirmations {code}
       → peek code (DD-GA05) → B invited user's email_hash = A user's email_hash (each read in its own scope)
       → handoff (purpose link, B scope, source = A user) → B's address /club/link/<code2>
B → "Kontynuuj jako Anna" → POST /api/account_links/handoffs/redeem {code2}   sessionless, B host
       → people.activateInvitedUserForLink (B scope; password hash copied from A's user)
       → memberships: A row (A scope, origin) + B row (B scope, invitation), one account_id
       → account_links.membership.linked → sessionPolicy → [second factor] → B session

Switch (phase 1)
B session → GET /api/account_links/me → POST /api/account_links/handoffs {targetMembershipId}
          → C's address /club/link/<code> → "Kontynuuj jako …" → redeem → sessionPolicy → C session

All clubs (phase 3)
A session → GET /api/account_links/all/calendar|actions
          → for each membership m (DD-GA03): contributors[module](scope m, user m) → items tagged {club}
```

- **Module boundaries.** `account_links` owns the account invariant (BR-GA1…4) and every cross-club step. People keeps
  invitations and the password page; foundation keeps sessions, the second-factor gate and codes; each business module
  keeps its own reads behind a contributor.
- **Extension points.** Injection spots `vereino:club:invitation:actions` and `vereino:club:shell:header` (new, in
  people); optional DI keys `foundation.sessionPolicy`, `account_links.socialSignIn`, `account_links.allClubs.<module>`;
  the club-deletion and departure contributors. Widgets on `/club` spots follow the
  `club-spot-widgets-hide-themselves-when-refused` lesson: `POST /api/auth/feature-check` for `account_links.use`
  before the first read.
- **Alternatives considered.** DD-GA01…DD-GA12. The simplest platform-native alternative — a subscribed calendar link
  (D-014) — gives the combined calendar but none of the switching, notifications or actions D-054 decides.
- **Compatibility.** Every existing route keeps its scope and response. New: the `account_links` routes, two injection
  spots, people helpers and one event, the DI hooks. No existing event payload, route or schema changes
  (`BACKWARD_COMPATIBILITY.md`: additive only, Q-GA08).

## User Journeys

### Journey J-GA01 — A second club invites a signed-in guardian (phase 1)

1. Anna has an account at UKS Orlik (A). Klub Taneczny Arabeska (B) sends her a personal invitation link on WhatsApp.
2. She opens `arabeska.<domain>/club/i/<token>` on her phone. The page shows today's "Utwórz konto" and, below it,
   "Mam już konto w innym klubie Vereino".
3. She taps it and types her club's address (`orlik` or `orlik.<domain>`); B checks the address with the D-024 slug
   lookup and sends her to `orlik.<domain>/club/link/<code>`.
4. On A's address she signs in if needed and sees "Połączyć konto z klubem Arabeska? Arabeska zobaczy tylko dane, które
   jej podasz. Orlik nie zobaczy danych z Arabeski." with the guardian information text (⚠ lawyer, Q-GA02).
5. "Połącz" → B's address → "Kontynuuj jako Anna w Arabesce" → B's invited account is activated with her password,
   both rows are written, and she lands on B's Today with a toast "Konto połączone".
6. **Failures:** different e-mail → on A "To zaproszenie jest na inny adres e-mail" and a link back to B's "Utwórz
   konto"; unknown club address → "Nie znamy takiego adresu klubu"; the invitation expired or was revoked → people's
   existing states; a code expired (slow network) → "Spróbuj ponownie" restarts from step 3; B is already linked to
   her account → "To konto jest już połączone" and a link to B.

### Journey J-GA02 — Switching clubs (phase 1)

1. On Today of A, the header shows A's logo with a chevron (only for accounts with ≥ 2 memberships).
2. Tap → a sheet lists her clubs (logo, name, a dot when something needs action — phase 3) and "Wszystkie kluby"
   (phase 3).
3. Tap Arabeska → B's address → "Kontynuuj jako Anna" → the code page (a one-time code e-mailed to her B account,
   DD-GA06) → B's Today. A's session stays valid in its own tab.
4. **Failures:** she holds a second-factor role in any linked club → that club's rules apply at the code page too; B's club was deleted → the sheet no longer lists it (BR-GA11).

### Journey J-GA03 — One password (phase 2)

1. Anna opens a reminder e-mail from B and signs in on B's address with the same password as at A (copied at link).
2. She changes her password on `/club/profile/password` at A; the new hash is copied to her B account. The profile
   section "Konta w innych klubach" shows each club with "hasło aktualne" or "zmiana w toku".
3. B's administrator starts a password reset for her B account: it changes only B's account; her next own change of
   the password makes them equal again.
4. She signs in with Google at B's address while her Google link sits on her A account: she gets a session for her B
   account once she enters the code e-mailed to her B account (DD-GA06; the Google sign-in at A is no proof for B).

### Journey J-GA04 — "Wszystkie kluby" (phase 3)

1. From the switcher sheet she opens "Wszystkie kluby" (`/club/all`, on whichever address she is).
2. Top: "Do zrobienia" grouped by club — e.g. "Arabeska: 2 obecności do zgłoszenia · 1 opłata 120 zł"; "Orlik:
   1 nieprzeczytana wiadomość". Each row opens the matching page in that club through a handoff.
3. Below: an agenda of the next 14 days, each session with the club's chip and short name; a tap opens the session in
   its club.
4. **Failures:** one club's contributor fails → that club's block says "Nie udało się wczytać danych klubu" with
   "Spróbuj ponownie"; the other clubs still show.

### Journey J-GA05 — Merging an existing second account (phase 4)

1. Bartek has accounts in A and B (perhaps different e-mails). Signed in at B: Profil → "Konta w innych klubach" →
   "Połącz z kontem w innym klubie", types A's address.
2. B creates a `merge` handoff for A; on A's address he signs in and the merge request is created there (A scope).
3. A 6-digit code goes to each account's e-mail; he enters both on A's address. B's account joins A's account and
   takes A's password hash; an e-mail to both addresses confirms the merge.
4. **Failures:** five wrong codes → the request closes, start again after 15 min; either account already belongs to an
   account with another club → 409 "Jedno z kont jest już połączone — najpierw je odłącz".

### Journey J-GA06 — Unlinking (phase 4)

1. Profil → "Konta w innych klubach" → club row → "Odłącz". The confirmation says the club keeps its records and its
   account keeps the current password.
2. The row is deleted (BR-GA4, BR-GA10); the switcher disappears when one club remains.

## UI and Interaction Contracts

All surfaces are member pages under `/club` (phone first, D-029), built with Tailwind and `@vereino/ui` member
components; references: `people/components/club/ClubFrame.tsx` (member shell), `ClubTodayPage.tsx` (tiles and spots),
`activities` `ClubCalendarPage` (agenda list), `people/frontend/club/profile` (profile sections),
`people/frontend/club/i/[token]` (invitation page). `.ai/guides/backend-ui.md` applies to states and a11y; no admin
page is added.

| Surface / route | Purpose and primary actions | Data source / mutations | Closest installed reference | Canonical shell / components | Required states | Requirement IDs |
|---|---|---|---|---|---|---|
| `/club/i/[token]` (people, spot `vereino:club:invitation:actions`) | "Mam już konto w innym klubie", club address field | `POST /api/account_links/link-requests` | the page itself | member shell, `Button`, `Input` | loading, unknown address, expired, offline | REQ-GA01 |
| `/club/link/[code]` (account_links) | confirm a link on A; "Kontynuuj jako …" on the target | `POST link-confirmations`, `POST handoffs/redeem` | `people/frontend/club/i/[token]` | member shell, confirmation card | redeeming, e-mail mismatch, expired, wrong club, second factor | REQ-GA01, REQ-GA02 |
| Club switcher (spot `vereino:club:shell:header`) | list clubs, switch | `GET /api/account_links/me`, `POST /api/account_links/handoffs` | `ClubFrame` header | `Sheet`, club logo avatar | hidden for single-club, loading, error | REQ-GA02 |
| Panel club switcher (spot `backend:topbar:actions`; E39-S07, #1148) | list clubs, switch to the other club's panel | `GET /api/account_links/me`, `POST /api/account_links/handoffs` with `returnPath: '/backend'` | admin panel top bar | `Popover`, club mark | hidden for single-club, error | REQ-GA02, REQ-GA06, REQ-GA07 |
| `/club/all` (account_links) | combined actions and agenda | `GET /api/account_links/all/actions`, `/all/calendar` | `ClubCalendarPage` agenda | member shell, list, club chip | loading, empty ("Wszystko załatwione"), per-club error, offline | REQ-GA04 |
| `/club/profile` section "Konta w innych klubach" (spot) | list clubs and password state, merge, unlink | `GET me`, `POST merges`, `POST merges/confirm`, `DELETE memberships/{id}` | profile sections | `CardSection`, confirm dialog, code input | loading, code wrong, locked, conflict 409 | REQ-GA03, REQ-GA05 |

### UI architecture

| Role | Navigation groups in order | Dashboard / injected widgets | Login-to-primary-task flow |
|---|---|---|---|
| Guardian / member with ≥ 2 clubs | unchanged member menu; switcher in the header; "Wszystkie kluby" inside the switcher sheet | switcher; Today tile "Inne kluby: N do zrobienia" (phase 3) | sign in → Today → switcher → club → "Kontynuuj" (3 taps) |
| Single-club user | unchanged | none | unchanged |

| Surface / widget | Empty state guidance and action | Responsive behavior | Keyboard / focus behavior |
|---|---|---|---|
| Switcher sheet | n/a (hidden with < 2 clubs) | bottom sheet at 375 px, popover ≥ 768 px | opens on Enter/Space, focus trapped, Esc closes, current club `aria-current` |
| `/club/all` | "Wszystko załatwione we wszystkich klubach" + link to the calendar | single column; club chips wrap | a heading per club; items are links |
| Profile section | "Masz konto tylko w tym klubie" + "Połącz z kontem w innym klubie" | stacked | code inputs `inputmode=numeric`, `autocomplete=one-time-code` |

### `/club/all` — Wszystkie kluby

```text
┌──────────────────────────────────────┐
│ ← Wszystkie kluby                    │
├──────────────────────────────────────┤
│ Do zrobienia                         │
│ [Orlik]    1 nieprzeczytana wiad.  › │
│ [Arabeska] 2 obecności do zgłosz.  › │
│ [Arabeska] Opłata 120 zł do 10.12  › │
├──────────────────────────────────────┤
│ Najbliższe 14 dni                    │
│ Pon 7.12  17:00 [Orlik] Trening U10  │
│ Wt  8.12  16:30 [Arabeska] Balet     │
└──────────────────────────────────────┘
```

- **Behavior:** items open in their club via a handoff (full navigation); the page refetches on focus; no write
  actions on this page.
- **Responsive and accessibility:** each club chip carries the club's short name as text (colour is never the only
  cue); accent colours come from each club's `accent` with its computed foreground (as `me.club.accent`).
- **Localization:** namespace `account_links` (`en.json`, `pl.json`); times shown in each session's club timezone, with
  the timezone named when it differs from the device.
- **Design-system and theming:** semantic tokens; light and dark checked; no `brand` variant on text.

## Data Models

### `account_links_memberships` (new, phase 1)

| Field | Type / nullability | Scope / index | Sensitive / encrypted | Lifecycle and validation |
|---|---|---|---|---|
| `id` | uuid | pk | no | immutable |
| `tenant_id`, `organization_id` | uuid, required | the club's scope | no | from the trusted scope of the writing step |
| `user_id` | uuid, required (→ `auth:user`, scalar) | unique (BR-GA1) | no | — |
| `account_id` | uuid, required | index; unique (`account_id`, `tenant_id`) (BR-GA2) | no (random) | never changes for a row |
| `is_origin` | boolean, required | — | no | informational: the club where the account began |
| `linked_via` | enum `origin` / `invitation` / `merge` | — | no | — |
| `password_synced_at` | timestamptz? | — | no | set by the password sync (phase 2) |
| `created_at`, `updated_at` | timestamptz | — | no | rows are hard-deleted (no `deleted_at`) |

### `account_links_handoffs` (new, phase 1)

`ScopedEntityBase` in the **target** club's scope + `tokenLinkColumns` (single use, ttl 60 s); `purpose` enum
`link-request` / `link` / `switch` / `merge`; `source_user_id` uuid? and `source_tenant_id` uuid? (the club that
issued it); `target_membership_id` uuid?; `invitation_link_id` uuid? (purposes `link-request` and `link`);
`return_path` text? (an allow-listed `/club/...` path, or a `/backend/...` path from the admin panel's switcher,
E39-S07; the redeem keeps a `/backend` path only when the club's own user holds a staff role there, else `/club`). Used and expired rows are deleted after 24 h by the daily club
job `account_links:cleanup`.

### `account_links_merge_requests` (new, phase 4)

Scoped to the **receiving** club (where the codes are entered): `account_id` (the receiving account, or a new one when
the receiving user has no row yet), `receiving_user_id`, `joining_user_id`, `joining_tenant_id`, `code_receiving_hash`,
`code_joining_hash`, `attempts` int, `expires_at` (15 min), `state` (`open` / `done` / `closed`). Reached only through
its redeemed `merge` handoff; deleted 24 h after it ends.

All three tables join `account_links/lib/club-tables.ts` (`ACCOUNT_LINKS_CLUB_TABLES`) registered with
`registerClubDataContributor` in `di.ts` in the PR that adds them, plus the BR-GA11 contributors. Migrations are
additive (new tables only) and pre-approved on #1077; they are generated with `yarn db:generate` and reviewed, never
applied to a dev or real database by the agent.

## API, Command, and Error Contracts

All routes are custom guarded routes with per-method `metadata` and `openApi`; mutations run through commands
(`account_links.*`) with post-commit events. Error codes live in `account_links/lib/error-codes.ts`. Every route is
off (404) while `VEREINO_ACCOUNT_LINKS` is unset.

| Method / command | Path / ID | Auth and feature gate | Input | Success response / event | Errors and concurrency | Requirement IDs |
|---|---|---|---|---|---|---|
| `POST` | `/api/account_links/link-requests` | **sessionless**; host = the invitation's club | `{ invitationToken, originSlug }` | 201 `{ targetAddress }` (handoff `link-request` issued for the origin club; the code is in `targetAddress`) | 404 invitation unknown/expired or unknown slug (same answer); per-IP + per-club limit | REQ-GA01 |
| `POST` | `/api/account_links/link-confirmations` | auth + `account_links.use` (origin club address) | `{ code }` | 201 `{ targetAddress }` (handoff `link`) | 403 `email_mismatch`, 404/410 code, 409 `club_already_linked` / `already_linked` | REQ-GA01 |
| `POST` | `/api/account_links/handoffs` | auth + `account_links.use` | `{ targetMembershipId, returnPath? }` | 201 `{ targetAddress }` | 404 when the target is not a membership of the caller's account | REQ-GA02 |
| `GET` | `/api/account_links/handoffs/peek` | **sessionless**; host = the code's club | `code` (`link-request`, `link`, `switch`, `merge`) | `{ purpose, firstName, clubName, clubShortName, hostClubName, otherClubName, signedIn }` for the "Kontynuuj jako …" page and the confirmation (names the club of the address and the club the person comes from; `signedIn` = a session of the host club); spends nothing | 404/410 | REQ-GA02 |
| `POST` | `/api/account_links/handoffs/redeem` | **sessionless**; host = the code's club | `{ code }` | 200 with the second-factor `pending` answer (a one-time code to this club user's own address, for every role; the session follows the verified code, DD-GA06); `account_links.membership.linked` for purpose `link` | 404 unknown / wrong host, 410 expired or used; per-IP + per-club limit (DD-M10) | REQ-GA01, REQ-GA02, REQ-GA07 |
| `GET` | `/api/account_links/me` | auth + `account_links.use` | — | `{ clubs: [{ membershipId, shortName, name, logoUrl, accent, address, current, passwordSynced, updatedAt }] }` (empty for a single-club user; `updatedAt` is the row's version an unlink sends, phase 4) | 401/403 | REQ-GA02, REQ-GA03 |
| `GET` | `/api/account_links/all/actions` | auth + `account_links.use` | — | `{ clubs: [{ membershipId, shortName, accent, state: 'ok' \| 'unavailable', items: [{ kind, count, label, path }] }] }` | 401/403 | REQ-GA04 |
| `GET` | `/api/account_links/all/calendar` | auth + `account_links.use` | `from`, `to` (≤ 31 days) | `{ items: [{ membershipId, clubShortName, occurrenceId, title, startsAt, endsAt, timezone, personFirstName, path }] }` | 400 range | REQ-GA04 |
| `POST` | `/api/account_links/merges` | auth + `account_links.use` (joining club address) | `{ receivingSlug }` (the receiving club's address as typed) | 201 `{ targetAddress }` (handoff `merge`, valid 15 min, bound to the caller) | 404 `merge_address_unknown`; 409 `already_linked`; 3 per day per user (429) | REQ-GA05 |
| `POST` | `/api/account_links/merges/requests` | auth + `account_links.use` (receiving club address) | `{ code }` (the `merge` handoff) | 201 `{ otherClubName, receivingEmailHint, joiningEmailHint, expiresAt }`; spends the code, opens the request for the session user (a new one closes an open one) and e-mails a code to each account | 404/410 code; 409 `already_linked` / `club_already_linked`; 429 `merge_locked` within 15 min of 5 wrong attempts | REQ-GA05 |
| `POST` | `/api/account_links/merges/confirm` | auth + `account_links.use` (receiving club address) | `{ codeReceiving, codeJoining }` — the request is the session user's newest one, opened by the redeemed `merge` handoff | 200 `{ ok, otherClubName }`; `account_links.membership.merged` for both rows; confirmation e-mails | 400 `merge_code_wrong` (`remaining`), 429 `merge_locked` at the 5th wrong attempt (S6.7 has no 423), 410 `merge_expired`, 404 `merge_not_found`, 409 conflict | REQ-GA05 |
| `DELETE` | `/api/account_links/memberships/{id}` | auth + `account_links.use` | `{ updatedAt }` (version, from `me`) | 204; `account_links.membership.unlinked` for each removed row; an e-mail to each removed club account | 404 not the caller's account, 409 version, 400 `version_required` | REQ-GA05 |
| CLI | `yarn mercato account_links status [--baseline]` | shell | — | counts only | — | REQ-GA06 |

- `account_id` never leaves the server. Responses about other clubs contain only club display data (public on each
  club's page anyway) and the caller's own items.
- **Events** (`events.ts`): `account_links.membership.linked`, `.merged`, `.unlinked` with payload
  `{ tenantId, organizationId, membershipId, linkedVia }`, emitted in the scope of the club whose row changed and never
  carrying another club's ids. Foundation gains `foundation.password.self_changed` `{ tenantId, organizationId, userId }`.

## Events, Jobs, Notifications, and Cross-Module Flows

| Trigger | Producer | Consumer | Side effect | Retry / idempotency / audit behavior |
|---|---|---|---|---|
| `account_links.membership.linked` (purpose `link`) | `account_links` | the redeem step after the commit (`services/redeem.ts`, #1220) | one e-mail "Konto połączone z klubem X" to the joined club account's address, in the person's language (sender: the club joined), naming that club and the club the account came from; no code or token | once: the spent `link` code cannot be redeemed again; a refused link sends none; a send failure is logged without the address |
| `account_links.membership.unlinked` / `.merged` | `account_links` | subscriber | confirmation e-mails | idempotent per membership / merge request |
| `foundation.password.self_changed` | `foundation` (profile wrapper) | `account_links` subscriber (phase 2) | copy the new hash to every linked user, each in its club scope; set `password_synced_at` | idempotent (same hash); failures retried by `account_links:cleanup`'s sync step; audit per club |
| `gainsSecondFactorRequirement` in one club | `foundation` | `foundation.sessionPolicy` hook | ends the person's sessions in every linked club | — |
| `account_links.memberships.merge` raises a side's strictest role (`raisesRule`, #1183) | `account_links` | merge command | ends the sessions of that side's club users in the merge's transaction | rolled back with the merge |
| daily club job `account_links:cleanup` | `account_links` (DD-M04 sweep) | — | deletes used/expired handoffs and ended merge requests older than 24 h; retries pending password syncs | sweep lease; per-club scope |
| in-app notification create | modules' notification types | `foundation` `clubTitlePrefix` | `{club}: ` prefix for recipients with a membership row (phase 5) | own-club read only; failure → no prefix |
| push (D-053, E38) | E38 | — | payload carries the club short name | coordinated with the E38 spec; no dependency for phases 1–4 |

## Security, Privacy, and Compliance

- **Authorization:** `account_links.use` on every authenticated route; the account is always the caller's own; no
  role-name checks. Contributors re-check the club user's features in their own tenant (a guardian who lost the
  guardian role in B sees nothing from B).
- **No credential delegation (DD-GA06).** Each club's sign-in checks only that club's user. Club A's staff can change
  A's account (reset, e-mail) but that never opens the person's account at B: staff-started changes are not copied, a
  self-service password change is copied only while both users keep the same login e-mail, and the switcher requires
  a live session of the person.
- **A proof per cross-club step (DD-GA06, owner decision of 2026-12-07 on #1222).** A session or an identity of one club
  never opens the person's account in another club by itself. Every redeem of a `link` or `switch` code and every social
  sign-in through another club's identity link asks the target club's own proof: a fresh one-time code e-mailed to the
  target user's login address, whatever the person's roles; until it is verified the person holds only the provisional
  token, which the platform refuses everywhere but the two completion routes. A provider sign-in arriving through
  another club's link is never the target club's second factor; the target club's own rules (the second factor, the
  Google rule of DD-2F06, the wrong-code cap) apply on top.
- **Tenant isolation:** the system-scope reads listed under *Users* return ids and scope only. No existing route widens.
  No admin route lists `account_links` rows; a club's export contains its own rows as opaque ids. Events carry one
  club's ids. Every write outside the request's club runs in that club's scope with its own audit entry.
- **What a club learns:** club B learns that its invited account was activated by linking (`linked_via = invitation`)
  and nothing else; it never learns which other club. `account_id` is random and correlates rows only if two clubs'
  exports were combined; the operator controls exports (DD-M09). Whether that correlation needs mention in the
  guardian information is part of the lawyer item (Q-GA02).
- **Sensitive data:** no new personal-data columns. Codes are stored as hashes (P-10). E-mails are compared by
  `email_hash` only. Password hashes are copied between the person's own club users, never exposed or logged.
- **Second factor and sessions:** BR-GA7; gaining a stricter role in any linked club ends the person's sessions in every
  linked club, and so does a merge that brings a stricter role to a side (the second factor or a staff session it
  lacked; #1183).
- **Abuse and failure modes:** handoff replay (single use, 60 s, host-bound); code theft from a URL (short-lived,
  single use, `Referrer-Policy: no-referrer` and `Cache-Control: no-store` on `/club/link/*`, as #1064 did for
  invitation pages); login CSRF with an attacker's own code (the "Kontynuuj jako …" tap names the account);
  invitation forwarded to a stranger (BR-GA5 e-mail hash match); brute force on merge codes (5 attempts, 15 min);
  a compromised club page (no shared cookies, DD-GA04); enumeration of who has accounts elsewhere (no route answers it
  for anyone but the person; `link-requests` answers the same for every invitation and address).
- **Compliance:** each club stays a separate controller; Vereino processes the link as processor for each club. The
  guardian information about one account shared across controllers, shown at the link confirmation and in the privacy
  notice, is a **lawyer item** (Q-GA02), batched into the owner's single consultation; it blocks production enablement
  (`VEREINO_ACCOUNT_LINKS=1` in production), never building. `docs/compliance/ropa.md` and
  `docs/compliance/legal-verification.md` gain the item in phase 1.

## Integration Coverage

The existing `ISSUE-628` guard seeds club B as a second organization in club A's tenant; cross-**tenant** behavior needs
two real clubs, so these tests create two clubs with the `create-club` fixtures (as TEST-M02 does) and run with
`VEREINO_ACCOUNT_LINKS=1` (the CI integration environment sets it).

| Test ID | Level | Setup / fixture | Actions | Assertions | Requirement IDs |
|---|---|---|---|---|---|
| TEST-GA01 | integration (browser, 375 px) | clubs A and B (two tenants); guardian G in A; B's personal invitation for G's e-mail | J-GA01 end to end; repeat with a different e-mail and with an unknown address | B's invited user active with G's password hash; two rows, one account; G on B's Today; mismatch and unknown address write nothing; the invitation token never appears in a request to A's host | REQ-GA01 |
| TEST-GA02 | integration | as GA01, linked | switch A→B→A; replay a used code; redeem on the wrong host; expired code; redeem without the "Kontynuuj" call | sessions per address; 410/404 as specified; no B cookie on A's host | REQ-GA02 |
| TEST-GA03 | security | as GA01; A's admin | A's admin resets G's A password and changes its e-mail; sign in at B with the new A password | refused at B; B's password unchanged | REQ-GA06 |
| TEST-GA04 | security | as GA01 + G holds `treasurer` in B | sign in at A as guardian; switch to B; give G a new second-factor role in A | second factor at A sign-in and at redeem; staff idle timeout on both sessions; G's B sessions end when A grants the role | REQ-GA07 |
| TEST-GA05 | security (isolation) | A and B with seeded markers; G linked; A's admin, coordinator, coach, treasurer | every A route of the ISSUE-628 inventory and every `account_links` route as each A role | no B marker anywhere; `me` lists only the caller's own clubs; nothing reveals G's B membership | REQ-GA06 |
| TEST-GA06 | integration | as GA01 | G changes the password at A; then B's admin resets B's password; then G signs in with Google at B (Google link on A's user) | new hash at B after the change; the reset stays at B only; Google sign-in at B yields B's user session | REQ-GA03 |
| TEST-GA07 | integration | A, B, linked G with wards in both; a second B family; an unlinked guardian of A | `all/calendar`, `all/actions` as G and as the unlinked guardian; one B contributor made to throw | G sees own wards' B items only, never the other family; the unlinked guardian gets empty lists; B shows `unavailable` alone | REQ-GA04, REQ-GA06 |
| TEST-GA08 | integration (browser) | G with two clubs, a single-club guardian | Today, switcher, `/club/all` in pl and en, light and dark, 375 px, axe | switcher only for G; chips carry text; axe clean; no 403/404 on Today (ISSUE-483) | REQ-GA02, REQ-GA04 |
| TEST-GA09 | integration | accounts of one person in A and B with two e-mails | J-GA05 incl. 5 wrong codes; J-GA06 | merged into one account; B takes A's hash; locked after 5; unlink leaves both accounts usable and removes the last row (BR-GA4) | REQ-GA05 |
| TEST-GA10 | integration | linked G and single-club H | create a message notification in B for G and H | G's in-app title starts with B's short name; H's unchanged | REQ-GA08 |
| TEST-GA12 | integration (browser) | A and B; P administrator of both, linked; a single-club administrator of A; M a member of A and B, linked | E39-S07 (#1148): A's panel switcher by keyboard, light and dark; switch to B's panel; a `/backend` switch of M | switcher only for P, A marked current; B's second factor, then B's `/backend` with B's data only; A's audit log holds nothing of B; B records the sign-in; M lands on `/club`; a non-allow-listed return path answers 422 | REQ-GA02, REQ-GA06, REQ-GA07 |
| TEST-GA11 | integration | A, B and C; G linked in all three, the account began in B | offboard and `delete-club` B; then the departure of G in C | B's rows gone; A and C still linked; after C's departure A has no row (BR-GA4) and no switcher; `export-club` A contains A's rows only | REQ-GA06 |

Every new route gets probes in `.ai/qa/tests/_fixtures/isolation/inventory/account_links.json` (`read`, `foreign-id`
with `$B:membership`, and `exempt` with a `why` for the sessionless routes) so `route-isolation:check` and ISSUE-628
cover them.

## Implementation Phases

### Phase 1 — Link a second club by its invitation and switch between clubs

- **Depends on:** none (people invitation links, many-clubs phase 3 hosts, staff second factor — all merged)
- **Outcome:** a guardian invited by a second club links it to the account, uses the same password there, and switches
  clubs from the header.
- **Why this order / value delivered:** the smallest coherent outcome of D-054 (one account, no second password); every
  later phase reads the memberships it creates.
- **Deliverables:** module `account_links` (`vereino-modules.json`, `src/modules.ts`, `acl.ts` with `account_links.use`,
  `setup.ts`, `i18n/en.json`, `i18n/pl.json`, `lib/error-codes.ts`, `lib/club-tables.ts`, `di.ts`, `events.ts`);
  entities and migrations for memberships and handoffs; `membershipsOfAccount` and the handoff service; routes
  `link-requests`, `link-confirmations`, `handoffs`, `handoffs/peek`, `handoffs/redeem`, `me`; page `/club/link/[code]`;
  switcher widget; people's `peekInvitationForLink`, `activateInvitedUserForLink` and the two spots;
  `foundation.sessionPolicy` hook; BR-GA11 contributors; cleanup club job; CLI `status [--baseline]`; the `AGENTS.md`
  exception entry; `ropa.md` and `legal-verification.md` items; the `VEREINO_ACCOUNT_LINKS` switch (off by default);
  isolation inventory.
- **Independent slices / estimated commits:** (a) module, entities, migrations, queries, contributors; (b) handoff
  service and routes; (c) people helpers and spots; (d) session policy; (e) switcher and link pages; (f) tests — about 8
  commits.
- **Requirements closed:** REQ-GA01, REQ-GA02, REQ-GA07
- **Tests:** TEST-GA01, TEST-GA02, TEST-GA03, TEST-GA04, TEST-GA05 (phase 1 routes), TEST-GA11
- **Validation:** `yarn generate`, `yarn verify`, `yarn test:integration:vereino --filter <ID>` per test
- **Exit gate:** on staging two clubs at two subdomains: an invitation links, the switcher moves both ways at 375 px in
  pl and en, light and dark; the isolation tests pass.

### Phase 2 — One password kept in sync, and social sign-in across linked clubs

- **Depends on:** Phase 1 exit gate; Q-GA04 (copy the person's own password hash) default applied on #1082 (2026-12-02, the owner may override)
- **Outcome:** the person's own password change applies in every linked club; Google or Facebook sign-in works at
  every linked club's address.
- **Why this order / value delivered:** without it the passwords drift apart after the first change, and social-only
  users cannot use the second club directly.
- **Deliverables:** `foundation.password.self_changed` event; the sync subscriber and its retry; `password_synced_at` in
  `me` and the profile section; `account_links.socialSignIn` mapping in `findLinkForSignIn`.
- **Independent slices / estimated commits:** about 3 commits.
- **Requirements closed:** REQ-GA03
- **Tests:** TEST-GA06, TEST-GA03 (re-run)
- **Validation:** as phase 1
- **Exit gate:** a staging guardian changes the password at one club and signs in with it at the other; Google sign-in
  works at both.

### Phase 3 — "Wszystkie kluby": combined calendar and what needs action

- **Depends on:** Phase 1 exit gate
- **Outcome:** a linked guardian sees one agenda and per-club action counts and opens each item in its club.
- **Why this order / value delivered:** the "keep track across clubs" benefit of D-014/A06.
- **Deliverables:** routes `all/actions`, `all/calendar`; contributors `account_links.allClubs.activities` (occurrences
  of own and wards' groups, undeclared attendance), `.payments` (open charges summary), `.communication` (unread
  threads), `.people` (pending consents and invitations); page `/club/all`; switcher dots; Today tile.
- **Independent slices / estimated commits:** one per contributor, the routes, the page — about 6 commits.
- **Requirements closed:** REQ-GA04
- **Tests:** TEST-GA07, TEST-GA08, TEST-GA05 (extended to the combined routes)
- **Validation:** as phase 1
- **Exit gate:** a guardian with wards in two staging clubs sees both clubs' items; a failing contributor degrades to
  one club's error block.

### Phase 4 — Merge an existing second account, and unlink

- **Depends on:** Phase 1 exit gate
- **Outcome:** people who already had two accounts merge them; anyone can unlink a club.
- **Why this order / value delivered:** families registered before linking existed, or through the platform invitation
  e-mail, get the same benefit.
- **Deliverables:** `account_links_merge_requests` and its migration; routes `merges`, `merges/confirm`,
  `memberships/{id}` `DELETE`; profile section actions; confirmation e-mails.
- **Independent slices / estimated commits:** about 4 commits.
- **Requirements closed:** REQ-GA05
- **Tests:** TEST-GA09
- **Validation:** as phase 1
- **Exit gate:** two pre-existing staging accounts with different e-mails merge after both codes; unlinking leaves both
  accounts usable.

### Phase 5 — Club names in notifications

- **Depends on:** Phase 1 exit gate
- **Outcome:** in-app notifications of linked people say which club they come from.
- **Why this order / value delivered:** completes D-054 §3; independent of the views.
- **Deliverables:** `foundation` `clubTitlePrefix` used by the Vereino notification types; i18n keys with `{club}`;
  the push payload note for the E38 spec.
- **Independent slices / estimated commits:** about 2 commits.
- **Requirements closed:** REQ-GA08
- **Tests:** TEST-GA10
- **Validation:** as phase 1
- **Exit gate:** a linked staging guardian receives a message notification titled with the club name; a single-club
  guardian's titles are unchanged.

## Requirement Traceability

| Requirement | Journey / surface | Data/API/event contracts | Phase | Tests | Acceptance criterion |
|---|---|---|---|---|---|
| REQ-GA01 | J-GA01, `/club/i/[token]`, `/club/link/[code]` | memberships, handoffs, `link-requests`, `link-confirmations`, `redeem`, `linked` | 1 | TEST-GA01 | AC-GA01 |
| REQ-GA02 | J-GA02, switcher | `me`, `handoffs`, `peek`, `redeem` | 1 | TEST-GA02, TEST-GA08, TEST-GA12 | AC-GA02 |
| REQ-GA03 | J-GA03, profile section | `foundation.password.self_changed`, sync subscriber, `socialSignIn` | 2 | TEST-GA06 | AC-GA03 |
| REQ-GA04 | J-GA04, `/club/all` | `all/actions`, `all/calendar`, contributors | 3 | TEST-GA07, TEST-GA08 | AC-GA04 |
| REQ-GA05 | J-GA05, J-GA06, profile section | merge requests, `merges`, `merges/confirm`, `DELETE memberships` | 4 | TEST-GA09 | AC-GA05 |
| REQ-GA06 | all | system-scope reads, inventory, contributors, no delegation | 1, 3 | TEST-GA03, TEST-GA05, TEST-GA07, TEST-GA11 | AC-GA06 |
| REQ-GA07 | J-GA02 step 4 | `foundation.sessionPolicy` | 1 | TEST-GA04 | AC-GA07 |
| REQ-GA08 | notifications | `clubTitlePrefix`, E38 payload | 5 | TEST-GA10 | AC-GA08 |

## Rollout, Migration, and Rollback

- **Switch.** `VEREINO_ACCOUNT_LINKS=1` turns the module's routes and widgets on per instance (off: routes answer 404,
  widgets hide, hooks answer "no account"). Staging on after phase 1; production on only after the lawyer's text
  (Q-GA02).
- **Baseline.** Right after phase 1 deploys, the operator runs `account_links status --baseline` once (counts only).
- **Migrations.** Additive tables only (pre-approved #1077); generated and reviewed in the phase PRs; applied by the
  deploy pipeline.
- **Rollback.** Switch off: every club account still has its own user and its own password hash, so each club works
  exactly as before; the links stay dormant. Dropping the tables loses only the links.

## Risks and Tradeoffs

| Risk / tradeoff | Impact | Mitigation / detection | Residual risk |
|---|---|---|---|
| A contributor reads club B data with club A's scope | cross-club leak | contributors receive one scope object and the club user id; TEST-GA05/07 markers; contributors reuse existing scoped services | low |
| Handoff code leaked (screenshot, shared link) | session in one club | 60 s, single use, host-bound, "Kontynuuj jako …", second factor per BR-GA7 | low |
| Password hashes drift after a staff reset | the person needs two passwords until their next change | the profile shows the state; the next own change re-syncs | accepted |
| Strictest-role rule burdens a parent who is treasurer elsewhere | e-mail code at every sign-in | D-054 asks for it; remembered devices per the staff second-factor spec | accepted |
| Copying a hash into another tenant's user | wrong user overwritten | the target comes only from the person's own account rows; one command per club scope; TEST-GA06 | low |
| Club learns membership elsewhere via `account_id` in two exports | privacy | exports are operator-controlled; random ids; lawyer item | accepted |
| Lawyer requires consent or a different notice | delays production | switch stays off; building continues | accepted |

## Acceptance Criteria

- [x] **AC-GA01** — A guardian of club A, invited by club B with the same e-mail and signed in at A, links B after one
  confirmation; B's account uses the same password; a different e-mail is refused and writes nothing.
- [x] **AC-GA02** — The linked guardian switches clubs from the header without signing in again; a used, expired or
  wrong-host code is refused.
- [x] **AC-GA03** — The person's own password change works in every linked club, a staff-started reset changes only its
  club, and social sign-in works at every linked club's address.
- [x] **AC-GA04** — "Wszystkie kluby" lists the guardian's and wards' sessions for 14 days and the open actions of
  every linked club, each opening in its club; one failing club does not hide the others.
- [x] **AC-GA05** — Two existing accounts merge only after both e-mail codes; unlinking leaves each club's account
  usable.
- [x] **AC-GA06** — No role of club A sees any club B marker, learns of a B membership, or signs in at B through any
  route or credential change; every new route has isolation probes.
- [x] **AC-GA07** — A person holding a second-factor role in any linked club passes the second factor at sign-in and at
  every switch; staff session rules apply to all their sessions.
- [x] **AC-GA08** — A linked person's in-app notifications start with the club's short name.
- [x] Every listed surface uses the member shell, shared components and semantic tokens with loading, empty, error,
  conflict, keyboard, a11y, 375 px, light and dark states.
- [x] Every affected API and UI path has self-contained integration coverage and `yarn verify` passes.

## Close-out (2026-12-06, #1209)

Every REQ-GA, BR-GA, AC-GA and TEST-GA id was checked against `main`. The module is `account_links`, the probes are in `inventory/account_links.json` (all 13 route methods), and TEST-GA01…GA12 are met, with three limits:

- **TEST-GA05** relies on the single-club run of ISSUE-628 for club A's other routes. It does not probe `merges/*` as club A staff; TEST-GA09 covers the foreign-id `DELETE memberships`.
- **TEST-GA04** checks the staff idle timeout on club A's session only.
- **TEST-GA11** never runs `export-club`; see #1220.

The remaining items:

- **Follow-up (agent):** #1220, the "account linked" e-mail and the TEST-GA11 export assertion. The Events table lists that e-mail, but it was never built. The push half of REQ-GA08 (club name on the lock screen) is #1219 under E38.
- **Waiting:** Q-GA02 (lawyer) blocks only turning `VEREINO_ACCOUNT_LINKS=1` on in production.
- **Text that differs from the build.** The code wins:
  - A leaving person's rows go through the subscriber `account-closed.ts` on `people.person.account_closed`, not a `people.departure.account_links` contributor.
  - A `link-request` code lives 15 minutes; the other codes live 60 s.
  - Columns added during the build: `host_tenant_id`/`host_organization_id` (handoffs), `password_fingerprint` (memberships), `joining_organization_id`/`ended_at` (merge requests).
  - `all/actions` items are `{ kind, count, detail, dueDate, path }`, and `all/calendar` also answers `clubs[].state`.
  - Pending invitations are not contributed to "Wszystkie kluby" (staff items).
  - The isolation inventory uses `$B:guardianUser`.

## Final Compliance Report

| Check | Status | Evidence / resolution |
|---|---|---|
| Applicable `AGENTS.md` files and routed guides/skills reviewed | pass | root `AGENTS.md`, many-clubs spec (DD-M01, DD-M07, DD-M09, J-M02, TEST-M02), social sign-in DD-S03, P-10 token links, staff second-factor spec |
| Data models, APIs, events, UI, and tests are internally consistent | pass | traceability table; fresh-context review findings applied (see the run log) |
| Every workflow completes end to end without a catch-all integration phase | pass | five vertical phases |
| Platform-native reuse and extension points were chosen before custom code | pass | Reuse map; no platform override, no change to the platform login |
| UI contracts identify references, canonical components, and theme/state coverage | pass | UI section |
| Every phase has dependencies, bounded slices, tests, value, and an observable exit gate | pass | phases 1–5 |

Verdict: `Ready for implementation — Q-GA01 (system-scope reads) and Q-GA04 (password sync) defaults applied on #1082
(2026-12-02, the owner may override); Q-GA03 answered by the owner (2026-12-03); Q-GA02 (lawyer) blocks only production
enablement`.

## Open Questions

Defaults follow the auto-decide policy of #1077 (the recommended default applies after 2 h unless the owner objects),
except law, money and data deletion, which stay with the owner. Security exceptions (Q-GA01, Q-GA04) were first held for the
owner, as Ask First items under `AGENTS.md`; their defaults were applied on #1082 on 2026-12-02 and the owner's decision
of 2026-12-03 left them standing.

| ID | Question | Owner | Blocking? | Resolution / decision date |
|---|---|---|---|---|
| Q-GA01 | Approve the new system-scope reads with their callers as listed under *Users, Permissions, and Scope* (memberships of an account, the handoff code lookup, the one-off baseline count) and the new callers of the D-024 slug and Q-IL05 invitation lookups, for the `AGENTS.md` exception list? Recommended: yes — ids and scope only, each narrowing at once. | Władek Kuć | phase 1 | default applied 2026-12-02 (#1082, "Default applied (2026-12-02 21:05, Cezar)", after two hours without an answer; not overridden in the owner's decision of 2026-12-03, which leaves only Q-GA02 open; the owner may override): yes |
| Q-GA02 | ⚠ Lawyer: the information to guardians about one account shared across several controllers (text at the link confirmation and in the privacy notice), whether linking needs more than the person's confirmation, and whether the random `account_id` in two clubs' exports must be mentioned | Władek Kuć (lawyer batch) | no | pending — batched; blocks production enablement only |
| Q-GA03 | Data deletion: no new deletion of personal data — rows leave with the club (DD-M09) or the person's departure, unlink removes only the link, codes and merge requests are deleted 24 h after use; when a club or departure leaves one row, it is removed (BR-GA4, BR-GA11). Confirm? | Władek Kuć | no | **resolved 2026-12-03** — owner confirmed as proposed: no new deletion of personal data; BR-GA4, BR-GA10 and BR-GA11 stand as written (#1082, "Owner decision (2026-12-03)") |
| Q-GA04 | One password by copying the person's own password hash into each linked club account at link, at merge and after each self-service change (DD-GA06; staff-started resets never copied), or separate passwords per club? Recommended: copy. | Władek Kuć | phase 2 | default applied 2026-12-02 (#1082, "Default applied (2026-12-02 21:05, Cezar)", after two hours without an answer; not overridden in the owner's decision of 2026-12-03, which leaves only Q-GA02 open; the owner may override): copy the person's own password hash into every linked club account, never a staff-started reset; phase 1 copies only at link, with the person present |
| Q-GA05 | Strictest role: second factor at sign-in and every switch when any linked club requires it (BR-GA7), or only when entering that club? Recommended: everywhere, as D-054 §5 says. | Władek Kuć | no | default applied: everywhere |
| Q-GA06 | Club name in in-app notifications for linked people only (DD-GA12), or for everyone? Recommended: linked only. | Władek Kuć | no | default applied: linked only |
| Q-GA07 | Who may link: every member and staff role (each as their own person), with "Wszystkie kluby" covering member and guardian items only? Recommended: yes — no credential is delegated (DD-GA06) and the strictest role applies. | Władek Kuć | no | default applied |
| Q-GA08 | Additive changes to other modules (people helpers and spots; foundation DI hook, title helper and one event; contributors in activities, payments, communication, people) count as additive under `BACKWARD_COMPATIBILITY.md`, not a contract change? Recommended: additive. | Władek Kuć | no | default applied: additive |
| Q-GA09 | What proof does a step from one club into the person's linked account of another club need (switch, link redeem, social sign-in through another club's identity link)? | Władek Kuć | no | **resolved 2026-12-07** — owner decision on #1222: a fresh one-time code e-mailed to the target club user's own login address on every such step, for every role; a self-service password change is copied only while both users keep the same login e-mail (DD-GA06) |

## Changelog

Each change is its own file in `.ai/specs/changelog/2026-12-02-vereino-guardian-account-across-clubs/`
(`YYYY-MM-DD-<slug>.md`, one `| date | change |` row); never add rows to this section. The first entry is
`2026-12-02-initial-draft.md`.
