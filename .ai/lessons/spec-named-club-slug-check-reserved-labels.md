---
title: "A club slug named in a spec or runbook is checked against the reserved labels first"
modules: ["club_core"]
areas: ["module-data", "architecture"]
topics: ["club-slug", "reserved-labels", "runbook"]
---

# A club slug named in a spec or runbook is checked against the reserved labels first

**Context**: The Google Play spec (REQ-GP08, DD-GP09) and the owner's decision on #1194 named the production demo
club `demo`. While writing its runbook (`docs/ops/demo-club.md`), `RESERVED_CLUB_SLUGS` in
`packages/app/src/modules/club_core/lib/club-onboarding.ts` turned out to list `demo`, so `club_core create-club`
would refuse it (`invalid`, `slug` `reserved`). The runbook moved to `demo-vereino` and the spec was corrected.

**Problem**: Specs and owner comments pick friendly slugs (`demo`, `app`, `status`) that the instance keeps for its
own host names. Nothing checks a slug written in prose; the refusal shows only when the operator runs the command on
production.

**Rule**: Before a spec, runbook or seed names a club slug, check it against `RESERVED_CLUB_SLUGS` (and the slug rule:
3–60 characters, lower-case letters, digits, single hyphens). Never lift a reservation to fit a document: pick a
non-reserved slug and record the change in the spec.

**Applies to**: `club_core create-club`, `docs/ops/*.md` runbooks, specs that name a club address, pilot and demo club
seeds.
