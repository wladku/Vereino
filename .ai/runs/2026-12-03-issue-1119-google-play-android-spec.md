# Run: E40-S01 spec — Vereino on Google Play as a packaged Android app (#1119)

- **Goal and trigger:** cezar task `e17ce0c0` (workflow `vereino-issue`, the `cezar` label on #1119, 2026-12-03). Write, in one docs PR, the spec of epic E40 (#1118) from decision D-055 (open PR #1117). Nothing is built.
- **Skill route:** `om-auto-fix-issue` → feature route → `om-auto-write-spec` (`om-spec-writing --autonomous`), with the repo overrides; `spec-pr`.
- **Branch:** `docs/issue-1119-vereino-google-play-android`, base `main` at `dbba9446`.

## Steps

1. Duplicate guard: the runs API listed only this run for #1119. Claimed #1119: assignee, `in-progress`, and a `🤖` claim comment naming the run, worktree and branch.
2. Read #1119, epic #1118 and the D-055 record on PR #1117.
3. Delegated two read-only code-facts surveys to subagents: (a) hosts, sign-in, sessions, D-054, `/.well-known`, secrets and CI; (b) D-045 manifest and service worker, D-053 push (PR #1102), account and data deletion today, privacy notice, demo and staging data, ages, brief rows.
4. Checked Bubblewrap's licence and maintenance (`npm view @bubblewrap/cli`, GitHub API: Apache-2.0, v1.28.1 of 2026-12-01, active) and Google Play's account deletion and closed-test rules (web search: policy answers 13327111 and 14151465).
5. Wrote the spec `.ai/specs/2026-12-03-vereino-google-play-android-app.md` (4 phases, REQ-GP01…12, DD-GP01…12, TEST-GP01…11, GP-AC-01…13, Q-GP01…12) and its changelog file.
6. A fresh-context subagent reviewed the spec (om-spec-writing step 8) and reported 11 findings. The three critical ones were checked in the code and confirmed, and all 11 were applied:
   - `people.persons.close_account` refuses while a guardianship remains (409 `account_has_purpose`), so "Usuń konto" needs its own command `people.accounts.self_delete`; it reuses 422 `last_club_admin` and checks blockers before filing the erasure request;
   - `/start` is the platform's start page (`src/app/start/page.tsx`), so the finder lives at `/find-club`;
   - the TWA referrer reaches only the launch origin, so the finder passes a one-time `vereino_twa=1` to the club origin;
   - the `?remember=` redirect was dropped (an open-redirect risk): only the finder writes the last club and re-checks it;
   - clubs' own domains do not exist (`customer_accounts` is not enabled), so they were removed;
   - Q-GP04 now lists three system-scope callers exactly: the finder, asset links via `isKnownHost`, and `list-origins` (a new cross-tenant listing);
   - the publisher name comes from configuration, never from a committed file;
   - notifications of clubs newer than the release are Chrome's, not the app's;
   - a staging build flavour `org.vereino.app.staging` was added;
   - phase 2 no longer depends on D-053;
   - minors get no erasure tick, TEST-GP06 asserts the real behaviour, the platform measurement was dropped, `versionCode` became a dispatch input checked against `android/released-versions.json`, and the demo club moved to phase 4.
7. Ran the docs-relevant gate steps and `yarn guard` (below).

## Decisions and reasons

- **Store origin: O2** (keep per-club origins; the app starts at `app.vereino.org/find-club` and trusts the instance origin plus every live club origin at release time). This differs from the default #1119 named (one origin for all clubs, O1). O1 would supersede D-036 §3 and the many-clubs isolation, and rework D-054's switch. Marked ⚠ Q-GP01 for the owner.
- **Self-service "Usuń konto"** closes the login and keeps the club's records; an optional erasure request goes to the club. This is data deletion, which the issue excepts from auto-decide: ⚠ Q-GP03.
- **Bubblewrap** is a new tool, not pre-approved: ⚠ Q-GP02. It is pinned and run by `npx` in CI only, with no yarn dependency.
- **No new module and no migration** are planned; if implementation finds one is needed, it asks.
- **The spec stays `Draft`** and the PR opens as a draft (`om-auto-write-spec` high-stakes guard for the ⚠ items). The publisher account is not named.
- **The brief and backlog were not touched:** D55 lands with PR #1117, and E40 exists only on GitHub (as E35–E39 do).

## Files changed

- `.ai/specs/2026-12-03-vereino-google-play-android-app.md` (new)
- `.ai/specs/changelog/2026-12-03-vereino-google-play-android-app/2026-12-03-issue-1119-spec-created.md` (new)
- `.ai/runs/2026-12-03-issue-1119-google-play-android-spec.md` (this log)

## Commands and results

- `yarn spec-changelogs:check`, `yarn spec-questions:check`, `yarn lessons:check`: valid.
- `yarn secrets:check`: no secrets or real e-mail addresses found. `yarn format:check`: 0 unformatted. `yarn glossary:check`: 0 problems.
- `yarn guard`: no blocking findings.
- The full `yarn verify` was not run locally: the change is documentation only (no code, catalog or test). CI runs it on the PR.

## Open problems and next steps

- The owner answers Q-GP01…Q-GP05 on the PR or #1119. Q-GP11 and Q-GP12 go to the lawyer batch and block the store release only.
- When the spec PR merges, file one story per phase (E40-S02…S05) with `om-backlog` (SDLC labels plus `cezar`) and update the checklist of epic #1118.
