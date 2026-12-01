# Spec: pilot club seed command (#968)

- **Date:** 2026-11-30
- **Agent / tool:** Claude Code (Opus 5.5), om-auto-fix-issue → feature route → om-auto-write-spec → om-spec-writing `--autonomous`, Cezar run d462d5c9
- **Trigger:** `cezar` label on issue #968, filed by the owner
- **Spec / issue / branch:** `.ai/specs/implemented/2026-11-30-vereino-pilot-club-seed.md`, #968, `docs/issue-968-pilot-club-seed-spec`
- **Status:** completed (design-only spec PR; owner answers Q-PL01…Q-PL09)

## Goal

The issue asks for the spec first (design-only), then the build, with the owner's choices left as Open Questions with
recommended defaults. This run writes the spec. The build waits: `om-auto-implement-spec` refuses a `Draft` spec, and
phase 1 has Ask First items (migration, a new caller of a system-scope lookup, writes that bypass commands).

## Steps

1. Duplicate guard: no other queued or running run for #968. Claimed #968 (assignee, `in-progress`, `🤖` claim comment
   naming this run). Renamed the task branch to `docs/issue-968-pilot-club-seed-spec`.
2. FR triage: no existing seed-pilot code, spec or PR.
3. A read-only subagent mapped the domain layer: CLI registration, slug lookup, job contexts, the create commands per
   module and whether a job context is accepted, past-date guards, unique keys, test fixtures, `docs/ops/clubs.md`.
   Checked myself: `createAccount` hard-codes `sendInviteEmail: true`; the club data contributor token pattern;
   `VEREINO_ENVIRONMENT` / `RAILWAY_ENVIRONMENT_NAME` in the boot check.
4. Wrote the spec (prefix `PL`) and its changelog file; `yarn spec-questions:check`, `yarn spec-changelogs:check` green.
5. A fresh-context subagent reviewed the spec adversarially (3 critical, 5 high, 7 medium, 4 low; every fact checked
   against the code). Fixed in the spec: the test accounts' platform roles are recomputed only by subscribers, which
   direct writes skip → accounts after memberships and an explicit `people.roleSync.syncPersonRoles`; an option on
   `createAccount` alone would force the seed to copy `create_account` → the command body moves into a `people`
   service with a `sendInviteEmail` switch; a `--today` argument contradicted every module's real clock → dropped,
   tests assert relative to the real date; a production deny-list fails open → allow-list (`staging` or no
   deployed-host variable); a crash between a job command's row and its ledger row broke re-runs → adoption by natural
   key (person `externalId = pilot:<key>`, account by e-mail in the organization) and TEST-PL07; directly written
   charges would collide with the daily `generate_due` job → `writeGeneration`; cash receipts would break the nightly
   invariants → `lockReceiptNumbering`; later scheduled reminders do reach the test accounts → documented risk;
   today's sessions belonged to both writers → history ends the day before the anchor; advisory lock across pooled
   transactions → ledger lease row; `club_core` reading `groups_groups` → per-contributor `preflight`; the profile
   fields listed; attendance `source` corrected (declaration source `link`); outline copy needs explicit session ids;
   plan types in `foundation`; BC rows, `CLUB_CORE_CLUB_TABLES`, helpers moved out of command files
   (`di-commands:check`). Scope: one capability, no split.

## Decisions and reasons

- **Findings worth the owner's attention:** most create commands refuse a CLI (job) context, the API refuses history by
  design, `threads.create` always e-mails, `createAccount` always sends the invitation, there is no production detection
  for CLI commands and no "seeded" column. The spec therefore proposes per-module pilot seed contributors that write
  through each module's data layer without events (Q-PL04 ⚠), a ledger table in `club_core` (Q-PL02 ⚠, migration),
  the existing shell-only slug lookup (Q-PL03 ⚠, new caller), an internal `sendInviteEmail` input (Q-PL05).
- History anchored at the first run so a re-run on any day is a no-op (Q-PL06).

## Files changed

- `.ai/specs/implemented/2026-11-30-vereino-pilot-club-seed.md` (new)
- `.ai/specs/changelog/2026-11-30-vereino-pilot-club-seed/2026-11-30-initial-draft.md` (new)
- this run log

## Commands and results

- `yarn spec-questions:check` — valid; `yarn spec-changelogs:check` — valid.

## Open problems / next steps

- Owner answers Q-PL01…Q-PL09 on the spec PR; then the status moves to `Ready for implementation` and phase 1 is built
  on its own PR (`om-auto-implement-spec`), closing #968 with phase 3.
