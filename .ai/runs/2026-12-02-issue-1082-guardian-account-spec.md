# Spec for one guardian account across several clubs (#1082)

- **Date:** 2026-12-02
- **Agent / tool:** Claude Code (Opus 5.5), cezar run `b1990d01`, om-auto-fix-issue → om-auto-write-spec → om-spec-writing (autonomous)
- **Trigger:** cezar picked issue #1082 (label `cezar`, opened by the owner), story S01 of epic E39 #1077
- **Spec / issue / branch:** `.ai/specs/2026-12-02-vereino-guardian-account-across-clubs.md`, #1082, branch `docs/issue-1082-guardian-account-across-clubs-spec`
- **Status:** completed

## Goal

Record decision D-054 (one guardian account across several clubs) and write its spec: requirements, data model,
contracts, ACL, notifications, phone-first screens, 3–5 vertical phases, tests and acceptance criteria, Open Questions
with recommended defaults; start from the many-clubs spec (D-034) and its isolation guard; mark the guardian
information about the shared account as a lawyer item.

## Steps

1. Duplicate guard: no other run of #1082 queued or running. Claimed #1082 (assignee, `in-progress`, `🤖` comment).
2. Read the epic #1077, D-014, the product brief decision log, the many-clubs spec and the social sign-in spec.
3. Wrote `D-054-guardian-account-across-clubs.md`; brief: row D54, D14 and N10 marked superseded, the "Later" entry
   removed, a scope line added, the decisions range raised to D-054; D-014's status marked superseded.
4. Mapped the code with an Explore subagent: tenant-scoped `auth:user` (e-mail unique per tenant), login per club host,
   invitation links, `vereino_identity_links` (global unique provider+subject), member pages and their APIs, in-app
   notifications without club names, second factor by feature, staff session, isolation guard (ISSUE-628 seeds club B
   as a second organization in A's tenant), club tables and offboarding.
5. Wrote the spec from `SPEC-000-template.md`.
6. Fresh-context review by a subagent (3 Critical, 4 High, 6 Medium, 5 Low); findings applied, see Decisions.
7. `yarn spec-questions:check`, `yarn spec-changelogs:check`, `yarn format:check`, `yarn guard`.

## Decisions

- New module `account_links` with per-club membership rows sharing a random `account_id`; no global account table, so
  a club's rows leave with its data (DD-GA01, DD-GA02).
- Switching through one-time host-bound handoff codes and a "Kontynuuj jako …" tap; no cookie shared across club
  subdomains (DD-GA04, DD-GA05).
- Review C1 (account takeover): the first draft delegated sign-in at club B to the password of a primary user in A, so
  A's administrator could reset that password and sign in at B. Replaced by copying the person's own password hash
  into each linked club account (at link, at merge, after a self-service change); staff-started resets are never
  copied (DD-GA06). Phase 1 copies only at link; the ongoing sync is phase 2, blocked by Q-GA04 for the owner.
- Review C2: the invitation flow now starts on the invited club's side; only a short-lived link-request code goes to
  the origin club, and e-mails are compared by `email_hash`, not decrypted across tenants (DD-GA09).
- Review C3: every system-scope read is listed with its callers; the DD-GA03 invariant now names all three ways a club
  user is resolved; new callers of the D-024 and Q-IL05 lookups are in Q-GA01. The club-name search was dropped (the
  person types the club address).
- Review H1: club deletion and person departure get contributors applying BR-GA4 (a lone remaining row is removed).
- Review H2: the platform invitation e-mail (`/reset/[token]`, platform UI) is out of scope for linking; merge covers it.
- Review H4: the merge request lives in the receiving club and is reached only through its redeemed handoff.
- Phases: 1 link + switch + strictest role; 2 password sync + social sign-in; 3 "Wszystkie kluby"; 4 merge + unlink;
  5 club names in notifications.
- Open questions: Q-GA01 (system-scope reads) blocks phase 1 and Q-GA04 (password sync) blocks phase 2, both owner
  decisions (security); Q-GA02 lawyer (production only); Q-GA03 data deletion left to the owner; Q-GA05…08 defaults
  applied under the auto-decide policy of #1077.
- Spec status stays `Draft`. No UI mockups rendered: the surfaces are member pages with text mockups in the spec.

## Files changed

- `.ai/specs/2026-12-02-vereino-guardian-account-across-clubs.md` (new)
- `.ai/specs/changelog/2026-12-02-vereino-guardian-account-across-clubs/2026-12-02-initial-draft.md` (new)
- `.ai/specs/research/decisions/D-054-guardian-account-across-clubs.md` (new)
- `.ai/specs/research/decisions/D-014-cross-club-guardian-view-later.md` (status)
- `.ai/specs/product-brief.md` (D54 row, D14/N10 superseded, scope)
- `.ai/runs/2026-12-02-issue-1082-guardian-account-spec.md` (this log)

## Commands and results

- `yarn spec-questions:check` — "Spec Open Questions are valid"
- `yarn spec-changelogs:check` — "Spec changelogs are valid"
- `yarn format:check` — "3017 Vereino file(s), 0 unformatted"
- `yarn guard` — "No blocking findings."
- `yarn verify` not run: the change is Markdown under `.ai/`; the spec steps of the gate were run directly and CI runs
  the full gate.

## Open problems

- Sibling spec stories of the same session (#1079, #1080, #1081) add D51–D53 rows to the same brief table; merge
  conflicts there are textual only.

## Next steps

- Owner: answer Q-GA01 and Q-GA04 (and confirm Q-GA03); add Q-GA02 to the lawyer batch. After the spec PR merges,
  file one story per phase with `om-backlog` (SDLC labels + `cezar`) and update the epic checklist.

## Lessons recorded

None.
