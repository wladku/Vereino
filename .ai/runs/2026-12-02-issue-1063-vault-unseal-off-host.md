# Run: record where the Vault unseal shares live on the VPS (#1063)

- **Trigger:** cezar run (workflow `vereino-issue`), issue #1063 labelled `cezar`; skill `om-auto-fix-issue`.
- **Issue:** #1063 (security report #1032, A02 design finding). **Branch:** `docs/issue-1063-vault-unseal-at-boot`.
- **Spec:** `.ai/specs/2026-11-29-vereino-own-vps.md` (VPS); `.ai/specs/2026-11-26-vereino-key-store-and-key-inventory.md` (DD-K09).

## Goal

Acceptance criteria of #1063: the owner decides where the unseal shares live, the VPS spec and runbook record the
decision; if it changes the setup, a follow-up implements it. The owner decided on 2026-12-02 (issue comment): shares
off the host, entered by hand at boot, held by the owner, no cloud KMS; record it in the VPS spec,
`docs/ops/key-store.md` and `docs/ops/vps.md`, with the restart procedure and the monitoring alert for a sealed Vault.

## Steps

1. Duplicate guard: no other queued/running run for #1063. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. Checked the current setup: `docker/vault/vereino-vault-entry.sh` already leaves Vault running sealed when
   `VAULT_UNSEAL_KEY_1/2` are empty (log line `… is not set: Vault stays sealed`), so manual unseal works with the
   shipped image and `vault.env` left empty. Nothing on the VPS alerts on a sealed Vault: `/api/healthz` does not probe
   Vault, the host check does not read it, and VPS logs are only read by hand.
3. Filed follow-up #1089 (host-check alert `vereino.ops.host.vault.sealed`, a deploy-log note when Vault is sealed
   after a deploy, the entry script's wording for the expected empty shares).
4. Recorded the decision as DD-H19 of the VPS spec and aligned DD-H12, DD-H14, the services and reuse tables,
   *Security*, *Risks* and *Documentation changes*; changelog files for both specs.
5. Runbooks: `docs/ops/key-store.md` (Unseal row, VPS setup steps 6 and 8, new *Unseal after a start (VPS, DD-H19)*
   with planned/unplanned restarts, the procedure and the interim alert, rekey row, *Security*), `docs/ops/vps.md`
   (`vault.env` always empty, exit gate item), `docs/ops/monitoring.md` (alert row marked not built yet, #1089; log
   filter note), `docs/ops/backups.md` (restore step 5), `docs/compliance/key-inventory.md`,
   `deploy/vps/env/vault.env.example` (empty values).

## Decisions

- Applied to both hosts (staging and production): the owner's decision names "the VPS" without an exception.
- Docs-only PR plus follow-up #1089 for the code (host check, deploy log): the issue's acceptance criteria split
  them, and the shipped image already supports the manual unseal, so the decision takes effect with an empty
  `vault.env`.
- The monitoring row names the planned signal and says plainly it is not built yet; the ops-signal test only checks
  that the page names every signal of the script, not the reverse.
- Railway text (DD-K09 auto-unseal) stays: the decision is about the hosts of Vereino's own.

## Files changed

`.ai/specs/2026-11-29-vereino-own-vps.md`, two changelog files under `.ai/specs/changelog/`, `docs/ops/key-store.md`,
`docs/ops/vps.md`, `docs/ops/monitoring.md`, `docs/ops/backups.md`, `docs/compliance/key-inventory.md`,
`deploy/vps/env/vault.env.example`, this log.

## Validation

`yarn verify`: all 25 steps passed. After two later wording edits (markdown only): `yarn spec-changelogs:check` valid, `yarn test:scripts` 100 % coverage, `yarn guard` no blocking findings.

## Open problems / next steps

- #1089: sealed-Vault alert in the host check and the deploy note. Until it lands, a sealed Vault is found by hand.
- No integration test: docs and a config template only.
