# Run: compact Polish review sheet for the owner (#603, AC-N11)

- **Goal and trigger:** cezar quick-task run (`21687a73`) on the owner decision of 2026-12-05 on #603: the owner, a native Polish reader, reviews the Polish wording himself; a run prepares a docs PR with a short review sheet (per module: navigation, page titles, tabs and statuses, each with key and English source, readable on a phone). The owner answers per section on the PR; a follow-up applies the changes and ticks AC-N11.
- **Issue / branch:** #603, `docs/issue-603-pl-review-sheet` (from `origin/main` `f79b18dc`).

## Steps

1. Duplicate guard: no other queued or running run for #603.
2. Read the issue, the owner decision and the earlier sheets (`.ai/qa/polish-review-2026-11.md`, #693; addendum #878) and the spec's *Glossary (D-031 §2)* rules 1–5.
3. Read where the navigation comes from: admin sidebar = `page.meta.ts` (`pageGroupKey`, `pageTitleKey`, `pageOrder`, `navHidden`, last breadcrumb `labelKey` as the page heading); member bar and More = `packages/ui/src/member/member-nav.ts` (`MEMBER_SHELL_LABEL_KEYS`, `MEMBER_MORE_DESTINATIONS` order, labels copied under 11 module prefixes); public club page bar = `*.public.nav.*` under 5 prefixes.
4. Generated the sheet with a throw-away Node script outside the repository (in `$TMPDIR`, deleted at the end): every module of `packages/app/vereino-modules.json` with UI strings; per module Menu, Page titles, Tabs (`tab`/`tabs` segment or `…Tab`), Statuses (leaf directly under `status`/`state`, short labels only; the public status pages are left out). Rows with the same Polish and English text inside a module are merged; the shell labels are listed once with their prefixes (all copies hold the same text today, checked by the script).
5. Wrote `docs/i18n/pl-review-2026-12.md`: header (how to answer per section, glossary rules 1–5, "worth a look" list, scope, size table) and 18 sections, 458 rows, row ids `<section>.<row>`.

## Decisions

- Buttons, field labels, messages and e-mails are left out (the owner decision names navigation, titles, tabs and statuses); the earlier full sheet still lists buttons. This keeps the sheet at 458 rows instead of 737+54.
- Modules ordered as the admin sidebar groups them (`groupOrder` in `src/modules.ts`), then member-only modules; the two shared bars first, as a member meets them on every page.
- "Worth a look" lists four questions found while building (rule 3: `club_core.externalPlace.title`; rule 4: `people.dataExport.title`, enrolment and open_events using "zgłoszenie"; "Pilot" vs "Pilotaż"). They are questions for the owner, not changes.
- No catalog, spec or changelog change: AC-N11 is ticked by the follow-up that applies the review.
- The generator is not committed (a committed tooling script needs 100 % unit coverage; the sheet is a one-off snapshot keyed by catalog keys).

## Files changed

- `docs/i18n/pl-review-2026-12.md` (new)
- `.ai/runs/2026-12-05-issue-603-pl-review-sheet.md` (this log)

## Commands and results

- `yarn verify`: all 25 steps passed (exit 0).
- `yarn guard`: no blocking findings.

## Open problems / next steps

- The owner answers per section on the PR (`N: OK` or `N: changes`).
- Follow-up: apply the changes to every key of a changed row (both shell copies), run `yarn verify` (`glossary:check`, `qa-texts:check`) and the integration tests that assert the changed texts, then tick AC-N11 with the PR link.
