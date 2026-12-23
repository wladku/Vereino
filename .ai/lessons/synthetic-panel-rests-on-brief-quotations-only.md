---
title: "A Vereino synthetic panel rests on the brief's quotations only, so tell personas what existing e-mails say and skip parity"
modules: ["platform"]
areas: ["spec-pr"]
topics: ["om-synthetic-users", "personas", "parity", "interview-notes"]
---

# A Vereino synthetic panel rests on the brief's quotations only, so tell personas what existing e-mails say and skip parity

**Context**: The first `om-synthetic-users` run (#1880, 2026-12-22, E53 + E54 onboarding) found that the real interview notes are not in the public repository. The brief cites them as "(not public)". Every `[INTERVIEW]` persona line had to come from the brief's own quotations. The subject excerpt also told the personas that the invitation e-mail's text "is not part of these specs". The personas then raised "is it really my club?" as a missing case, although the existing e-mail already names the club in its sender and subject (`foundation/services/accounts.ts`).

**Problem**: With no readable notes, nothing can be held out, so the skill's parity check cannot run. The panel is thin: one guardian note for the indifferent seat, and no administrator or treasurer account at all. A narrative excerpt that hides behaviour already built elsewhere produces missing cases that are really about the excerpt.

**Rule**:
- Build personas from the brief's quotations and tag them `[INTERVIEW]` with the note named. Record parity as skipped in `.ai/specs/research/calibration.md`, never with a number.
- Before writing the subject excerpt, read what the existing surfaces the flow touches already say (e-mail templates, first screens) and put that in the excerpt. A part that is truly unknown stays a missing case.
- Run parity only once the owner provides held-out notes, or a summary of them, in a place the run can read.

**Applies to**: `om-synthetic-users` runs on `.ai/specs/*` and the brief; `.ai/specs/research/personas.md`, `calibration.md`; `.ai/analysis/synthetic-walkthroughs/`.
