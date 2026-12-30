# Run: spec close-outs, round 5 (#2132)

- **Goal and trigger:** issue #2132 (gap analysis round 5, P54, `.ai/analysis/2026-12-30-gap-analysis-round-5.md`), queued by the `cezar` label; unattended `om-auto-fix-issue` run (cezar task 9ef35b1c).
- **Branch:** `docs/issue-2132-spec-close-outs-round-5`. Docs only.

## Steps and decisions

Every row of the P54 table re-checked on `main` (`30312dd5a`) before editing:

| Row | Result |
|---|---|
| club management changelog: #2106, #2107, #2108 | three entries added (`2026-12-30-issue-2095-…`, `-2094-session-recovery-texts`, `-2097-…`); the #2107 row notes that the text names the coordinator while only the club administrator restores or reopens (P53, not fixed here) |
| invitation link changelog: #2107 | entry: REQ-IL04's invalid link now offers Sign in and Forgot password; REQ-IL04's own text left as written (history in the changelog) |
| club payments changelog: #2107, #2110 | two entries (wrong cash text, Today "waiting more than 3 days") |
| people life cycle changelog: #2112 | entry for the possible-duplicate warning (a warning, not a block) |
| four "design-only" banners | removed from the training outlines, Google Play, section sign-up form and open tournaments specs; one changelog entry each. Status lines and folders unchanged |
| calendar feed spec | left as it is (question 4 of the analysis, per the issue) |
| operator usage statistics | the banner already existed (#1750); it now also says the status line records the state of 2026-12-09 (epic #1388 closed 2026-12-14), as the grant settlement banner does; changelog entry |
| fixture import | no change: the close-out round 3 entry (`2026-12-28-issue-2046-close-out-round-3.md`) already records phases 0–2 built and phase 3 waiting for Q-FI04 |
| foundation scheduling primitives, non-goal | notes that substitutions and settlement were built later by `implemented/2026-12-13-vereino-coach-substitutions-and-settlement.md`; changelog entry |
| moved-spec links | `docs/ops/clubs.md:148` (family invitations), `implemented/2026-11-18-vereino-club-events-with-parts.md:10,249` (groups and activities parity; line 10 had the same broken path), `payments/README.md:3` (link text; the href was already right) now name `implemented/` |
| `backlog.md` | a dated note under "Last filed": epics from E40 on are filed from decisions and gap rounds, not listed here |

No UI text changed, so no catalog (en/pl) work. No example club named.

## Files changed

- `.ai/specs/changelog/**/2026-12-30-*.md` (13 new entries)
- `.ai/specs/2026-11-23-vereino-training-outlines-and-medical-expiry.md`, `.ai/specs/2026-12-03-vereino-google-play-android-app.md`, `.ai/specs/implemented/2026-11-25-vereino-section-sign-up-form.md`, `.ai/specs/implemented/2026-12-02-vereino-open-tournaments-external-sign-up.md`
- `.ai/specs/2026-12-09-vereino-operator-usage-statistics.md`, `.ai/specs/implemented/2026-10-27-vereino-foundation-scheduling-primitives.md`, `.ai/specs/implemented/2026-11-18-vereino-club-events-with-parts.md`, `.ai/specs/backlog.md`
- `docs/ops/clubs.md`, `packages/app/src/modules/payments/README.md`

## Commands and results

- Broken spec paths in the three link files: checked with a loop over `grep -noE "\.ai/specs/…\.md"` + `test -f`; none left after the fix.
- `yarn guard`: no blocking findings. `yarn spec-changelogs:check`: valid.
- `yarn verify`: all 28 steps passed (lint: one existing warning in `packages/ui/src/member/error-summary-model.ts`, not from this change; build 295 s).
- No integration test: docs only, no test file changed.

## Open problems / next steps

- Calendar feed spec status and folder wait for question 4 of the round 5 analysis.
- P53 (restore/reopen text names the wrong role) is its own issue.
