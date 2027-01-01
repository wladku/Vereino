# Run: new app style phase 4 — administrator screens (#2165)

- **Trigger:** cezar run `0a064171-b3d2-4580-bb72-b112d8fab1fe` (workflow vereino-issue, `/om-auto-fix-issue 2165`), issue #2165 (E61-S04, label `cezar`), epic #2161.
- **Spec:** `.ai/specs/2026-12-30-vereino-new-app-style.md`, phase 4 (approved by the owner on #2147; D-074). Phase 3 (#2164) merged as #2185.
- **Branch:** `feat/issue-2165-administrator-screens-new-style`.
- **Duplicate guard:** no other queued or running run for #2165 when the run started.

## Steps

1. Claimed the issue (assignee, `in-progress`, `🤖` claim comment naming this run).
2. Read the phase 4 table. The panel shell row was already covered by phase 1. Its scoped rules start with `html.vr` without a surface, so `/backend/**` already takes the scoped tokens, Roboto and the Manrope headings under `all`. Phase 4 therefore left them unchanged.
3. Dashboard greeting (`BackendGreeting`): under `html.vr` it is a strip in the club colour with `--club-accent-foreground`. The greeting is a small line, and the date line is the title in the display face. The dashboard page reads the club colour through the optional `clubCoreSettings` service, in the session's own scope, the same way the layout reads the logo. A failed read falls back to the primary pair. The colour reaches the strip through `ClubAccentRoot`.
4. Widget cards (`globals.css`): under `html.vr`, the platform card (`.vereino-dashboard .grid > .group`) is `--card` with the 14 px card radius. Its title uses the display face and wraps instead of overlapping (`leading-none`). This is tokens and CSS only; the platform markup is unchanged.
5. `DataTable` and `CrudForm` needed no change. TEST-VS07 confirms that they read the scoped tokens (field radius 10 px, Manrope headings).
6. TEST-VS07 (`club_core/TEST-VS07-panel-dashboard.spec.ts`) covers two club colours (#0b2a5b and #ffd400), `pl`/`en`, 1440 and 768 px, light and dark, and axe above the platform baseline on the dashboard, the list and the form.
7. `docs/ops/deploy.md` now says the switch is temporary and that phase 5 removes it. The PR description carries the release note for administrators in Polish and English.

## Decisions

- **The level-1 heading stays the greeting.** TEST-N04 asserts that the greeting is the only h1 and checks both texts. "The date as title" is therefore visual: the subtitle line, which already holds the date, is set large in Manrope under the new look. The DOM order, texts and testids are unchanged (REQ-VS08).
- **The club colour is read on the page, not the layout.** The layout cannot pass props to the page. A layout-level wrapper element would have changed the DOM of every panel page. Only the dashboard needs the colour, so only the dashboard reads it.
- **No widget changes.** No dashboard widget uses `truncate`, `nowrap` or `line-clamp`, and their row links are block links that wrap. The only clipping risk was the platform card title (`leading-none`), which is fixed in CSS.

## Results

- `yarn typecheck`, `yarn typecheck:qa`, `yarn ds:check`, `yarn qa-texts:check`, `yarn spec-changelogs:check`, `yarn format`: green. On the first try `ds:check` flagged one arbitrary Tailwind value (`refresh:tracking-[-0.5px]`), which is now `refresh:tracking-tight`.
- `yarn test:integration:vereino --filter TEST-VS07`:
  - run 1 failed with `Expected: 200 Received: 401`, because the settings write used the admin token that `signInBrowser` had ended (lesson `sign-in-browser-ends-the-api-token`). The test now takes a fresh token.
  - run 2 failed because the card locator `filter({ has })` was rooted at the dashboard, so it matched nothing.
  - run 3: 1 passed.
- `yarn verify`, first run: failed at `lint` with 6 errors in TEST-VS07. The axe "ready" callbacks used `void (await …)`, which `no-meaningless-void-operator` and `no-confusing-void-expression` reject. They are now block functions. `yarn verify --from lint`: all 23 remaining steps passed. `generate`, `typecheck`, `entity-tables:check`, `typecheck:packages` and `typecheck:qa` had passed in the first run.
- TEST-VS07 after the lint fix: 1 passed.
- Existing specs with the switch at `all`, one id per run: `TEST-N04` 2 passed, `ISSUE-1375` 1 passed, `ISSUE-481` (visible focus, including panel pages) 1 passed. No existing assertion changed.

## Open problems / next steps

- Exit gate (owner): sign off on staging, then decide when to set `VEREINO_STYLE_REFRESH=all` in production (Q-VS04).
- Phase 5 (retire the old look) follows four weeks at `all` without a rollback (Q-VS05).
