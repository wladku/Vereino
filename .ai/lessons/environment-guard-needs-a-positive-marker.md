---
title: "An environment guard allows only an explicit positive marker, never 'no variable set'"
modules: ["club_core", "platform"]
areas: ["module-data", "debugging"]
topics: ["environment-guard", "allow-list", "cli"]
---

# An environment guard allows only an explicit positive marker, never 'no variable set'

**Context**: `club_core seed-pilot` (#968) ran on staging or when neither `VEREINO_ENVIRONMENT` nor
`RAILWAY_ENVIRONMENT_NAME` was set, reasoning that every deployed host sets one. The security report #1032 found that a
plain operator shell (`ssh`, a laptop with a production `DATABASE_URL`) sets neither, so it passed (#1050).

**Problem**: The deployed-host variables live in the app container's environment, not in every shell that can reach the
database. "Unset means a developer machine" is an inference from absence, which fails open.

**Rule**: A command that must not touch production checks for a positive marker: `staging` on a deployed-host variable,
or, for a local or integration run, `OM_INTEGRATION_TEST` on (the integration runner sets it; the boot check refuses it
on a deployed host). Any set deployed-host variable that is not the allowed value still refuses, whatever else is set.
Unset everything is refused. Do not invent a new `VEREINO_ENVIRONMENT` value for local runs: the boot check accepts only
`staging` and `production`.

**Applies to**: `club_core/lib/pilot-seed/environment.ts`, any future seed, reset or fixture command run from a shell.
