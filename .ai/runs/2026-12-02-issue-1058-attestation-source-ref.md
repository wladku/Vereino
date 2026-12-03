# Run: issue #1058 — vereino-deploy pins the attestation's source ref

- **Trigger:** cezar run `08636f63-5745-4a14-983f-682bf6b8b9a3` (`om-auto-fix-issue`, label `cezar` on #1058, filed by the owner from the security report of #1032).
- **Issue:** #1058 (A08, minor). **Spec:** `.ai/specs/2026-11-29-vereino-own-vps.md` (DD-H12). **Branch:** `fix/issue-1058-verify-attestation-source-ref`.

## Goal

`gh attestation verify` in `deploy/vps/bin/vereino-deploy` checked only `--owner` and `--signer-workflow`, so an image that `deploy.yml` signed on any branch or tag would deploy. Pin the source ref and refuse self-hosted-runner builds; show that a non-main image is refused.

## Steps

1. Duplicate guard: no other queued or running run for #1058. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Checked where images come from: only the `image` job of `deploy.yml`, on `workflow_run` of CI for a push to `main` (its `github.ref` is the default branch, `refs/heads/main`). Production deploys the digest built on `main` (the tag only selects it), so the pin is `refs/heads/main`, not a tag pattern.
3. `vereino-deploy`: new `ATTESTATION_SOURCE_REF=refs/heads/main`; `attested()` adds `--source-ref "$ATTESTATION_SOURCE_REF" --deny-self-hosted-runners` (both flags exist in gh 2.105, the host installs gh from cli.github.com). The app refusal reason names the ref.
4. `scripts/vps-smoke.sh` step 2: a stub `gh` on PATH holds one attestation (signed by `deploy.yml` of `wladku/Vereino`, ref and runner kind from env) and applies gh's matching to the flags it receives. `deploy a` on `environment=staging` must be refused at `verify`, before any pull, for an attestation of `refs/heads/feature`, of `refs/tags/v9.9.9`, and of `main` from a self-hosted runner; a control checks that the stub accepts the same request for `main` from a GitHub-hosted runner.
5. Docs: `docs/ops/vps.md` (release flow note, host-side check under *Checks*), spec DD-H12 and the `vps-smoke` row, changelog file `2026-12-02-issue-1058-attestation-source-ref.md`.

## Decisions

- Stub `gh` instead of a real non-main attestation: images are built only on `main`, so no real non-main attestation exists to test against, and CI has no GHCR token on the smoke runner. The stub models gh's checks; the runbook shows the real check on a host.
- Contract: the `failed` JSON keeps its shape and step (`verify`); only the free-text `reason` gains the ref.

## Commands and results

- Offline run of the deploy script's verify step with the stub (no Docker): feature branch → `{"status":"failed","step":"verify",…}`, main self-hosted → same, main GitHub-hosted → passes the attestation and stops at the registry lookup. The same stub against the old script (`git show HEAD:…`) passes the attestation of `refs/heads/feature` — the check catches the regression.
- `yarn verify`: `[verify] all 25 step(s) passed`.
- `scripts/vps-smoke.sh` (local, Docker): exit 0, `PASS: the VPS stack and vereino-deploy work end to end`; the new runs `other-branch`, `other-tag` and `self-hosted` each answered `{"status":"failed","step":"verify","reason":"no valid build attestation of wladku/Vereino/.github/workflows/deploy.yml on refs/heads/main for the app digest"}` with nothing pulled.
- A first attempt at both runs was cut off by a provider usage limit (logs lost, cezar autosaved the work as an unsigned commit); the autosave was undone with `git reset --soft` and both runs were repeated in full.

## Open problems / next steps

- None known.
