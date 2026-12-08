---
title: "A list of clubs (or any per-tenant data) is a private release input, never a committed file"
modules: ["club_core", "platform"]
areas: ["architecture", "integration"]
topics: ["enumeration", "release-inputs", "public-repository", "android"]
---

# A list of clubs (or any per-tenant data) is a private release input, never a committed file

**Context**: The Android release flow of #1193 had the operator paste the output of `club_core list-origins` (every live club, published or not) into the committed `android/trusted-origins.json`. The security report of #1208 flagged it as M-17: the repository is public, so the file would publish the complete club list forever in git history, the same enumeration the spec rejected for the club finder (DD-GP02). Fixed in #1241: the list is the `ANDROID_TRUSTED_ORIGINS` secret of the release environment, and `android:check` refuses any `android/trusted-origins*` file.

**Problem**: An operator listing that CI needs at build time looks like configuration, and "commit it and let CI validate it" is the obvious design. But this repository is public, so every committed byte is published and cannot be withdrawn from history; club slugs, names or counts reveal which clubs use Vereino, including unpublished pilot clubs that never agreed to be listed.

**Rule**: Never design a step that commits output of a cross-club listing (`list-origins`, `listKeyStoreTenants`, club ids, slugs, names, counts) or any other per-tenant data. Keep it as a secret of the owner-approved GitHub environment (or another private input), write it to a runner-private file in its own step, validate it with a unit-tested script that prints counts, never entries, and add a check in `yarn verify` that refuses the file if someone commits it. Record in the spec what still leaks through the shipped artifact.

**Applies to**: `scripts/android-origins.mjs`, `.github/workflows/android.yml`, `docs/ops/android-release.md`; any future release, store or deploy flow that needs data from the production database.
