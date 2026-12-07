# Run: issue #1241 — security M-17, club origins out of the public repository

- **Goal and trigger:** Cezar run (`vereino-issue`, `om-auto-fix-issue`) for #1241: fix finding M-17 of the security report over the merges since 2026-11-29 (#1208, report PR #1226). Owner decision of 2026-12-06 on #1223: fix M-17, changing DD-GP02/DD-GP04.
- **Spec:** `.ai/specs/2026-12-03-vereino-google-play-android-app.md` (DD-GP02, DD-GP04). **Branch:** `fix/issue-1241-trusted-origins-not-public`.

## Steps

1. Duplicate guard: no earlier queued or running run for 1241 (a later one, `311073c4…`, exists and must stop as the duplicate). Claimed the issue (assignee, `in-progress`, `🤖` claim comment).
2. Read the finding (report branch `docs/issue-1208-security-report-merges`, section #1206): the runbook made the operator paste every live club into the committed `android/trusted-origins.json`, which is public and baked into the bundle. Fix options: (a) accept disclosure and list only published clubs, or (b) keep the list out of the public repository as a private release input and accept that it is still extractable from the bundle.
3. Chose (b): it is the "fix" the owner asked for (not an acceptance), and (a) would leave unpublished pilot clubs with the address bar, against DD-GP01 (O2: every live club).
4. `scripts/android-origins.mjs`: removed the committed origin files from the inputs; `check` now refuses any `android/trusted-origins*` file; `write` takes the club origins (one per line, the `club_core list-origins` output) with `--origins-file` and adds the instance origin first; new `check-origins` command lets the operator validate the list without printing it; `write` prints counts only (`trusted_origins`, `club_origins`).
5. Deleted `android/trusted-origins.json` and `android/trusted-origins.staging.json`; `.gitignore` excludes `android/trusted-origins*`.
6. `.github/workflows/android.yml`: the release job writes the environment secret `ANDROID_TRUSTED_ORIGINS` to a runner-private file (`umask 077`, `$RUNNER_TEMP`) in its own step and passes the path (`ANDROID_TRUSTED_ORIGINS_FILE`) to `scripts/android-build.sh`; the summary shows the club origin count and warns at 0. Pull-request builds trust only the instance origin.
7. `docs/ops/android-release.md`: new section on the private release input and the residual risk; one-time setup and release step 1 set the secret with `gh secret set … --env`, nothing committed; troubleshooting rows.
8. Spec: DD-GP04 rewritten, DD-GP02 rationale extended, risk row for the bundle, J-GP06, glossary, TEST-GP11, phase 3 deliverables and traceability; changelog file `2026-12-06-issue-1241-club-origins-private.md`.

## Decisions

- Option (b) of the report; the residual (the signed Play bundle reveals the live clubs of the release) is recorded as accepted by this design in the spec's risk table and flagged in the PR for the owner, who may still prefer listing only published clubs.
- The secret holds the `list-origins` output as it is (no JSON, no instance origin), so the operator never edits it by hand.
- No Ask First item: no migration, dependency, module or protected contract (`scripts/android-origins.mjs` is not a protected surface in `BACKWARD_COMPATIBILITY.md` and was never released).

## Files changed

`scripts/android-origins.mjs`, `packages/app/scripts/__tests__/android-origins.test.mjs`, `scripts/android-build.sh`, `.github/workflows/android.yml`, `android/trusted-origins.json` (deleted), `android/trusted-origins.staging.json` (deleted), `.gitignore`, `docs/ops/android-release.md`, `.ai/specs/2026-12-03-vereino-google-play-android-app.md`, `.ai/specs/changelog/2026-12-03-vereino-google-play-android-app/2026-12-06-issue-1241-club-origins-private.md`, this log.

## Commands and results

- `node --test --experimental-test-coverage … android-origins.test.mjs`: 23 tests pass, `android-origins.mjs` 100 % lines, branches, functions.
- `yarn verify`: first run failed at `format:check` (`packages/app/scripts/__tests__/android-origins.test.mjs is not formatted`); after `prettier --write` on the test and script, `yarn verify --from format:check` passed, and the final full `yarn verify` on the commit passed every step up to `android:check`, then failed once at `test` (jest, 9 s; the log was deleted before it was read, so the failing test is unknown, a transient failure). `yarn verify --from test` then passed twice (`test`, `test:scripts`, `build`), so all 20 steps passed on the committed tree.
- `yarn guard`: no blocking findings (one warning: `.github/workflows/android.yml` changed, review it).

## Open problems and next steps

- The owner sets `ANDROID_TRUSTED_ORIGINS` in `google-play` and `google-play-staging` before the first release (runbook step 1).
- No integration test: the change touches no route, command, page or `.ai/qa` test.
