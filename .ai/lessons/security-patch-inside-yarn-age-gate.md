---
title: "A security patch younger than the 5-day Yarn age gate: lift the gate for that one resolve, only for advisory-named versions"
modules: ["platform"]
areas: ["architecture", "debugging"]
topics: ["yarn", "age-gate", "resolutions", "supply-chain"]
---

# A security patch younger than the 5-day Yarn age gate: lift the gate for that one resolve, only for advisory-named versions

**Context**: #1348 (2026-12-08) pinned `undici` 8.14.1 and 7.30.4 and `domutils` 4.1.2 through root `resolutions`. All three were published 2026-12-04, inside the `npmMinimalAgeGate: 5d` of `.yarnrc.yml`, so `yarn install` failed with "All versions satisfying ... are quarantined". The `.yarnrc.yml` comment pointed at `--no-time-gate`, but that flag exists only on `yarn add` and `yarn up`; `yarn install` (the command that applies a `resolutions` change) rejects it. The issue also asked for `vite` 8.4.2, published the same morning with no security fix over 8.4.1, and lifting the gate for the whole install would have pulled `react-email` 6.11.19 (4 days old) along with it.

**Problem**: Lifting the gate for an install lifts it for every package that install re-resolves, not only the patch you meant. A blanket bypass reopens the supply-chain window the gate exists for.

**Rule**: Lift the gate only for versions a published advisory names as the patched version (GHSA "patched versions"), with `YARN_NPM_MINIMAL_AGE_GATE=0 yarn install` for a `resolutions` change (or `yarn up --no-time-gate <pkg>@<version>` for a direct dependency). Then list every new `resolution:` line of the `yarn.lock` diff with its publish date (`npm view <pkg> time`); for any package younger than the gate that no advisory needs, delete its lock entry and rerun `yarn install` with the gate on, so it falls back to the newest version outside the window. Prefer an older release that already carries the fix (e.g. `vite` 8.4.1 for the 8.3.7 RCE fix) over a hours-old one.

**Applies to**: `.yarnrc.yml`, root `package.json` `resolutions`, `yarn.lock`, dependency and security-bump PRs.
