# Run: E37-S01 spec — open tournaments and camps with external sign-up (#1080)

- **Goal and trigger:** cezar task `0341aaa9` (workflow `vereino-issue`, the `cezar` label on #1080, 2026-12-02). Write, in one docs PR, the decision record D-052, its brief row, and the spec of epic E37 (#1075). Nothing is built.
- **Skill route:** `om-auto-fix-issue` → feature route → `om-auto-write-spec` (`om-spec-writing --autonomous`), with the repo overrides; `spec-pr`.
- **Branch:** `docs/issue-1080-open-tournaments-spec` (renamed from `cez/0341aaa9`), base `main` at `f8aa814f`.

## Steps

1. Duplicate guard: the runs API listed only this run for #1080. Claimed #1080: assignee, `in-progress`, and a `🤖` claim comment.
2. Read #1080, epic #1075 (the D-052 text and the owner's pre-approvals), D-041/D-046/D-048 (record format), the section sign-up spec (the pattern to reuse), the SZSP and pilot register specs (current conventions), and CM Q-027.
3. Delegated a read-only code-facts survey to a subagent (public club events, `activities` contracts, the `enrolment` sessionless helpers, `payments` charges and source types, PDF/CSV, compliance numbering, roles, partner clubs).
4. Wrote `D-052`, brief row D52, the CM Q-027 marker and its changelog file.
5. Wrote the spec (4 phases, REQ-OE01…17, DD-OE01…14, TEST-OE01…08, Q-OE01…14) and its changelog file.
6. Ran the docs-relevant gate steps and `yarn guard`.
7. A fresh-context subagent reviewed the spec (om-spec-writing step 8) and reported 12 findings, all applied:
   - fee recording cannot reuse `payments.cash.record` (it needs a payer person and a feature organisers lack), so `recordSourcePayment` writes in `payments` and the handover must accept such charges;
   - `ClubEvent` has no dates (checked in `activities/data/entities.ts`), so the dates come from its parts, with events on part changes and a daily re-read;
   - the charge is created inside the accept transaction;
   - the payer label holds the guardian's name only, never the child;
   - paid charges of cancelled entries are listed for the treasurer;
   - no person or child name appears in any notification body;
   - named organisers must hold the coach or coordinator role;
   - the feature check of the Today widget;
   - the `SourceChargeInput` widening;
   - phase labels aligned;
   - tests for the entry cap, the resend routes, the production flag and the event becoming non-public;
   - the status line kept to the lifecycle state.

## Decisions and reasons

- **New module `open_events`**, 1:1 with the existing public `ClubEvent` (`activities_club_events`). That entity already has a slug, poster, photos and a public page. Pre-approved on #1075.
- **Fees go to `payments`** as a new charge source `event_entry`, with a new `recordSourcePayment`. Issue #1080 says "recorded through `payments`". This is money plus another module's contract, so it is marked ⚠ for the owner (Q-OE06, Q-OE07).
- **PDF as a print page**, so no new dependency (a dependency is not pre-approved).
- **The additive changes to `activities`** (club event facts and events) **and the `club_core` event-page spot** are another module's contract, which the pre-approval does not cover: ⚠ Q-OE03.
- **Deletion 30 days after the event**, keeping counts only: ⚠ Q-OE10 (data deletion is excepted from auto-decide).
- **Legal basis and information text:** Q-OE11, in the lawyer batch, blocking production enablement only (`OPEN_EVENTS_SIGNUP_PRODUCTION` off).
- **The spec stays `Draft`** and the PR opens as a draft (`om-auto-write-spec` high-stakes guard for the ⚠ items).
- **The brief's `D-001…D-050` source range was not touched**, to avoid a conflict with the sibling spec PRs (D-051, D-053).

## Files changed

- `.ai/specs/research/decisions/D-052-open-tournaments-external-sign-up.md` (new)
- `.ai/specs/product-brief.md` (row D52)
- `.ai/specs/2026-10-20-vereino-club-management.md` (Q-027 marked superseded for events) + `.ai/specs/changelog/2026-10-20-vereino-club-management/2026-12-02-issue-1080-q-027-open-events.md`
- `.ai/specs/2026-12-02-vereino-open-tournaments-external-sign-up.md` (new) + `.ai/specs/changelog/2026-12-02-vereino-open-tournaments-external-sign-up/2026-12-02-issue-1080-spec-created.md`
- this run log

## Commands and results

- `yarn spec-changelogs:check` → valid; `yarn spec-questions:check` → valid; `yarn glossary:check` → 0 problems; `yarn secrets:check` → none found; `yarn lessons:check` → valid; `yarn format:check` → 0 unformatted; `yarn guard` → no blocking findings.
- The full `yarn verify` (typecheck, tests, build) was not run locally. The change is Markdown only, so CI runs it.

## Open problems and next steps

- The owner answers Q-OE03, Q-OE06, Q-OE07 and Q-OE10. The defaults of the other questions apply under the auto-decide policy.
- When the spec PR is merged: file one story per phase (E37-S02…S05) with `om-backlog`, with SDLC labels and `cezar`, and update the epic checklist (#1075).
