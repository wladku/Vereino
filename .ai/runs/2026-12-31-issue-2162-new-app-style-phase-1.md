# Run: new app style phase 1, first PR — switch, tokens, fonts, shared components (#2162)

- **Trigger:** cezar run `2ac1afb3-106a-47b6-a6a1-a888be04f4a7` (workflow vereino-issue, `/om-auto-fix-issue 2162`), issue #2162 (E61-S01, label `cezar`), epic #2161.
- **Spec:** `.ai/specs/2026-12-30-vereino-new-app-style.md`, phase 1 (approved by the owner on #2147; D-074).
- **Branch:** `feat/issue-2162-colours-type-shared-components`.
- **Duplicate guard:** no other queued or running run for #2162 when the run started.

## Scope split

The issue allows phase 1 in one or two PRs, with the warning-use inventory as its own PR. This PR is the first one and says "Part of #2162":

- in it: the switch, the surface header, the scoped tokens and new tokens, the `refresh:` variant, the fonts, the shared components, `ds:check` over `packages/ui/src` with the rule `awaiting-token-outside-decision`, `all` in the integration environment, docs, TEST-VS01…TEST-VS04;
- in the second PR: the inventory of the 35 existing direct warning-token uses, their moves to neutral or info, late → neutral + `Timer` at the call sites, and the inventory allow-list part of the ds rule. Until then those 35 uses are listed in `packages/app/.ds-check-ignore`.

## Steps

1. `@vereino/core`: `style-refresh.ts` (parser, surface mapping, html attributes), `person-marker.ts` (`personMarkerIndex`, `personInitial`), `style-refresh-tokens.ts` (token values, contrast pairs, hue range, `accentIndicatorColors`), with unit tests (TEST-VS01).
2. App: boot-env warning for an unknown value (names the variable, never its value), start-up log line, `x-vereino-surface` in `proxy.ts`, `vr` + `data-surface` on `<html>` in `layout.tsx`, `style-fonts.ts` (four `next/font/local` calls, latin preloaded), the font files with their licences, `NOTICE`, scoped and new tokens in `vereino-tokens.css`.
3. `@vereino/ui`: `ClubHeader` (line drawing, shield, hero slot), `DecisionCard`, `PersonMarker`, `FilterChip`, `OptionCard`, `MemberShell` bottom bar restyle with the club-colour indicator, `StatusTag` shape and `late` kind; unit tests at 100 %.
4. `ds:check`: scans `packages/ui/src` as well; rule `awaiting-token-outside-decision` (TEST-VS02).
5. `vereino-ephemeral.mjs`: `VEREINO_STYLE_REFRESH=all`; docs (`deploy.md`, `go-live.md`, env examples, `BACKWARD_COMPATIBILITY.md`, `docs/ux-concept/tokens.md`).
6. Integration tests TEST-VS03 (member pages, two club colours, both locales, both themes, 375 and 320 px, axe, a portalled dialog) and TEST-VS04 (switch off, second app process), then the existing specs the spec names.

## Decisions

- The scoped `--status-warning-border` is the yellow fill, not a darker border: the platform `Alert` light style paints that token as its background.
- Only the latin files are preloaded (≈ 98 KB). The spec estimated 60 KB for two files; `next/font/local` preloads every weight of a preloaded family.
- The scoped `--status-success-icon` is green-700 #15803d: TEST-R12 failed with the facilities legend's "Club training" and "sessions" swatches at 2.92:1 (green-600 on #f2f4f7). Green-700 gives 4.55 on the page, 5.02 on a card. The other status icons stay at 3:1 or above on the new page.
- The `DecisionCard` error text keeps the card's text colour with a destructive icon: `text-destructive` on the yellow fill is 3.97:1.
- The shield's testid is `club-shield`, outside `club-name`, so older `club-name` text assertions and `/club-logo/` matches are unaffected.
- TEST-VS03's focus check reaches the element by the keyboard (Shift+Tab, Tab) and polls the box shadow: the platform segmented control animates its ring (`transition`), so a read right after focusing sees the transparent start value.
- TEST-VS03's dialog uses a one-off training led by the coach (`createActivity` with `coachPersonId`); a series created by the coordinator has no lead, so "Report absence" is not offered.

## Validation

- `yarn workspace @vereino/core test`, `yarn workspace @vereino/ui test` (389 pass): 100 % lines, branches, functions.
- `yarn test:scripts`: 1178 pass, 100 %.
- `yarn ds:check`: 3479 files passed. `yarn lessons:check`: valid. `yarn format`: 0 reformatted.
- Integration, local, `--no-build` on a build of this branch, one id per run: TEST-VS03, TEST-VS04, E20-S07, ISSUE-481, E20-S12, E06-S19, E20-S03 passed; also E20-S13, ISSUE-1450, ISSUE-1270, TEST-R12 (specs that read computed colours) — results below.

## Problems met

- `next build` failed with `missing field 'value' … declarations[0]`: `next/font` options must be literals (lesson `next-font-options-must-be-literals`).
- Lint `no-misused-spread` in `personInitial`: rewritten with `codePointAt`.
- Coverage holes in `.tsx` files that begin with a type-only import (known, lesson `typescript-eslint-bump-tightens-react-and-zod-rules`): a value import first.
- `vereino-ephemeral.test.mjs` "startDatabase loads the testcontainers package by default" failed once locally, also with this work set aside; the later full `yarn test:scripts` run passed it (transient).
- `yarn verify` failed once at `test`: the app's jest `src/__tests__/ui/member-shell.test.tsx` matched the old tab and logo classes; updated.
- ISSUE-1450 failed once with `ChunkLoadError`: the `yarn verify` build rewrote `.mercato/next` under the running `--no-build` server. Never run `yarn verify` while a `--no-build` integration run is in progress; rerun on the finished build.
- `yarn format` sorts the unknown `refresh:` variant to the front of a class list (Tailwind class sorting); the ui unit tests that match class strings were updated to the formatted order.

## Open problems / next steps

- Second phase 1 PR: the warning-use inventory and its moves, then #2162 closes.
- Staging: the owner sets `VEREINO_STYLE_REFRESH=all` in the staging env (`docs/ops/go-live.md` row Q-VS04); production stays off.
