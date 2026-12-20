# Run: #1759 spec for the family invitations after the import (E53-S01)

- **Trigger:** cezar `vereino-issue` run (issue labelled `cezar`, 2026-12-19); skill `om-auto-fix-issue` with the repo-local override, then `om-spec-writing`. Cezar task `46655dc3-ebaf-494d-8be7-97a0cce10494`.
- **Issue / spec:** #1759 (epic #1756, E53; gap analysis P1). Spec `.ai/specs/2026-12-19-vereino-family-invitations-after-import.md` (Draft).
- **Branch:** `docs/issue-1759-family-invitations-spec` (cezar worktree).
- **Goal:** write a design-only spec covering the bulk invitation, the joined counter, the one reminder, "invited at" without a migration, and the lawyer line. Open a ready docs PR. Do not implement.

## Steps

1. Duplicate guard. One other queued run for #1759 exists (`0c549491…`, created 21:01Z). It was created after this run (20:56Z), so this run proceeds. Claimed the issue (assignee, `in-progress`, `🤖` claim comment naming this run, worktree and branch).
2. Read the gap analysis P1 and the epic #1756. Read the owner comment of 2026-12-19: the reminder after 5 days (club setting, default 5), once, is a decision, not a question.
3. Re-checked the gap analysis references on `main` `738761cc3`:
   - the import creates no accounts;
   - `create_account` is per person and administrator only;
   - `share_invitation` and the pending list are unchanged.
4. Code facts that shaped the design:
   - "Invited at" is `accountView().invitedAt` = the platform user's `created_at` (`foundation/services/accounts.ts`), already returned by the pending list. No migration is needed.
   - "Sent once" can be the foundation dispatch idempotency key (`existingKeys`, unique index), as the medical reminders do.
   - The re-send link lives 60 minutes, so the reminder carries a fresh 7-day personal invitation link as a per-recipient dispatch secret (the `payments.order_link` pattern).
   - `people_invitation_links.created_by_user_id` is NOT NULL, and the reminder job has no user (Q-FI05).
   - Club settings are columns, so the club setting is an Ask First migration (Q-FI04).
   - `create_account` requires a birth date, which import sheets rarely hold for guardians (Q-FI02, a launch risk).
5. Wrote the spec from `SPEC-000-template.md`, with the Open Questions table kept (the issue asks for recommended defaults, and Ask First items are not decided), plus the changelog file `2026-12-19-initial-draft.md`.
6. A fresh-context review subagent confirmed every factual claim and found these problems:
   - the club lock as written did not cover `createPersonAccount`'s three transactions;
   - the reminder window bound was inconsistent with TEST-FI07;
   - the coordinator authorization seam was vague;
   - the reminder key should be the person id, not the user id;
   - the reminder could end a started setup link;
   - the production fallback contradicted the owner's default;
   - the isolation probes sat in the wrong phase;
   - the Q-FI05 default recorded the wrong author.

   All were fixed in the spec.

## Decisions

- Chunked synchronous sends driven by the client (≤ 50 per call, the server intersects the ids with a fresh plan) instead of a queue worker: the send is idempotent by construction, and no new worker or progress contract is needed.
- Every Ask First item is listed and not decided: three routes and one command, the club job key `people:invitation-reminders`, the phase 3 migration, and the coordinator feature.

## Commands and results

- `yarn spec-questions:check`: valid. `yarn spec-changelogs:check`: valid.

## Results

- `yarn verify`: `all 28 step(s) passed` (lint: 0 errors, existing warnings only).
- `yarn guard`: no blocking findings.
- No integration test: docs-only change (a spec, its changelog file, this log).

## Open problems / next steps

- The owner's decision session answers Q-FI01…Q-FI06 and the Ask First items, then labels the phase stories `phase-ready`.
- The lawyer line (Q-FI06) goes into the consolidated lawyer brief E55.
