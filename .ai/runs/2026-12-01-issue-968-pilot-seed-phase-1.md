# Issue #968 — pilot club seed, phase 1

- **Date:** 2026-12-01
- **Agent / tool:** Claude Code (Opus 5.5), `om-auto-fix-issue` → `om-auto-implement-spec`, cezar task `c53f770b-a286-45a0-9692-c93365c6feb7`
- **Trigger:** cezar queue (`cezar` label on #968), after the owner's decision of 2026-11-30 on #968 and the merge of the spec PR #969
- **Spec / issue / branch:** `.ai/specs/implemented/2026-11-30-vereino-pilot-club-seed.md`, #968, `feat/issue-968-pilot-club-seed`
- **Status:** completed (phase 1; PR opened)

## Goal

Build phase 1 of the pilot club seed spec: `yarn mercato club_core seed-pilot --slug <slug> --profile <path> [--dry-run]`
with its guards, the ledger table, the contributors of `club_core`, `groups` and `people`, the invited test accounts
without e-mail, the summary, docs and tests TEST-PL01/02/03/06/07. Phases 2 (calendar) and 3 (fees, messages) follow on
their own PRs.

## Steps

1. Duplicate guard (no other run of #968), claim (assignee, `in-progress`, `🤖` comment), branch renamed.
2. Read the spec and the owner's answers (Q-PL01…Q-PL09 confirmed, Ask First Q-PL02/03/04 approved on #968).
3. Explore subagent mapped the people/groups/club_core write paths (which commands accept a job context, entity fields).
4. Pure library `club_core/lib/pilot-seed/` (environment, profile, names, plan, summary) with unit tests at 100 %.
5. `foundation/lib/pilot-seed.ts` (steps, plan and ledger types, contributor validation) + `services/pilot-seed.ts`
   (`registerPilotSeedContributor`), exported from `@/modules/foundation`.
6. Ledger entity `PilotSeedItem` + migration `Migration20261201021338_club_core` (generated offline, snapshot block
   inserted by hand in the snapshot's style, second `db:generate` reports no changes); table in `CLUB_CORE_CLUB_TABLES`.
7. Orchestrator `club_core/services/pilot-seed.ts` and the CLI command; contributors in `club_core`, `groups`, `people`.
8. `people.persons.create_account` body moved to `people/services/person-accounts.ts` (`createPersonAccount`);
   `createAccount` gained `sendInviteEmail` (see decisions).
9. Docs (`docs/ops/clubs.md` section, `docs/ops/pilot-club.example.json`), `AGENTS.md` exception line,
   `BACKWARD_COMPATIBILITY.md`, spec status / Open Questions / changelog file, lesson.
10. Integration tests TEST-PL01 (with PL03, PL06), TEST-PL02, TEST-PL07.

## Decisions

- `auth.users.create` refuses a user with neither password nor invitation e-mail, so `createAccount({ sendInviteEmail:
  false })` writes the invited user the way `setupInitialTenant` does (lesson
  `invited-account-without-email-needs-direct-user-write`); spec text corrected.
- Groups have no birth-year columns: `ageFrom`/`ageTo` come from the birth years; the age category is matched by the
  dictionary entry's value or label (the example uses `zak`, `orlik`).
- No "main place" on the club: the main place is a `pitch` place (a bookable leaf for phase 2); the public contact goes
  on the section.
- Image consent is "not given" (a club-side refusal needs a note in a job context); medical never seeded.
- E-mails are unique per tenant on the platform, so a test e-mail used by another pilot club is no conflict (spec text
  corrected).
- Refusal reasons are CLI statuses, not HTTP error codes, as for `create-club`.
- `people.persons.create` sets `pesel_hash` and `external_id_hash` itself: TEST-PL07 showed persons created by the
  job command had no lookup hash (only rows updated later had one), so adoption and the command's own duplicate check
  missed them (lesson `lookup-hash-missing-on-job-context-insert`).
- The D-024/D-026 decision records are frozen ("a superseding record approved by the owner"); the new caller is recorded
  in the `AGENTS.md` exception line and the lookup's docstring, as for the offboarding commands.

## Files changed

See the PR diff: `club_core` (cli, entity, migration, snapshot, lib/pilot-seed, services/pilot-seed*, di, club-tables,
queries docstring), `foundation` (lib/pilot-seed, services/pilot-seed, services/accounts, index), `groups`
(services/pilot-seed-contributor, di), `people` (services/person-accounts, services/pilot-seed-contributor,
commands/accounts, di), tests, docs, `AGENTS.md`, `BACKWARD_COMPATIBILITY.md`, spec, changelog, lesson.

## Commands and results

- `yarn typecheck` — exit 0.
- `npx jest src/modules/club_core/lib/__tests__/pilot-seed` — 23 passed, 100 % lines/branches/functions on `lib/pilot-seed`.
- `npx jest src/modules/foundation/lib/__tests__/pilot-seed` — 3 passed, 100 %.
- `yarn db:generate` (offline) — `club_core: generated …`; after the snapshot fix `club_core: no changes`.

- `yarn test:integration:vereino --filter TEST-PL01` — first run failed (`expect(received).toEqual(expected)`: the
  test compared `people_persons.email`, which is stored encrypted); assertion changed to count non-null e-mails; then
  1 passed.
- `--filter TEST-PL02` — 1 passed.
- `--filter TEST-PL07` — failed: `Expected: "unchanged" Received: "seeded"`, counts `Person {created: 2}`,
  `Guardianship {created: 1}`; probe showed `external_id_hash` null on job-created persons; fixed in
  `people.persons.create`; then 1 passed (fresh build).
- On the fixed build: TEST-PL01, TEST-PL02 passed again; TEST-L13 (2 passed), TEST-F06, TEST-004 (persons create
  duplicate checks) passed.
- `yarn lint` — clean after moving the ORM-bound types out of `foundation/lib` and the `node:fs` reads out of lib tests.

- `yarn verify` (full) — all 25 steps passed (after fixing `secrets:check`: a non-reserved e-mail domain in a unit test;
  `format:check`; `i18n:check-hardcoded --strict`: two internal error texts).
- `yarn guard` — no blocking findings; warning: `AGENTS.md` changed (the approved Q-PL03 exception line).

## Open problems

- None known. The test e-mails of a seeded pilot receive scheduled-job mail once the accounts are active (spec *Risks*).

## Next steps

- Phase 2 (calendar and history) and phase 3 (fees and messages) on their own PRs once this merges.
