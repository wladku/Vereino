---
title: "A new sign-in requirement must keep the clean-clone setup and the dev warmup working"
modules: ["foundation", "platform"]
areas: ["testing", "architecture"]
topics: ["second-factor", "local-setup", "dev-warmup", "email-capture"]
---

# A new sign-in requirement must keep the clean-clone setup and the dev warmup working

**Context**: The staff second factor (#736, PR #831) made the superadmin finish an e-mailed code. Its tests ran on the
integration stack, which sets `OM_TEST_MODE=1` itself, so they passed. A fresh `packages/app/.env` from `.env.example`
had no e-mail transport: after `yarn setup` the superadmin got 503 `second_factor_unavailable`, and the dev warmup
retried the login and then reported "Warmup failed". A contributor on Windows found it a day later (#578, fixed in #912).

**Problem**: The integration runner, the capacity stack and the smoke script each bring their own environment. None of
them starts from the `.env` that `yarn setup` writes, or runs the warmup in `packages/app/scripts/dev-runtime.mjs`,
which signs in as the superadmin. So a change to what sign-in needs can break local setup while every check stays green.

**Rule**: A change that adds a step or dependency to staff sign-in (a second factor, a provider, a required setting)
must also check the local path: the `.env` written by `yarn setup` (`scripts/setup.mjs` env step plus
`packages/app/.env.example`) must give that step what it needs locally, `CONTRIBUTING.md` → *Local setup* must say how
to finish it (today: `yarn dev:mail` reads the code from the `OM_TEST_MODE` capture), and the warmup must handle the new
answer (`packages/app/scripts/vereino-dev-warmup.mjs`) instead of retrying it. When you check it on a shared host:
clone into a directory the Docker containers can read. A `0700` `mktemp -d` directory stops the Redis container from
reading its bind-mounted `docker/redis/redis.conf`. Start the dev runtime with `setsid` and stop it by process group,
because killing only its pid leaves `next dev` and the workers holding the port.

**Applies to**: `foundation` second factor (`services/second-factor/*`), `scripts/setup.mjs`,
`packages/app/.env.example`, `packages/app/scripts/dev-runtime.mjs`, `CONTRIBUTING.md`, ENG-TEST-19
(`docs/ops/clean-clone-setup.md`).
