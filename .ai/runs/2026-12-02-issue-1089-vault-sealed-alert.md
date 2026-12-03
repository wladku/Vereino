# Run: alert on a sealed Vault on the VPS (#1089)

- **Trigger:** cezar run `6cee6f92-974f-49cb-8ed2-1c15ed00ccfb` (workflow `vereino-issue`), skill `om-auto-fix-issue`.
- **Issue:** #1089 (follow-up of #1063, VPS spec `.ai/specs/2026-11-29-vereino-own-vps.md` DD-H19, DD-H16).
- **Branch:** `feat/issue-1089-alert-sealed-vault-vps`, **stacked on** `docs/issue-1063-vault-unseal-at-boot` (PR #1096,
  still open): that PR records DD-H19 and rewrites `vault.env.example`, `key-store.md`, `monitoring.md` and `vps.md`,
  which this issue edits again, so the PR targets that branch (SDLC.md → *Stacked PRs*).
- **Route:** `direct` (the follow-up DD-H19 already names); no new module, dependency, migration or route.

## Goal

The host check alerts while Vault is initialised and sealed; `vereino-deploy deploy` (and `rollback`) says so after
the switch; the entry script's message for empty shares reads as the expected state on a VPS.

## Steps

1. Duplicate guard (`/api/v1/runs`): only this run for 1089. Claimed the issue (assignee, `in-progress`, `🤖` comment
   naming the run, worktree and branch).
2. Found PR #1096 (#1063) open and touching the same docs; reset the branch onto its head.
3. Implemented, following the #972 pattern (`tls-limited.log`):
   - `deploy/vps/bin/vereino-deploy`: `vault_state` (from `compose exec -T vault vault status -format=json`, only
     `initialized` and `sealed`; `unsealed` / `sealed` / `uninitialized` / `unknown`), `collect_vault_status` writes
     `host-check/vault-status.json` (or `#unreadable`) before the check, `note_vault_state` logs and returns the state
     after `deploy` and `rollback` (retries `unknown` for up to 30 s, a just-recreated Vault needs a few seconds);
     their JSON lines gain `"vault"`.
   - `scripts/vps-host-check.mjs`: `parseVaultStatus`, signal `host.vault.sealed` (`/fail`), field `vaultSealed`,
     reason `vault-status-unreadable`; missing file → nothing.
   - `packages/app/scripts/vereino-ops-signal.mjs`: event `host.vault.sealed` and alert filter `hostVaultSealed`.
   - `docker/vault/vereino-vault-entry.sh`: both shares empty → `no unseal shares set: Vault stays sealed until it is
     unsealed by hand (docs/ops/key-store.md)` on stdout; exactly one set → a warning on stderr.
   - `scripts/vps-smoke.sh`: `deploy a` must report `"vault":"uninitialized"`.
   - Docs: `monitoring.md` (alert table, host check table, reasons, fields, log filters, a paragraph), `key-store.md`
     (entry lines, exit check, *Alert*), `vps.md` checklist, `vault.env.example`, `BACKWARD_COMPATIBILITY.md` §7, the
     spec's DD-H19 line, a spec changelog file.
4. Checks (below).

## Decisions

- **Uninitialised Vault alerts nothing.** A host before its key-store setup (and the `vps-smoke` stack) has an
  uninitialised, sealed Vault; that is not an outage. The issue asks for an alert "while Vault is initialised and
  sealed".
- **Vault not answering = unreadable = `host.check.failed`.** The issue: "an unreadable state fails the check". A
  stopped Vault container thus also pages (through the `/fail` of the failed check).
- **`rollback` reports the seal too.** It runs the same `compose up -d … vault` as a deploy and may recreate Vault
  with the previous digest; adding the key is additive (BACKWARD_COMPATIBILITY §7 now says readers ignore unknown keys).
- **`vault` string, not a boolean,** on the deploy line: `unknown` and `uninitialized` must stay distinguishable from
  `unsealed`.

## Checks

- Real Vault (image of `docker/vault/Dockerfile`, built from a copy with `a+rX` because this worktree's umask 077
  makes `vault.hcl` unreadable in the image, lesson `testcontainers-copy-keeps-checkout-file-mode`): the parser read
  `init=false sealed=true` (fresh), `init=true sealed=true` (after `operator init`), `init=true sealed=false` (after
  unseal), `init=true sealed=true` after `docker restart`, and nothing (→ `unknown`) on a stopped container; the
  restart logged `[vereino-vault] no unseal shares set: Vault stays sealed until it is unsealed by hand (…)`.
- `node --test` of `vps-host-check.test.mjs` and `vereino-ops-signal.test.mjs`: 41 pass, both files 100 % lines,
  branches, functions.
- `shellcheck` (koalaman/shellcheck:stable) of `vereino-deploy`, `vps-smoke.sh`, and `-s sh` of the entry script: clean.
- `scripts/vps-smoke.sh` (with `TMPDIR=$HOME/tmp`): the first run failed only because this worktree's umask 077 left
  `docker/vault/vault.hcl` unreadable in the Vault image (`open /vault/config/vault.hcl: permission denied`), which
  also exercised the `unknown` path (`"vault":"unknown"`, log *Vault's seal state could not be read*). After
  `chmod -R go+rX docker/vault` (no git change): `PASS: the VPS stack and vereino-deploy work end to end`, exit 0;
  `deploy-a → {…,"vault":"uninitialized"}`, `rollback → {…,"vault":"uninitialized"}`.
- `yarn verify`: first run failed at `format:check` (`vps-host-check.test.mjs is not formatted`); after `prettier
  --write`, `yarn verify --from format:check` → `all 19 step(s) passed` (the steps before it passed in the first run).
- `yarn guard`: no blocking findings.

## Open problems / next steps

- `docker/vault/Dockerfile` copies its files without an explicit mode, so a build from a umask-077 checkout gives a
  Vault that cannot read its config (AGENTS.md *Never* rule on modes in non-root images). CI is unaffected; out of
  scope here, worth a small follow-up (`COPY --chmod=0644` / `0755`).

- PR #1096 must merge first; the merge train retargets this PR to `main` afterwards.

## 2026-12-03 — merge of `main` (om-auto-fix-pr, cezar task 79e30dcb)

- Trigger: PR #1107 retargeted to `main` after #1096 squash-merged; GitHub reported `CONFLICTING`.
- Six files conflicted (spec, `BACKWARD_COMPATIBILITY.md`, `vault.env.example`, `key-store.md`, `monitoring.md`,
  `vps.md`) because the branch carried the pre-squash #1063 commit. Each was re-merged three-way with that stacked
  commit (`3a93795c`) as the base, so only the #1089 delta lands on `main`'s text. Five merged cleanly; the §7 line of
  `BACKWARD_COMPATIBILITY.md` took `main`'s text (new `MERGE_TRAIN_BATCH_MAX_AGE_MINUTES`, moved QA spec path) with
  the two #1089 additions re-applied.
- Check: the files changed against `origin/main` are exactly the files of the original #1089 commit.
- Review of the diff against `main`: no blocking findings. The Vault image file-mode note above is filed as #1110.
- Merged with `git merge` (no rebase, no force-push); pushed with `git push origin HEAD:feat/issue-1089-alert-sealed-vault-vps`.
