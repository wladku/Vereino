# Run log — #1336 sixth failure: `install` cannot start corepack under sudo (PR #1337)

- **Trigger**: cezar run `5de6657c-6f22-41d4-a160-456faad30443` (workflow `vereino-pr`, skill `om-auto-fix-pr`), owner
  instruction 2026-12-08 ~21:05 CET: `sudo scripts/ci-runner-setup.sh install` at 53b163b stops after `provisioning
  yarn@4.17.1 in /opt/vereino-ci/corepack` with `env: 'node': No such file or directory` / `env: use -[v]S to pass
  options in shebang lines`.
- **Issue / PR**: #1336 / #1337, branch `fix/issue-1336-slot-units-chdir-first-start` (detached HEAD at its tip, pushed
  with `git push origin HEAD:fix/issue-1336-slot-units-chdir-first-start`). No spec (bug fix, `direct`). Nothing run on
  the server with sudo; `CI_SELF_HOSTED` left unset.

## Steps

1. Duplicate guard: no other queued/running run for 1336/1337.
2. Cause: `install_package_manager` runs `$OPT_DIR/node/bin/corepack` (shebang `#!/usr/bin/env node`) with sudo's
   `secure_path`, which has no Node.
3. Fix: that call runs with `PATH="$OPT_DIR/node/bin:$PATH"`, like `npx` in `install_browser_libraries`.
4. Every other Node-shebang tool the script runs as root checked: `npx` (`install_browser_libraries`) already had the
   provisioned Node first on PATH; `reset-slot` runs `corepack enable` with `PATH="$dir/.node/bin:/usr/bin:/bin"`;
   `run-slot` exports the slot PATH; the job hooks run no Node tool. No other call.
5. Test `install_package_manager runs corepack with the provisioned Node when root's PATH has none (#1336)`: PATH is
   sudo's secure_path (asserted to have no `node`), the corepack stub has the `#!/usr/bin/env node` shebang and a stub
   `node` in `$OPT/node/bin` records that it ran it.
6. Lesson `sudo-secure-path-has-no-node-for-shebang-tools`.
7. Docs: the owner's workaround (`sudo env PATH=/opt/vereino-ci/node/bin:$PATH ...`) is not documented: with the fix it
   is no longer needed.

## Commands and results

- Without the fix (script change stashed): the new test fails with `AssertionError [ERR_ASSERTION]: env: 'node': No such
  file or directory`.
- With the fix: `node --test packages/app/scripts/__tests__/ci-runner-setup.test.mjs` → 27 pass, 0 fail.

## Next steps

- Owner: rerun `sudo scripts/ci-runner-setup.sh install` on cezar-ws (no PATH workaround needed), then `status`.
