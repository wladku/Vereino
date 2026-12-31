# Run log — #2133 the go-live page after the company (P55)

- **Trigger:** cezar `vereino-issue` run fd56672d (label `cezar` on #2133), skill `om-auto-fix-issue`.
- **Issue:** #2133, source `.ai/analysis/2026-12-30-gap-analysis-round-5.md` → P55.
- **Branch:** `docs/issue-2133-go-live-after-company`. Route: `direct` (docs only, no spec).

## Steps

1. Duplicate guard: no earlier queued or running run for #2133. Claimed the issue (assignee, `in-progress`, 🤖
   comment).
2. Re-checked every reference of P55 on `main` (30312dd5a): `docs/ops/go-live.md` (date line, G-0 unticked, the
   "parked on G-0" line), `people/lib/invitation-reminders.ts` (`VEREINO_INVITATION_REMINDERS`), `deploy.md`
   (`VEREINO_DUTIES`, `VEREINO_INVITATION_REMINDERS`), `calendar-feeds.md`, `web-push.md`.
3. Built the switch map from the *Blocks* column of `docs/compliance/legal-verification.md` → *Items for the lawyer*
   and checked each switch in code: `OPEN_EVENTS_SIGNUP_PRODUCTION` (`open_events/lib/entries.ts`, production only),
   `VEREINO_ACCOUNT_LINKS` (`account_links/lib/rules.ts`, also needs `VEREINO_CLUB_DOMAIN`),
   `VEREINO_PILOT_LAPSE_RULE`, `VEREINO_CALENDAR_FEEDS`, `VEREINO_WEB_PUSH`, `VEREINO_LIBRARY_*`,
   `training starter-sync`; club settings `lifts_enabled` and section `accepts_applications` (`club_core.manage`).
   `VEREINO_FIXTURE_PASTE` does not exist in code (phase 3 not built). The operator CRM module is not built.
4. Edited `docs/ops/go-live.md`: G-0 ticked with 2026-12-22, the agreements it named moved to the gates that need them
   (G-8, G-13, G-15); the "parked" paragraph says only the owner removes `blocked`; date line 2026-12-30; new section
   *Production switches* with **G-18** (instance switches, club switches, features with no switch); G-16 waits for
   G-18; shortest path updated.

## Decisions

- No legal conclusion: each row only maps an open item to the setting that turns its feature on and to who does it.
- Features with no switch (declarations, absence notices phase 2, substitutions and hours, attendance statistics,
  medical expiry, image consents) are listed as such, because a checklist row that named a switch for them would be
  wrong; they are on `main` and held back only by the gate order (G-5, G-14 before G-16). Worth the owner's attention.
- "Both languages": `docs/ops/` is an English-only operator runbook (no `pl` twin exists for any ops page); the
  page carries no UI text, so no catalog change.
- No `blocked` label touched.

## Files

- `docs/ops/go-live.md`
- `.ai/runs/2026-12-30-issue-2133-go-live-after-company.md`

## Commands and results

- `yarn verify`: `[verify] all 28 step(s) passed` (lint: 1 warning in existing code, 0 errors).
- `yarn guard`: no blocking findings.
- No integration test: docs only, no spec file under `packages/app/.ai/qa/tests` changed.

## Open problems / next steps

- The owner removes `blocked` on issues parked only on G-0 (housekeeping, not an agent's).
