---
title: "A cold Yarn install for a timing run needs the mirror off, not only the global cache"
modules: ["platform"]
areas: ["testing"]
topics: ["clean-clone", "yarn", "timing", "eng-test-19"]
---

# A cold Yarn install for a timing run needs the mirror off, not only the global cache

**Context**: The clean-clone timing of #578 (ENG-TEST-19, 2026-11-29) ran `yarn setup` with
`YARN_ENABLE_GLOBAL_CACHE=false` and a new, empty `YARN_CACHE_FOLDER`. The dependencies step still took 8 s: its fetch
step added 1.57 GiB in 1 s. Repeated with `YARN_ENABLE_MIRROR=false`, the same install took 46 s (fetch 39 s).

**Problem**: With the global cache off, Yarn 4 still fills the project cache from the user's global mirror
(`enableMirror`, on by default). A "cold cache" timing then measures a local copy, not the download a new contributor
waits for, and looks about 40 s too fast.

**Rule**: To time a cold install, set `YARN_ENABLE_GLOBAL_CACHE=false`, `YARN_ENABLE_MIRROR=false`, a new empty
`YARN_CACHE_FOLDER` and a new `COREPACK_HOME`. Check the fetch-step line (`YN0013 … packages were added`, and how long
the step took) before you record the figure. The compose file pins the PostgreSQL and Redis images by digest; on 2026-11-29
they were pulled (21 s) although images with the same tags were on the host, so read the database step's log for
`Pulled` before you call the images pre-pulled.

**Applies to**: `docs/ops/clean-clone-setup.md` runs, `scripts/setup.mjs` dependency step, any setup or CI timing.
