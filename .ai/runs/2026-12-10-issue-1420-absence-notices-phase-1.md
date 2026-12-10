# Run — #1420 absence notices phase 1 (E44-S02, D-059)

- **Trigger:** cezar task `f2933d6c-337a-4757-b03b-401e3845f2ea` (workflow `vereino-issue`, label `cezar` on #1420), skill `om-auto-fix-issue` (feature route).
- **Spec:** `.ai/specs/2026-12-09-vereino-absence-and-injury-notices.md` — Phase 1 (Ready; Q-AN11 Ask First approved on PR #1373).
- **Issue:** #1420 · **Branch:** `feat/issue-1420-report-notice-attendance`

## Goal

Guardians, adult members, wards and staff report absence notices; covered sessions get a `no` declaration linked to the
notice and show "excused · category" on the coach's attendance list.

## Steps

1. Duplicate guard (no other run of #1420), FR triage (no code, no PR), claim (assignee, `in-progress`, 🤖 comment).
2. Plan from spec Phase 1: (a) entity, migration, lib + unit tests; (b) commands and routes; (c) subscriber; (d) attendance list; (e) member pages; (f) isolation inventory; integration tests.
