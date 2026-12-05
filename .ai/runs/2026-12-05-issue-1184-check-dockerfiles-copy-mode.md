# Run: check-dockerfiles rule for a COPY without an explicit mode (#1184)

- **Trigger:** cezar `vereino-issue` run `2624954f-7de5-43ae-b037-155ae8ba99d2` on the `cezar` label of #1184 (owner issue,
  follow-up idea from PR #1158).
- **Branch:** `feat/issue-1184-check-dockerfiles-copy-explicit-mode`. No spec: a tooling guard (`direct` route).

## Goal

`scripts/check-dockerfiles.mjs` (the `dockerfiles:check` step of `yarn verify`) fails on a `COPY` that lands in a
stage running as a non-root user without an explicit mode, the mistake that shipped four times (#740, #924, #1110).

## Steps and decisions

1. Duplicate guard: no other queued or running run for #1184. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Rule design. The issue asks to flag a `COPY` without `--chmod=`/`--chown=`. Both deployed Dockerfiles already fix
   the mode the way the lesson recommends for directories (`RUN chmod -R a+rX /backup`, `chown -R omuser /app` before
   `USER`), and an octal `--chmod` on a directory makes it untraversable. So a copy also passes when a later `RUN`
   **as root** runs `chmod`/`chown` on its destination (or, with `-R`, on a directory above it). Without that the ~35
   copies of the app's runner stage would each need a flag that the existing `chown -R` already makes redundant.
   - `ADD` is treated like `COPY`; every stage whose last `USER` is non-root is checked, not only the final one.
   - A `RUN` after a non-root `USER` does not count (it cannot change root's files); a later `USER root` makes it count.
   - Variable paths (`"$COREPACK_HOME"`) are skipped; the guard does not follow `mv`.
3. The rule found one copy in `Dockerfile` (runner): `COPY --from=builder /enterprise-image /enterprise-image`, later
   `mv`'d under `/app`. It now carries `--chown=1001:1001` (uid of `omuser`, created below with `-u 1001`). Checked with
   a throw-away image: `COPY --from=b --chown=1001:1001` builds and sets owner 1001 on the directory and its files.
4. New exported helpers `copyTarget`, `resolveImagePath`, `permissionFixes`, `fixCovers`; unit tests at 100 % line,
   branch and function coverage. Lesson `testcontainers-copy-keeps-checkout-file-mode` and the `AGENTS.md` rule name
   the guard and its limits (only `DOCKERFILES`; Vault, which has no `USER` line, is still out of its reach).

## Files changed

- `scripts/check-dockerfiles.mjs`, `packages/app/scripts/__tests__/check-dockerfiles.test.mjs`
- `Dockerfile` (one `--chown`)
- `.ai/lessons/testcontainers-copy-keeps-checkout-file-mode.md`, `AGENTS.md`

## Commands and results

- `node scripts/check-dockerfiles.mjs` before the `Dockerfile` change: `Dockerfile:181: COPY to "/enterprise-image" keeps
  the checkout's file mode, but the stage runs as USER omuser; …` → after: exit 0.
- `node --test --experimental-test-coverage … check-dockerfiles.test.mjs`: 22 pass, `check-dockerfiles.mjs` 100/100/100.
- `yarn verify` and `yarn guard`: see the PR body.

## Open problems / next steps

- `docker/vault/Dockerfile` and `docker/opencode/Dockerfile` are not in `DOCKERFILES` (the Vault image has no `USER`
  line, so the root-stage rule would refuse it); out of scope here.
