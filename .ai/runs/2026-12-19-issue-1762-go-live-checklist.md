# Run: production go-live checklist (#1762)

- **Goal and trigger:** cezar run `0f85e0ac` (`om-auto-fix-issue`), issue #1762 (E55-S02, epic #1758, gap analysis P4):
  write `docs/ops/go-live.md`, one ordered checklist of the gates before the first real club data on production.
- **Branch:** `docs/issue-1762-go-live-checklist`. Route: `direct` (docs only, no code, no decision changes).

## Steps

1. Duplicate guard: one other run of #1762 (`14518a12`, queued, created later) — this run is the earliest and goes on.
   Claimed #1762 (assignee, `in-progress`, 🤖 claim comment).
2. Read gap analysis P4 and the current state of every source issue: #934, #955, #956, #1037, #1038, #740, #743,
   #747, #855, #856, #852, #849, #1664, and the Play spec's GP-AC-01/03/09/10/13; checked the PRs they cite (#957,
   #1197, #1524, #1525, #807, #827, #1667 merged; #1097 closed, branch kept).
3. Wrote `docs/ops/go-live.md`: gates G-0…G-17 in four stages (company; staging on the VPS and outside checks;
   production host; sign-off and the first club) plus the Play release after the first club, each with who, what it
   waits for and its issue; lawyer gates linked to `docs/compliance/legal-verification.md#items-for-the-lawyer`
   (consolidated by E55-S01, #1761).

## Decisions

- The Play release (G-17) is listed after the first club, not as a gate for it: GP-AC-09 needs production, and the
  Play spec says Q-GP11/Q-GP12 block only the store release.
- G-14 (compliance pack) does not wait for P-0: P-0 closes only when the club's DPA is signed (G-15), which itself
  follows the approved pack (owner decision of 2026-11-27 on #856).
- Only facts recorded in the issues, specs and runbooks; no new decision. Only the fictional club KS Victoria is named.

## Files changed

- `docs/ops/go-live.md` (new)
- `.ai/runs/2026-12-19-issue-1762-go-live-checklist.md` (this log)

## Commands and results

- `yarn verify` (full): steps 1–6 passed (generate, typecheck, entity-tables, typecheck:packages, typecheck:qa,
  lint), then `FAIL secrets:check` — `docs/ops/go-live.md:49 [email] supera***` (the platform's default
  super-administrator address written out). Reworded to name the `acme.com` seed without an address.
- `yarn verify --from secrets:check`: all 22 remaining steps passed (`[verify] all 22 step(s) passed`).

## Open problems / next steps

- When a gate passes, tick it in `go-live.md` in the PR that links its evidence.
