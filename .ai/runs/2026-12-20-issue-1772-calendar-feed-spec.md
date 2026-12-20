# Run: #1772 spec for the personal calendar subscription feed (E56-S01)

- **Trigger:** cezar `vereino-issue` run (issue labelled `cezar`, 2026-12-19); skill `om-auto-fix-issue` with the repo-local override, then `om-spec-writing`. Cezar task `73febe44-4bfa-442e-92ac-8db83cc2e640`.
- **Issue / spec:** #1772 (epic #1771, E56; gap analysis P6). Spec `.ai/specs/2026-12-19-vereino-calendar-subscription-feed.md` (Draft). Q-048 of the club spec answered by pointing to it.
- **Branch:** `docs/issue-1772-calendar-subscription-feed-spec` (cezar worktree).
- **Goal:** write a design-only spec and open a ready docs PR. Do not implement.

## Steps

1. Duplicate guard. One other run for #1772 exists (`dfcc3a07…`). It was created after this run and is cancelled, so this run proceeds. Claimed the issue (assignee, `in-progress`, `🤖` claim comment naming this run, worktree and branch).
2. Read gap analysis P6 and epic #1771. Re-checked P6 on `main` `7bf8f5308`: there is still no `text/calendar` or `.ics` in `packages/app/src`. Q-048 is still open and non-blocking.
3. Code facts that shaped the design:
   - `activities/services/calendar.ts` already computes "my sessions" per perspective: `memberCalendar` for `self` and `guardian`, `staffCalendar` for `coach`. Both read the grants of `scopeContract.resolve(ctx)`, and `coach` also needs `activities.coach` through `rbacService`. The feed reuses these functions with grants passed in.
   - The foundation scope provider has `grantsForUser` for a user without a session.
   - P-10 `createTokenLinkService` gives the hash, a `peek` that writes nothing, `until_expiry` with a required time to live, and `purgeDead` for dedicated tables. Dead links are purged by the existing club job `activities:purge-declaration-links`, so no new job key is needed.
   - Sessionless limits: `metadata.rateLimit` per client, plus `tokenLimit` per token (`TOKEN_READ_LIMIT` 60/min).
   - The `/club/profile` spot `vereino:club:profile:sections` already hosts the web push section, which is the reference.
   - `clubCore.accessState.restrictedClubOf` decides whether a club is restricted.
   - Occurrence statuses are `planned`, `done` and `cancelled`. Deleted sessions are soft-deleted.
4. Wrote the spec from `SPEC-000-template.md`. The Open Questions table is kept, because the issue asks for recommended defaults and the Ask First items are not decided. Added:
   - the spec's changelog file;
   - the club spec's Q-048 resolution and the TEST-C18 pointer, with a club spec changelog file;
   - the lawyer row L-CF1…L-CF3 in `docs/compliance/legal-verification.md`.
5. Fresh-context review by a subagent. See *Review*.

## Decisions

- One feed per user and club. The subject is the user, and grants are recomputed on every read, so a lost guardianship applies at once and nothing about wards is stored.
- P-10 is reused with `until_expiry` and only `peek`, so a poll writes nothing. Its required time to live becomes a 365-day expiry, with a reminder event inside the feed itself (no notification to build).
- Minimum content by default. The place and the wards' first names are opt-ins; cancelled sessions stay in the feed and are marked.
- Instance switch `VEREINO_CALENDAR_FEEDS` instead of a club setting, which avoids a second migration.
- The per-client limit must allow for shared calendar fetchers (Google), so the per-token layer is the real cap.
- Every Ask First item is listed and not decided: the sessionless lookup with its `AGENTS.md` wording, the route contracts, the migration, and the choice of no dependency for the ICS writer.

## Review

A fresh-context reviewer checked the draft against the code. It found 2 Critical, 5 High, 12 Medium and 9 Low problems, and all of them are fixed in the spec:

- **Critical:**
  - P-10 `peek` answers 410 for an expired link. The feed now uses `inspect` and maps every non-active state to one uniform 404.
  - `grantsForUser` never checks the account. An active-holder check was added: the user exists, is not deleted, is not blocked, and holds `people.self`.
- **High:**
  - The widget cannot learn the env switch through feature-check. `GET` now answers `available` (the web push pattern).
  - The isolation harness has no per-request host. The feed route is declared `exempt`, with TEST-CF06 run on club addresses.
  - The per-client limit is instance-wide and shared by calendar fetchers. A load estimate and an edge-rule note were added.
  - The S8.6 deviations are explicit. `ETag` was dropped, `no-store` and `noindex` are kept, and the `last_read_on` write is part of the Q-CF10 Ask First item.
  - The club export cannot drop the hash, so whole rows are exported. The access-state read is added to the proposed `AGENTS.md` wording.
- **Medium and Low:**
  - the refactor described precisely;
  - `id` from the database default;
  - `last_read_on` written by a `nativeUpdate` that leaves `updated_at` alone;
  - departure through the `erase` step and account deletion;
  - TEST-CF11 added, plus a log assertion;
  - coach tests moved to phase 2;
  - the order of checks;
  - the title and status mapping;
  - a non-club host answers 404, and UIDs use a fixed domain;
  - the `asvs-checklist.md` and `ISSUE-738` deliverables;
  - a 77-day window;
  - `useConfirmDialog`, the jump-list anchor, the `X-WR-CALNAME` hint in L-CF1, and the `BACKWARD_COMPATIBILITY.md` note.

## Commands and results

- `yarn spec-questions:check`: valid. `yarn spec-changelogs:check`: valid.
- `yarn verify`: `all 28 step(s) passed`.
- `yarn guard`: no blocking findings.
- No integration test: docs-only change (a spec, changelog files, the lawyer row, the club spec pointer, this log).

## Open problems / next steps

- The owner's decision session answers Q-CF01…Q-CF13, including the Ask First items Q-CF10…Q-CF12, and labels the phase stories `phase-ready`.
- L-CF1…L-CF3 go to the lawyer with the batched list. They gate production only.
