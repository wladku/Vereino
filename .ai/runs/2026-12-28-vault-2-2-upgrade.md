# Key store image: Vault 1.21.4 → 2.2.3

- **Date:** 2026-12-28
- **Agent / tool:** Claude Code (Opus 5.6)
- **Trigger:** the owner ("Przygotuj PR"), after an image scan
- **Spec / issue / branch:** key-store spec `.ai/specs/2026-11-26-vereino-key-store-and-key-inventory.md`; branch `chore/upgrade-vault-2-2`
- **Status:** completed

## Goal

Move the key store off a release line without updates, with a tested way back.

## Steps

1. Read HashiCorp's *Important changes* and the changelog from 2.0.0 to 2.2.3.
2. Rehearsed on local containers with made-up keys, 256 MB of memory as on the VPS.
3. Changed the image, `vault.hcl`, the Dockerfile guard and the runbook.

## Decisions

- `enable_unauthenticated_access = ["generate-root"]` — Vault 2 refuses `generate-root` without a token (403), and the runbook keeps no root token. Rekey stays behind a token.
- `USER root` in the Dockerfile — the 2.x image runs as `vault`, which broke the build and could not take over Railway's volume. The server still runs as `vault`.
- Way back through a snapshot — running 1.21 on upgraded data worked in the rehearsal, but HashiCorp does not support it.

## Files changed

- `docker/vault/Dockerfile`, `docker/vault/vault.hcl`, `docs/ops/key-store.md`
- `scripts/check-dockerfiles.mjs` and its test: the key store file, and only that one, may say `USER root`

## Commands and results

- Upgrade on the same volume: keys readable, the app token still cannot overwrite or delete, snapshot, audit log, root token from two shares, rotation: pass.
- Rekey on 2.2.3: old shares refused, new ones accepted.
- Way back: snapshot of 1.21.4 restored into an empty 1.21.4: pass. A key created after the snapshot is gone, as expected.
- Script tests of the three affected files: 67 passed, 1 failed locally only because `testcontainers` is not installed in this clone.
- Not run locally: `yarn verify`, the integration suite, `vps-smoke`, `yarn test:backup`.

## Open problems

- Staging deploys by itself on merge, so the snapshot comes first (`docs/ops/key-store.md`, *Upgrading Vault*).

## Next steps

- The owner takes the snapshot, then releases the pull request.

## Lessons recorded

none
