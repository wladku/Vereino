---
title: "A Compose env_file is required for every run that activates its service's profile"
modules: ["platform"]
areas: ["architecture", "debugging"]
topics: ["docker-compose", "vps", "env-file", "profiles"]
---

# A Compose env_file is required for every run that activates its service's profile

**Context**: #956 added a one-shot `host-check` job to `deploy/vps/compose.yml` (profile `jobs`, next to `backup` and
`migrate`) and first gave it its own secrets file `host-check.env`. Checked with `docker compose --profile jobs config
-q`: Compose resolves the `env_file` of **every** service of an active profile when it loads the project, so a missing
`backup.env` fails even a command for another service of that profile (`compose run migrate`, `run host-check`).
Without the profile active, a missing file of a `jobs` service does not matter.

**Problem**: A new required `env_file` on a service of the `jobs` profile (or of the default profile) breaks
`vereino-deploy deploy` (`compose run migrate`) and the nightly backup on every host that does not have the file yet,
and the host script may be one release older than the Compose file it runs. The YAML subset of `vps-compose:check`
also refuses the long form `env_file: [{path, required: false}]` (a mapping inside a sequence).

**Rule**: Do not add a required `env_file` to `deploy/vps/compose.yml` for an optional setting. Pass an optional value
from `vereino-deploy` with `compose run -e NAME` (the value in the environment, never on the command line), read from
an optional file under `/etc/vereino/`. A new required secrets file needs a host-setup step and the order "file on
every host first, then the release that requires it".

**Applies to**: `deploy/vps/compose.yml`, `deploy/vps/bin/vereino-deploy`, `deploy/vps/env/*.env.example`,
`BACKWARD_COMPATIBILITY.md` §7 (the secrets files are a contract between the image and the host).
