---
title: "Files copied into a container keep the checkout's mode: under umask 077 the image's user cannot read them"
modules: ["platform"]
areas: ["testing", "integration"]
topics: ["docker", "testcontainers", "vault", "worktrees", "file-mode"]
---

# Files copied into a container keep the checkout's mode: under umask 077 the image's user cannot read them

**Context**: The integration runner starts Vault with the production `docker/vault/vault.hcl` and entry script copied
into the official image (`scripts/vereino-ephemeral-vault.mjs`, #740). In a cezar worktree (checked out with umask 077)
the container exited at once: `Log stream ended and message "[vereino-vault] Vault is not initialised" was not received`.
A `docker build` of `docker/vault/Dockerfile` from such a checkout had the same fault (the child task of #740), and
again the backup job image `docker/backup/Dockerfile` (#924): its `USER node` got `EACCES` on
`/backup/scripts/backup-restore.mjs`, so `yarn test:backup` failed before any assertion. The Vault Dockerfile itself
kept the fault until #1110: `scripts/vps-smoke.sh` from a cezar worktree got
`open /vault/config/vault.hcl: permission denied` (found in #1107).

**Problem**: Testcontainers' `withCopyFilesToContainer` and Docker's `COPY` keep the file mode of the checkout. With
umask 077 the files are `0600`/`0700`, owned by root in the container, and the image drops to its own user (`vault`),
which cannot read its configuration. CI checkouts (umask 022) never show it.

**Rule**: Give every file copied into a container an explicit mode (`mode: 0o644` / `0o755` in
`withCopyFilesToContainer`; in a Dockerfile `COPY --chmod=` or, builder-independent, `RUN chmod -R a+rX <dir>` before
`USER`) when the image runs as a non-root user — also when the image has no `USER` line but its entrypoint drops to
one (Vault's `docker-entrypoint.sh`, via `su-exec`). A copied directory keeps the checkout's `0700` too: an octal
`COPY --chmod=0644` of a directory leaves it untraversable, so prefer `chmod -R a+rX` for directories. Promoted to an `AGENTS.md` rule after the third occurrence (#924). After the fourth (#1110), `yarn dockerfiles:check` (a `yarn verify` step) fails on a `COPY`/`ADD` without
`--chmod=`/`--chown=` in a stage whose last `USER` is non-root, unless a later root `RUN chmod`/`chown` names its
destination (or, with `-R`, a directory above it) (#1184). It reads only the files in `DOCKERFILES`, cannot follow a
`mv` or a variable path, and does not see images without a `USER` line (Vault): those still rely on this rule. When a container
exits during its wait strategy, check the file modes before the configuration.

**Applies to**: `packages/app/scripts/vereino-ephemeral-vault.mjs`, `docker/*/Dockerfile`, any Testcontainers setup.
