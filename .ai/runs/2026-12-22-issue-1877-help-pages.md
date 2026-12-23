# Run: help pages for administrators, coaches and guardians (#1877)

- **Goal and trigger:** cezar run `a04386d2` (workflow `vereino-issue`), started by the `cezar` label on issue #1877
  (gap analysis round 2, P17). Owner decision on #1859: Markdown in `docs/` first, linked from the E54 "Start of the
  club" checklist, no new route.
- **Spec / issue / branch:** issue #1877; spec `.ai/specs/implemented/2026-12-19-vereino-club-start-checklist.md` (E54, the widget
  that links the pages); branch `docs/issue-1877-help-pages-markdown`.

## Steps

1. Duplicate guard: no other run for #1877. Claimed the issue (assignee, `in-progress`, `🤖` claim comment naming the
   worktree, branch and start time).
2. Read the facts from the code on `main`, not from specs: the step catalogue (`packages/core/src/club-start-steps.ts`),
   the operator runbook (`docs/ops/clubs.md` §5), and every button and menu label from the modules' `i18n/en.json` and
   `i18n/pl.json` (people, activities, groups, club_core, foundation, communication, platform `auth`).
3. Wrote `docs/help/` (index with the rules for these pages) and three task guides in `en/` and `pl/`:
   administrator's first evening, coach at training, guardian's first sign-in. Examples use only KS Victoria.
4. Linked them from the widget: `clubHelpHref(locale)` in `club_core/lib/start-checklist.ts` (Polish locale → `pl`,
   everything else → `en`, always the language index so guides can be renamed), one external link below the lines,
   folded or not, `target="_blank"` with a screen-reader "(opens in a new tab)"; i18n keys
   `club_core.startChecklist.help`/`helpNewTab` (en/pl).
5. Tests: unit test for `clubHelpHref`; TEST-CS05 (`ISSUE-1843-start-checklist-widget.spec.ts`) asserts the link text,
   `href` and `target` in both locales and in the folded state.
6. Docs bookkeeping: `docs/ops/clubs.md` §4 hand-over names the guides; the spec's UI section notes the link; changelog
   file `2026-12-22-issue-1877-help-link.md`.

## Decisions

- **Link target is GitHub (`blob/main/docs/help/<lang>/README.md`).** The repository is public and the owner chose
  Markdown in `docs/` with no route; GitHub renders Markdown and keeps relative links working. When a help route
  exists later, only `CLUB_HELP_BASE` changes.
- **Index, not each guide.** The widget is about the administrator, but the index serves all three roles and keeps the
  code independent of guide file names.
- **No screenshots.** Optional in the issue; text guides stay correct longer and need no image upkeep. A follow-up can
  add screenshots of KS Victoria.
- **No upstream report, no lesson:** nothing platform-specific came up.

## Files changed

- `docs/help/README.md`, `docs/help/{en,pl}/{README,administrator-first-evening,coach-at-training,guardian-first-sign-in}.md`
- `docs/ops/clubs.md`
- `packages/app/src/modules/club_core/lib/start-checklist.ts`, `lib/__tests__/start-checklist.test.ts`
- `packages/app/src/modules/club_core/widgets/dashboard/start-checklist/widget.client.tsx`
- `packages/app/src/modules/club_core/i18n/{en,pl}.json`
- `packages/app/.ai/qa/tests/club_core/ISSUE-1843-start-checklist-widget.spec.ts`
- `.ai/specs/implemented/2026-12-19-vereino-club-start-checklist.md`,
  `.ai/specs/changelog/2026-12-19-vereino-club-start-checklist/2026-12-22-issue-1877-help-link.md`

## Commands and results

- `npx jest src/modules/club_core/lib/__tests__/start-checklist.test.ts` — 11 passed.
- `yarn spec-changelogs:check` — valid.
- `yarn test:integration:vereino --filter TEST-CS05` first matched `activities/TEST-CS05-closed-by-…` (1 passed, wrong test); rerun with `--filter ISSUE-1843-start-checklist-widget`: TEST-CS05 1 passed (2.4m).
- `yarn verify` — failed at `glossary:check` (`club_core.startChecklist.help` names coaches and lacked the `__instruction`/`__classes` variants); added them; `yarn verify --from glossary:check` all pass; `format:check` rerun clean. `yarn guard` — no blocking findings.

## Open problems / next steps

- Screenshots of KS Victoria could be added to the guides later (optional in #1877).

## Second merge of `main` (cezar run `1d722c3b`, 2026-12-23)

- PR #1890 had `merge-train-conflict` after #1898 (payments steps, phase 3 of the start checklist) moved the spec to
  `implemented/`. Merged `origin/main` on a detached HEAD at the PR head, no history rewrite.
- Conflicts: `docs/ops/clubs.md` §4 (kept main's "Start of the club" widget bullet and the guides bullet after it) and
  `ISSUE-1843-start-checklist-widget.spec.ts` (kept main's ten-step list with optional payment lines and the help-link
  assertions; header comment names both). Spec path references in this log now point to `implemented/`.
- Checks after the merge: `yarn verify` — all 28 steps passed; `npx jest .../start-checklist.test.ts` — 11 passed;
  `yarn test:integration:vereino --filter ISSUE-1843-start-checklist-widget` — TEST-CS05 1 passed (2.0m).
