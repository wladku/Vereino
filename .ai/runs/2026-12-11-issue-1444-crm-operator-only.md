# Run: issue 1444 — enable the CRM module for the operator only (operator CRM spec, phase 1)

- **Goal and trigger:** cezar `vereino-issue` run (om-auto-fix-issue), triggered by the `cezar` label on #1444 (E46-S02). Build phase 1 of `.ai/specs/2026-12-10-vereino-operator-crm.md`: the upstream `customers` CRM for the operator tenant only, no club role reaching it.
- **Spec / issue / branch:** operator CRM spec phase 1 / #1444 (epic #1417, D-062) / `feat/issue-1444-enable-crm-module-operator`.
- **Approvals:** Ask First items Q-CR03 (enable `customers` + `feature_toggles` with their migrations) and Q-CR14 (`AGENTS.md` wording) approved by the owner on PR #1419, 2026-12-10, recorded in the spec's status line and *Open Questions*.

## Steps

1. Duplicate guard: no other queued or running run for 1444. Claimed the issue (assignee, `in-progress`, 🤖 comment naming the run, worktree and branch).
2. **Spike.** Read the installed `@open-mercato/core` 0.10.1 `customers` module: `requires` = `progress`, `dictionaries` (both on), `feature_toggles` (enabled here). Its other imports are a lib import of `workflows` (`registerWorkflowSafeCommands`, a registry call, no module needed) and `@open-mercato/ai-assistant` in `ai-tools/*` (inert: `ai_assistant` stays disabled). No further module is needed at run time, so nothing goes back to the owner. `yarn generate` passed; the production build and start ran in the integration runs below.
3. Enabled `feature_toggles` and `customers` in `src/modules.ts`.
4. **Barrier 1 (DD-CR03):** `foundation/lib/feature-deny.ts` (patterns `customers.*`, `feature_toggles.*`; allowed tenant `VEREINO_OPERATOR_TENANT_ID`, fail closed), `foundation/services/acl-deny.ts` (`stripDeniedFeatures` per tenant, `stripDeniedFeaturesEverywhere`, `aclDenyStatus`; clears the tenant's RBAC cache), the strip at the end of `foundation sync-role-acls-if-changed` (the deny list joins the role-ACL hash, so a changed list re-runs sync and strip), a `feature deny list` step in `club_core` `createClub` after the module defaults, and the shell command `foundation acl-deny status`.
5. **Barrier 2 (DD-CR04):** `pilot_register/lib/crm-guard.ts` (pure: CRM API and page prefixes, `crmAccessAllowed`, `crmGuardDecision`), called from the API catch-all and the backend page catch-all *before* the platform's feature check.
6. **Operator side (DD-CR02, DD-CR06):** `pilot_register/lib/crm-operator.ts` (the operator's CRM features: every installed `customers.*` except `customers.email.*`, plus `dashboards.view`; the "Vereino pilots" stages in en/pl); `init-operator-scope` gives the `operator` role those features, runs the upstream `customers` seed for the operator tenant and ensures the pipeline through the upstream commands (found by name; stages added only to a pipeline that has none).
7. **Club export/deletion (REQ-CR11):** the 24 `customer_*` tables with a `tenant_id` and `feature_toggle_overrides` joined `PLATFORM_CLUB_TABLES`.
8. **Isolation inventory (D-034):** `inventory/customers.json` (platform file, 58 routes / 107 methods, each `exempt` with the guard as the reason), generated with the check script's own `listPlatformRoutes`.
9. Unit tests: `feature-deny.test.ts`, `crm-guard.test.ts` (with the upgrade watch over the installed module's pages and API routes), `crm-operator.test.ts`, a hash case in `role-acl-defaults.test.ts`.
10. Integration tests TEST-CR01, TEST-CR02, TEST-CR08 under `.ai/qa/tests/pilot_register/`.
11. `AGENTS.md` wording (Q-CR14), ops note in `docs/ops/clubs.md` (*The operator CRM*), spec status `In progress` and a changelog entry.

## Decisions and reasons

- **The guards run in the catch-alls, not in `apiRequestGuard` / the page middleware** named by the spec. Both existing seams run *after* the platform's feature check, so a club administrator without CRM features (barrier 1) would get 403 / "Access denied" instead of the 404 / not-found page REQ-CR03 requires. The check is a pure function of the session's tenant and the environment, so it runs before the feature check without a DI container. Recorded in the spec changelog.
- **`feature_toggles.*` is denied too**: the upstream `feature_toggles` setup gives `admin` `feature_toggles.view` and `.manage`, which would hand every club administrator the per-tenant toggle overrides; the operator does not need them either.
- The deny list reads `VEREINO_OPERATOR_TENANT_ID` by name: `foundation` may not import `pilot_register`.

## Commands and results

(filled in below as the run proceeds)

## Open problems / next steps

(filled in at the end)
