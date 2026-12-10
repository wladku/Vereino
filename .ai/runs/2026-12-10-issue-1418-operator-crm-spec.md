# Run: E46-S01 — operator CRM spec, D-062 and brief update (#1418)

- **Trigger**: cezar run `6daa8df6` (`vereino-issue`), issue #1418 labelled `cezar` by the owner; epic #1417.
- **Branch**: `docs/issue-1418-operator-crm-decision-record`
- **Skill**: `om-auto-fix-issue` (feature route, design only) with the repo-local override.

## Goal

One docs-only PR with three files: the decision record D-062, the product brief update (row D62, the operator's needs) and the Draft spec `.ai/specs/2026-12-10-vereino-operator-crm.md` with Open Questions and recommended defaults; Ask First items marked for the owner.

## Steps

1. Duplicate guard: no other queued or running run of #1418. Claimed the issue (assignee, `in-progress`, `🤖` claim comment naming this run and worktree).
2. Numbering: D-059 (#1373) and D-061 (#1363) are on open PRs; D-062 is free on `main` and on every open PR.
3. Read #1417 (owner decisions), D-060 and its spec (format and the operator pattern), the pilot register spec (DD-PR01, DD-PR10, DD-PR11), the brief's Decisions, Scope and stakeholders, and the code named in the spec's Related line.
4. A read-only subagent inventoried the installed `customers` module (`@open-mercato/core` 0.10.1): entities and encrypted columns, 23 ACL features, `setup.ts` defaults and seeds, pages, routes, events, search, widgets, AI tools, `requires`, CLI. Spot names and event ids the spec relies on were rechecked by hand.
5. Wrote D-062, the brief rows (source list, an operator bullet on the CRM need, a Scope line "Added 2026-12-10 (D62)", decision row D62), the spec (Draft) and its changelog file.

## Decisions

- **Two barriers for "operator only".** The upstream `setup.ts` gives the platform `admin` role `customers.*`, and every club administrator holds `admin` (`CLUB_ADMIN_PLATFORM_ROLE`). The installed file cannot be edited, so the spec proposes a deny list applied after every role-ACL sync and club creation (hides menus, widgets, search) plus a request guard by tenant on the CRM path prefixes (the hard boundary, independent of role rows).
- `customers` declares `requires: ['progress', 'dictionaries', 'feature_toggles']`; `feature_toggles` is not enabled, so it joins the Ask First item. The module's code also imports `currencies`, `workflows`, `staff`, `sales` and the AI assistant package; phase 1 starts with a spike and comes back for a yes on any further module.
- Every new platform table with `tenant_id` must join `PLATFORM_CLUB_TABLES`, or `export-club` / `delete-club` refuse (`uncoveredTables`).
- The link is one column on the register row (`crm_company_id`), not a link table or a custom field.
- The module sends no reminder (overdue is a UI label only), so the overdue e-mail is a daily job of the operator organization, like the D-060 weekly summary.
- Import default is CSV through the in-house parser of `people/lib/import-csv.ts` (moved to `@vereino/core`); Markdown with front matter would need a YAML parser (a new dependency).
- Erasure is an operator act with a dry run (DD-PR11's rule); the daily job lists contacts due for erasure.

## Files changed

- `.ai/specs/research/decisions/D-062-operator-crm.md` (new)
- `.ai/specs/product-brief.md`
- `.ai/specs/2026-12-10-vereino-operator-crm.md` (new)
- `.ai/specs/changelog/2026-12-10-vereino-operator-crm/2026-12-10-initial-draft.md` (new)
- `.ai/runs/2026-12-10-issue-1418-operator-crm-spec.md` (this log)

## Commands and results

- `yarn spec-questions:check`: first run failed — `Q-CR12: Blocking? must be no, phase N or phases N, M` (the note was in the Blocking cell); moved the note to the resolution cell; passes.
- `yarn spec-changelogs:check`, `glossary:check`, `format:check`, `secrets:check`: pass.
- `yarn guard`: no blocking findings.
- `yarn verify`: all 27 steps passed (exit 0).

## Open problems and next steps

- The owner answers Q-CR01…Q-CR16 on the PR (or the default pass applies them); Q-CR03, Q-CR14 and Q-CR15 need an explicit yes; Q-CR12 joins the lawyer list.
- The brief rows D59 and D61 of the open PRs #1373 and #1363 will conflict textually near D60/D62; whichever merges later keeps all rows in order.
- After the spec is Ready: file the build stories E46-S02…S04 (phases 1–3). The club panel's usage part waits for the E45 usage routes (PR #1399).
