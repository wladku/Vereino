---
type: plan
date: 2026-12-13
author: Claude (cezar run for #1540), for Władek Kuć
decision: D-063 point 2 and point 4 (`decisions/D-063-source-available-core-and-private-operator-tools.md`)
status: proposal — the order and the carry-over are the owner's defaults from #1540; the Ask First items below were resolved by the owner on 2026-12-13 (all defaults accepted)
---

# D-063: plan for moving the operator tools to `wladku/vereino-enterprise`

This is a plan only. No code, migration, spec or dependency moves in #1540. Every move below happens in later PRs: the
build in the private repository, and the removal on public `main` in its own public PR.

## Scope

| Epic | Public issues | Public code today | Open public work on hold |
|---|---|---|---|
| E34 pilot register (D-048) | #983 | module `pilot_register` on `main` (phases 1–4: #993, #994, #995, #1027; later #1233, #1262, #1282) | none |
| E45 usage statistics (D-060) | #1388, #1396 (phase 1, closed), #1397 (phase 2), #1398 (phase 3), #1514 (QA follow-ups of phase 2) | phase 1 on `main` inside `pilot_register` (#1399) | phase 2 on branch of closed PR #1429; phase 3 on branch of closed PR #1428 |
| E46 operator CRM (D-062) | #1417, #1418 (spec, closed), #1444 (phase 1), #1445 (phase 2), #1446 (phase 3) | spec only | phase 1 on branch of closed PR #1452 |

Grant settlement (E41, D-056) already moved its spec to the private repository and is not part of this plan. Later
operator work named by D-063 point 2 (billing basis, cross-club reports, municipality and federation views) starts in
the private repository and needs no move.

## Preconditions (before the first move)

1. **#1529 phase 1 (PR #1534) and its spec (PR #1530) are merged.** The club-facing access state (table
   `club_core_access_states`, command `club_core.access_state.set`, route `GET /api/club_core/access-state`, the banner,
   the settings section and the club notices) then lives in `club_core`, and `pilot_register` only writes it.
2. **#1537 (PR #1539) is merged.** `clubCoreClubList.listClubs(caller)` is the public, generic list of live clubs that a
   cross-club caller in a tenant without a club (the operator tenant) uses instead of its own system-scope query.
3. **PR #1538 is merged**: the D-063 note that the operator tool group is switched on by one licence key issued for the
   operator tenant.
4. **The Enterprise overlay runs on staging**: #853 owner steps done (2026-12-12), #1520 (overlay image) closed.

Before the pilot register itself leaves public `main` (step 4 of the order below), two more public pieces land:

5. **#1529 phase 2**: the command interceptor, `apiRequestGuard`, the page middlewares, `/club/lapsed`, the public
   intake seam (`clubCore.publicIntake`) and the `account_links.clubAccess` hook move to `club_core`. After it a build
   without `pilot_register` keeps every club-facing behaviour (TEST-AS02 is that phase's exit gate).
6. **#1529 phase 3**: the usage counters get generic names (`clubUsageCounts.<module>`), so no public module names an
   operator feature.

## What stays public

- **`club_core`**: the access state of #1529 (all three phases) and the club list service of #1537, with their tables,
  command, routes, notices, CLI (`club_core access-state clear`) and tests. Their command id and DI tokens are protected
  contracts, because the private modules consume them (Q-AS02 of the club access state spec).
- **Generic counters**: `packages/core/src/usage-metrics.ts`, the four usage contributors in `people`, `activities`,
  `communication` and `payments`, `activeAccountSignIns` in `foundation`, and `groupsActiveParticipantCount` in `groups`
  (D-063 point 2: "a module's own aggregate counts").
- **The licence gate and the overlay**: `enterpriseFeatures` in `foundation`, the trusted key list, the overlay script,
  the fixture `enterprise_demo` and the `enterprise-switch` block in `src/modules.ts`, which gets the operator module ids
  and nothing else. The licence-key switch of PR #1538 needs no public code beyond the existing gate (DD-E04 to DD-E07 of
  the Enterprise package spec).
- **Generic platform guards that name no operator feature**, if the owner keeps them public (Q-MV05): the club-role
  feature deny of E46 phase 1 (`foundation/lib/feature-deny.ts`, `services/acl-deny.ts`).
- **Public history**: everything already published stays in the public history under the licence it was published with
  (D-063 point 4).

## What is carried over, per epic

### E34 pilot register (#983)

- **Source**: the directory `packages/app/src/modules/pilot_register/` of public `main` at the commit where #1529 phase 2
  and phase 3 have landed; the move PR in the private repository records that SHA. It goes to
  `src/modules/pilot_register/` of `@vereino/enterprise` with the same module id, so ACL features, event ids, job keys and
  CLI names stay the same.
- **Migrations**: the four files `Migration20261201091958`, `Migration20261201132925`, `Migration20261202092339`,
  `Migration20261210070546` and `.snapshot-open-mercato.json` move byte for byte with their names. Staging and production
  have already applied them, so nothing re-runs and every register row, snapshot, tier and usage row is kept (Q-MV01).
- **Cross-club reads**: the module's own system-scope helpers (`clubsWithJobState` for the shell backfill and the sync)
  are replaced by `clubCoreClubList` (#1537), so the private module needs no `AGENTS.md` exception of its own for the list.
- **Tests and fixtures**: `packages/app/.ai/qa/tests/pilot_register/TEST-PR01…PR10`, `TEST-US01…US04`, `TEST-US08`,
  `_fixtures/pilot-register.ts`, `_fixtures/usage.ts` and `_fixtures/isolation/inventory/pilot_register.json`.
- **Spec**: `.ai/specs/implemented/2026-12-01-vereino-pilot-register.md` and its changelog folder (Q-MV03).
- **Docs**: the pilot register sections of `docs/ops/clubs.md` and the `AGENTS.md` exception paragraph of the pilot
  register (Q-MV04).

### E45 usage statistics (#1388)

- **Phase 1 (#1396, merged in #1399)** lives inside `pilot_register` (spec DD-US01) and moves with it; nothing separate.
- **Phase 2 (#1397)**: branch `feat/issue-1397-usage-detail-quiet-weekly` at `8ecbce152` (closed PR #1429). Its commits are
  carried over as one patch with the paths rewritten from `packages/app/src/modules/pilot_register/` to
  `src/modules/pilot_register/`. Its migration (`quiet_since`, `quiet_last_notice`) never shipped, so it is generated
  again in the private repository rather than copied. The two QA findings of #1514 are fixed in the same private story.
- **Phase 3 (#1398)**: branch `feat/issue-1398-usage-backfill-retention` at `2b403f411` (closed PR #1428), carried over the
  same way. Its `docs/ops/clubs.md` section goes to the private repository's operations notes.
- **Spec**: `.ai/specs/2026-12-09-vereino-operator-usage-statistics.md` and its changelog folder.
- **Stays public**: the generic counters listed above.

### E46 operator CRM (#1417)

- **Phase 1 (#1444)**: branch `feat/issue-1444-enable-crm-module-operator` at `19f75b826` (closed PR #1452). The
  operator-only parts (operator features, the seed and pipeline in `init-operator-scope`, the guards, the inventory
  `customers.json`, `PLATFORM_CLUB_TABLES` entries) move. The manual QA of PR #1452 found that a platform superadmin who
  switches into the operator tenant passes the ACL; the private story fixes that before the module is enabled anywhere.
- **Where the Open Mercato `customers` module is enabled**: inside the `enterprise-switch` block, so a public build does
  not enable it (Q-MV05).
- **Phases 2 and 3 (#1445, #1446)**: not built yet; they are built only in the private repository. The CSV parser that
  phase 3 moves to `@vereino/core` is generic and may stay a public change (its own public PR, no operator wording).
- **Spec**: `.ai/specs/2026-12-10-vereino-operator-crm.md` and its changelog folder.

### Branches

The three branches above (`feat/issue-1397-…`, `feat/issue-1398-…`, `feat/issue-1444-…`) are kept unchanged on the public
remote until the private story that carries each one has merged. No agent deletes them; deleting them afterwards is the
owner's call (Q-MV06).

## Order of moves

| Step | Where | What | Depends on |
|---|---|---|---|
| 0 | public | merge #1530, #1534, #1539, #1538 | — |
| 1 | public | #1529 phase 2 (guards and seams to `club_core`) and phase 3 (generic counter names) | step 0 |
| 2 | private | operator group prerequisites: the operator module id list, the operator-tenant guard, the operator licence key per instance | step 0 |
| 3 | private | the pilot register with usage statistics phase 1, behind the operator key, running on staging with every existing row kept | steps 1, 2 |
| 4 | public | one removal PR: `pilot_register` leaves public `main` (module directory, the `@app` line in `src/modules.ts` replaced by its id in the `enterprise-switch` block, `vereino-modules.json`, tests and fixtures, the `SWEEP_SCHEDULES`/`CLUB_JOBS` counts of `ISSUE-629`, `docs/ops/clubs.md`, the `AGENTS.md` paragraph, the spec status) | step 3 proven on staging; Q-MV01 to Q-MV04 answered |
| 5 | private | usage statistics phase 2 (with #1514) and phase 3 from the kept branches | step 3 |
| 6 | private | operator CRM phases 1, 2, 3 | step 3; Q-MV05 |
| 7 | public | close the open public issues #983, #1388, #1397, #1398, #1514, #1417, #1444, #1445, #1446 with a pointer to the private story; owner decides on the three branches | the matching private story merged |

Steps 5 and 6 do not wait for step 4. Production gets the private build only after step 4, so the public and the private
`pilot_register` are never loaded together.

## Issues in `wladku/vereino-enterprise`

The owner filed the private stories on 2026-12-12; this plan maps the public work onto them and files nothing new there.

| Step | Public source | Private issue |
|---|---|---|
| — | D-063 point 2 design record | #20 |
| 2 | prerequisites | #22 |
| 3 | E34 #983 | #23 |
| 3 | E45 phase 1 #1396 | #24 |
| 5 | E45 phase 2 #1397 (with #1514) | #25 |
| 5 | E45 phase 3 #1398 | #26 |
| 6 | E46 phase 1 #1444 | #27 |
| 6 | E46 phase 2 #1445 | #28 |
| 6 | E46 phase 3 #1446 | #29 |

Still to file, in the public repository: the removal of step 4 (after step 3 runs on staging), and #1529 phases 2 and 3 if
they are not tracked yet. The #1514 findings are added to private #25 by the owner or that story's run, not filed again.

## Questions for the owner (Ask First)

All six resolved on 2026-12-13: the owner accepted every recommended default ("Owner decision (2026-12-13)" comment
on #1540 and PR #1543); that comment is the explicit Ask First yes for the ⚠ items.

| Id | Question | Recommended default | Owner decision |
|---|---|---|---|
| Q-MV01 | ⚠ Migrations: may the removal PR (step 4) delete the four shipped `pilot_register` migrations and the snapshot from public `main`, now that they move byte for byte to the private module with the same id? | Yes: same file names and module id, so no database re-runs them; no new migration in either repository | Resolved 2026-12-13: yes, default accepted (owner, #1540) |
| Q-MV02 | ⚠ Tables in a public-only build: leave the `pilot_register_*` tables untouched (orphaned, no code reads them), or drop them with a public migration? | Leave them; a drop destroys operator data and is not needed by any club | Resolved 2026-12-13: leave them, default accepted (owner, #1540) |
| Q-MV03 | Specs: `AGENTS.md` says never delete a spec, D-063 says specs move. Archive the three public specs (`Status: Archived`, pointer to the private repository) and keep later changes private, or delete them from public `main`? | Archive in public; the private copy is the live one | Resolved 2026-12-13: archive in public, default accepted (owner, #1540) |
| Q-MV04 | ⚠ `AGENTS.md`: may the removal PR delete the pilot register paragraph of the system-scope exceptions (the private `AGENTS.md` carries it), keeping only the `club_core` entries of #1529 and #1537? | Yes, in the same removal PR | Resolved 2026-12-13: yes, default accepted (owner, #1540) |
| Q-MV05 | E46: enable the Open Mercato `customers` module only inside the `enterprise-switch` block, and keep the generic club-role feature deny (`foundation/lib/feature-deny.ts`) public? | Yes to both; the deny names no operator feature | Resolved 2026-12-13: yes to both, default accepted (owner, #1540) |
| Q-MV06 | The three kept branches: delete after their private story merges, or keep for good? | Owner deletes after the private merge; until then they stay | Resolved 2026-12-13: owner deletes after the private merge, default accepted (owner, #1540) |

## Exit check for this plan

- Each epic lists what is carried over and from which branch or commit.
- What stays public is listed and names no operator feature.
- The order starts only after #1529 (PR #1534) and #1537 (PR #1539) are merged.
- No code, migration or dependency changed in #1540.
