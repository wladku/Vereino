# Run: security M-14 — asset links trust only the Play signing certificate (#1239)

- **Trigger:** Cezar `vereino-issue` run `bee05701-9b3d-48f6-a7f2-1d6baec8d9f3`, skill `om-auto-fix-issue`.
- **Issue:** #1239 (refs #1223 owner decision of 2026-12-06, #1208 security report, finding M-14).
- **Spec:** `.ai/specs/2026-12-03-vereino-google-play-android-app.md` (DD-GP03).
- **Branch:** `fix/issue-1239-asset-links-play-cert-only`.

## Goal

Finding M-14: the production env example, `packages/app/.env.example`, the Android release runbook and DD-GP03 told
the operator to list the upload certificate next to the Play app signing certificate in
`VEREINO_ANDROID_CERT_SHA256`. An APK signed with a leaked upload key would then be a verified handler of every club
origin. Fix direction (owner, #1223): production lists the Play app signing fingerprint only.

## Steps

1. Duplicate guard: the other queued run for 1239 (`ca857d95…`) was created after this one; this run proceeds.
2. Claimed #1239 (assignee, `in-progress`, `🤖` comment); renamed the branch.
3. Read the finding in `docs/compliance/sec-report-since-2026-11-29.md` (branch `docs/issue-1208-security-report-merges`).
4. Edited the env examples, runbook step 4, the key inventory row (leak impact and reset path), DD-GP03 and the
   market-reference line of the spec (with a changelog file), the doc comment of `assetLinksStatement`, TEST-GP01
   (configures the production value: one fingerprint, asserts exactly `[PLAY]`) and a unit case for the production
   configuration.

## Decisions

- **No code or config-format change.** `assetLinksStatement` still accepts a comma-separated list: the parser cannot
  tell which certificate a fingerprint belongs to, and a list stays valid for staging or a local build. Refusing a
  second fingerprint would change the env contract (Ask First) and is not what the owner asked for.
- **Spec wording changed in place** (DD-GP03 is the design decision the issue cites; it previously said both
  certificates), recorded in a changelog file per AGENTS.md.

## Files changed

- `deploy/vps/env/app.env.example`, `packages/app/.env.example`
- `docs/ops/android-release.md`, `docs/compliance/key-inventory.md`
- `.ai/specs/2026-12-03-vereino-google-play-android-app.md`, `.ai/specs/changelog/2026-12-03-vereino-google-play-android-app/2026-12-06-issue-1239-asset-links-play-cert-only.md`
- `packages/app/src/modules/club_core/lib/store-app.ts` (comment only), `packages/app/src/modules/club_core/lib/__tests__/store-app.test.ts`
- `packages/app/.ai/qa/tests/club_core/TEST-GP01-asset-links.spec.ts`

## Commands and results

- `npx jest src/modules/club_core/lib/__tests__/store-app.test.ts` — 18 passed.
- `yarn test:integration:vereino --filter TEST-GP01` — 1 passed (2.0m).
- `yarn verify` — first run failed at `format:check` (`store-app.test.ts is not formatted`); after `yarn format`,
  `yarn verify --from format:check` passed; the steps before it (generate, typecheck ×3, lint, secrets:check) had
  passed in the first run.
- `yarn guard` — no blocking findings.

## Open problems / next steps

- The operator must check the live production host value of `VEREINO_ANDROID_CERT_SHA256` (outside the repository)
  and drop an upload fingerprint if one was already set.
