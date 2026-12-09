---
title: "Under sudo, run a Node-shebang tool with the provisioned Node first on PATH"
modules: ["platform"]
areas: ["debugging", "architecture"]
topics: ["ci-runners", "self-hosted", "shell", "sudo"]
---

# Under sudo, run a Node-shebang tool with the provisioned Node first on PATH

**Context**: `sudo scripts/ci-runner-setup.sh install` (#1336, PR #1337) stopped right after `provisioning yarn@4.17.1 in
/opt/vereino-ci/corepack` with `env: 'node': No such file or directory`. `install_package_manager` called
`/opt/vereino-ci/node/bin/corepack` by its absolute path, but corepack (like npm, npx and yarn's shims) starts with
`#!/usr/bin/env node`, and sudo's `secure_path` holds no Node (the owner's Node lives under fnm in their home). The unit
test passed because its corepack stub was a bash script and the test kept the caller's PATH, which has Node.

**Problem**: Calling a tool by its absolute path does not make its interpreter resolvable: `env node` searches PATH. A
developer's shell always has Node, so neither a manual run nor a test that inherits PATH notices.

**Rule**: Every Node-shebang tool a root script runs (`corepack`, `npm`, `npx`, `yarn`) runs with
`PATH="<provisioned node>/bin:$PATH"` (or as `<node> <tool>.js`). Its unit test runs the function with a PATH without
Node (sudo's `secure_path`, asserting `command -v node` fails there) and a stub tool whose shebang is
`#!/usr/bin/env node`, served by a stub `node` in the provisioned bin directory.

**Applies to**: `scripts/ci-runner-setup.sh` (`install_package_manager`, `install_browser_libraries`, the generated
`reset-slot`), `packages/app/scripts/__tests__/ci-runner-setup.test.mjs`, any other script run with sudo.
