# Run: grant settlement spec — owner answers, Enterprise module (2026-12-09)

- **Trigger:** cezar quick task `89589539` (owner request): record the owner decision of 2026-12-09 on #1344 in `.ai/specs/2026-12-08-vereino-grant-settlement.md` and open a docs-only PR.
- **Issue / spec story / branch:** epic #1344, spec story #1345 / `docs/grant-settlement-owner-answers` (from `origin/main` 424a91ad5).

## Steps

1. Read the owner comment on #1344 (author association `OWNER`), the grant settlement spec and the Enterprise spec (`.ai/specs/2026-11-23-vereino-enterprise-package.md`: DD-E01…DD-E12, boundary table, phases) and the public fixture `packages/app/.ai/qa/fixtures/enterprise-overlay/` (how an Enterprise module registers, seeds role features and keeps its isolation inventory).
2. Open Questions: filled every Resolution cell (Q-G01 Enterprise with the owner exception to DD-E09 (2); Q-G12 approved; Q-G13 refused; Q-G02, Q-G04, Q-G05, Q-G07, Q-G08, Q-G09, Q-G14…Q-G17 defaults; Q-G03, Q-G06, Q-G10 defaults until the lawyer answers, on the lawyer list; Q-G11 confirmed D-056).
3. Rewrote DD-G13 and every core statement (TLDR, Proposed Solution, Users/Permissions, Reuse and Ownership Map, Architecture, API notes, Data Models migrations line, Integration Coverage, Implementation Phases, Rollout, Risks) for the private package `@vereino/enterprise` behind `enterpriseFeatures`.
4. Phase 4 (XLSX) marked dropped with REQ-G10, TEST-G14, AC-G07; DD-G10 updated.
5. Status set to `Ready for implementation (phases 1–3)`, with the note that building waits for the private repository (#853).
6. Changelog file `.ai/specs/changelog/2026-12-08-vereino-grant-settlement/2026-12-09-issue-1344-owner-answers-enterprise.md`.

## Decisions

- **Role features** go into the module's own `setup.ts` `defaultRoleFeatures` instead of the public `@vereino/core` `roleCatalogue` (the draft's plan): the owner wants nothing of the module in the public repository, and the fixture's `enterprise_demo` seeds its features the same way.
- **Registration line:** the only public line naming the module is its id in the `modules.ts` switch block (Enterprise spec DD-E03). The public `enterprise-overlay` job builds with the fixture package, which has no `grant_settlement`, so the phase 1 public PR must keep that job green (for example an id-only stub module in the fixture). Recorded as part of DD-G13 and as a risk; the exact form is left to the phase 1 PR.
- **Licence states:** `off` → 404 and no menu item; `read_only` (expired key) → reads and exports keep working, writes 409 `enterprise_feature_read_only` (DD-E07). This softens the DD-E09 (2) exception: a club never loses access to its grant records. New test TEST-G15 and AC-G10 cover it.
- **`activities` read service** (phase 3) stays a public, generic service that names no grant, approved by Q-G12; it ships as its own small public PR.
- **Enterprise spec unchanged:** its boundary table already lists grant settlement as Enterprise, and the owner said it stays as it is.

## Files changed

- `.ai/specs/2026-12-08-vereino-grant-settlement.md`
- `.ai/specs/changelog/2026-12-08-vereino-grant-settlement/2026-12-09-issue-1344-owner-answers-enterprise.md`
- `.ai/runs/2026-12-09-grant-settlement-owner-answers.md`

## Commands and results

- `yarn verify`: all 27 steps passed (exit 0).
- `yarn spec-changelogs:check` and `yarn format:check` after the last spec edit: pass.
- `yarn guard`: no blocking findings.

## Open problems / next steps

- Building phases 1–3 waits for `wladku/vereino-enterprise` and Cezar's access to it (#853, owner step).
- Q-G03, Q-G06, Q-G10 go to the batched lawyer list.
