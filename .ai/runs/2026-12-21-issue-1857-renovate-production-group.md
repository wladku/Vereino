# Run: issue #1857 — group non-major production dependency updates in Renovate

- **Goal and trigger:** cezar `vereino-issue` run (task `79228a14`), triggered by the `cezar` label on #1857 (filed by the owner). Group production dependencies, minor and patch, into one weekly Renovate PR.
- **Issue / branch:** #1857, `feat/issue-1857-group-weekly-renovate-prod-deps`.
- **Spec:** engineering standards S16.2 / ADR-016 (`.ai/specs/2026-10-21-engineering-standards-and-patterns.md`); direct change (config only), no new spec.

## Steps

1. Duplicate guard: no other queued or running run for #1857.
2. Claimed #1857 (assignee, `in-progress`, `🤖` claim comment).
3. `renovate.json`: added the package rule `production dependencies (non-major)` (`matchDepTypes: ["dependencies"]`, `matchUpdateTypes: ["minor", "patch"]`, `prPriority: 5`), modelled on the development-dependencies rule; listed the groups in the top-level `description`.
4. S16.2 now names the new group; changelog file `.ai/specs/changelog/2026-10-21-engineering-standards-and-patterns/2026-12-21-issue-1857-production-deps-group.md`.

## Decisions

- Majors stay separate (`separateMajorMinor`), P1/P2 rules stay first and disabled (a later rule without `enabled` does not re-enable them), schedule, `minimumReleaseAge`, lock-file maintenance and automerge unchanged.
- ADR-016 row already says "grouped" without listing groups; left as is.
- Open single-package PRs #1835–#1838 are left to Renovate, as the issue asks.

## Commands and results

- `npx --yes --package renovate -- renovate-config-validator renovate.json` → `Config validated successfully against 1 file(s)`.
- `yarn verify` → `[verify] all 28 step(s) passed` (exit 0).
- No integration tests: the change touches no route, page or test.

## Open problems / next steps

- After the next Monday window (2026-12-28), check the Dependency Dashboard #731 for at most one non-major production PR (not part of CI).
