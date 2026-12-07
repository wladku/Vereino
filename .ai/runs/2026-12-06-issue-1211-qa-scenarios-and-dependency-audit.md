# Manual QA scenarios since 2 December and a dependency advisory audit (#1211)

- **Date:** 2026-12-06
- **Agent / tool:** Claude Code (Opus 5.5), Cezar run, `om-auto-fix-issue` → `om-auto-qa-scenarios` + a dependency advisory audit
- **Trigger:** the `cezar` label on issue #1211 (opened by the owner)
- **Spec / issue / branch:** issue [#1211](https://github.com/wladku/Vereino/issues/1211); branch `docs/issue-1211-qa-scenarios-and-dependency-audit`
- **Status:** completed

## Goal

1. Run `om-auto-qa-scenarios` for the PRs merged since 2026-12-02: P0/P1/P2 routes in Polish for the owner and the
   two coach testers on staging with fictional data, phone routes first; ship as a docs PR.
2. Audit the lockfile for dependency advisories and file one deduplicated issue per vulnerable package, skipping the
   ones already tracked (#1044, Renovate PR #1207); plain patch upgrades get `cezar`, a new or major dependency stays
   Ask First.

## Steps

1. Duplicate guard: no other queued or running run for #1211. Claimed #1211 (assignee, `in-progress`, `🤖` claim
   comment naming this run, worktree and branch).
2. **Audit.** `yarn npm audit --all --recursive --json` plus the open Dependabot alerts
   (`gh api repos/wladku/Vereino/dependabot/alerts?state=open`). Compared every GHSA id with the dismissed alerts and
   the earlier triage (#1040–#1044, run logs of #1041, #1042, #1043, #1062).
   - New and untracked: `websocket-driver` 0.8.1 (alerts #121, #125, #126; in-range patch to 0.8.3) → **#1214**
     with `cezar`; `tar` 7.5.24 (alerts #119, #120, #127; fixed only in tar 8, the #1041 case) → **#1215**, owner
     decision; `glob` (alert #124, GHSA-c6wh-w8c3-cv3g; fixed only in 14.0.6, the #1043 case) → **#1216**, owner
     decision.
   - Skipped as tracked: `cross-spawn` (alert #123, Renovate PR #1207), `uuid` (#1044), the earlier `glob`,
     `minimatch` and `tar` advisories (dismissed on #1041, #1042, #1043).
   - Not filed: `yarn npm audit` deprecation notices (`@react-email/*`, `@oslojs/*`, `@opentelemetry/sdk-trace-*`,
     `eslint` 9.39.5, `arctic`, `node-domexception`, `node-abort-controller`, `whatwg-encoding`,
     `@simplewebauthn/types`, `@smithy/core` 3.36.0). They are not security advisories and almost all come through
     platform packages; `@smithy/core` 3.36.0 (deprecated for a custom-logger redaction bug, AWS SDK) is worth a
     look in the next lockfile maintenance.
3. **Window.** Merged PRs in three date chunks (2–3, 4–5, 6 December): 53 + 40 + 13 = 106, every chunk under the
   250 limit, all into `main`. Excluded #1047 (the previous report). 14 PRs merged on 2 December were already in
   `qa-scenarios-2026-12-02`; three of them (#1025, #1026, #1029) were "not yet merged" cards there and get short
   post-merge cards here. 91 PRs are new.
4. Seven read-only research subagents (Sonnet) with disjoint PR sets and one shared brief (card JSON schema, Polish
   prose, labels from `pl.json`, fictional pilot data from `docs/ops/pilot-club.example.json`, phone first): duties;
   web push, Google Play web-app requirements and the member header/theme; one guardian account across clubs; open
   events; sign-in, invitations and the pilot lapse rule; Stripe keys, the Polish wording review and SZSP; ops, CI
   and dependencies. Each wrote a fragment outside the repository.
5. Checked every quoted „label” of the fragments against all Polish catalogs (Vereino modules and the installed
   platform). Misses left are old names quoted on purpose next to the new ones (#1196), interpolated templates and
   fictional data names. Fixed three wrong quotes: „Wpisowe zapisano jako opłacone.”, „Zaloguj przez Google”, and an
   invented account state „Zaproszony” (now described in words).
6. Built the markdown and HTML from the same data with a throw-away generator outside the repository: cards sorted by
   priority, then device (phone, desktop, shell), numbered S01–S51.

## Decisions

- **Language.** The issue asks for routes in Polish for the owner and the two coach testers, so the report prose is
  Polish this time (the earlier reports were English with Polish labels). This run log, the PR and the issues stay
  English per `AGENTS.md`. If the owner prefers English prose, regenerating from the same fragments is a translation
  pass only.
- Scenario headings group by priority and device ("P0 — Telefon", "P0 — Komputer", …) instead of by area, so a coach
  tester reads the phone cards of each priority first; each card names its area.
- `websocket-driver` gets `cezar` because 0.8.3 is inside the declared range (`>=0.5.1`) with the same dependencies:
  a lockfile-only patch. `tar` and `glob` need a major or a `resolutions` override, which is Ask First, and the
  owner's dismissals on #1041 and #1043 named specific alerts only, so both new issues ask for the owner's yes.

## Files changed

- `.ai/qa/scenarios/qa-scenarios-2026-12-06.md`
- `.ai/qa/scenarios/qa-scenarios-2026-12-06.html`
- `.ai/runs/2026-12-06-issue-1211-qa-scenarios-and-dependency-audit.md`

## Commands and results

- `yarn npm audit --all --recursive --json` → exit 1 (findings), 65 entries: advisories for `cross-spawn`, `glob`,
  `minimatch`, `tar`, `uuid`, `websocket-driver`, the rest deprecations.
- Dependabot open alerts: #119, #120, #127 (`tar`), #121, #125, #126 (`websocket-driver`), #123 (`cross-spawn`),
  #124 (`glob`).
- `gh issue create` → #1214, #1215, #1216.
- Generator → 51 cards (16 P0, 25 P1, 10 P2; 31 on a phone) covering 48 of the 91 new PRs plus #1025, #1026, #1029;
  43 PRs in "no manual check"; every new PR in exactly one of the two; 29 unresolved items; appendix 106 entries,
  each once; no generator problems.
- Self-check: every link is `https://github.com/wladku/Vereino/(pull|issues)/<n>` from the tracker; no script,
  handler, `@import` or `src=` in the HTML; no diff hunks or credential-shaped strings; no trailing whitespace.
- `yarn verify` → see the PR body.

## Open problems / next steps

- 29 unresolved items in the report, mostly what staging has switched on (web push and VAPID keys,
  `VEREINO_ACCOUNT_LINKS`, a second club, Google sign-in, outgoing mail for `.example` addresses).
- #1215 and #1216 wait for the owner; #1214 is queued for Cezar.
- No integration tests were run: the change is documentation only.
