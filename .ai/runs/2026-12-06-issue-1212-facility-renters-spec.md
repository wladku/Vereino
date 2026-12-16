# Run: spec for facility season rentals and renter billing (#1212)

- **Trigger:** cezar issue run (`vereino-issue`, task `12d07223`), 2026-12-06; skill `om-auto-fix-issue` → feature route `om-auto-write-spec`.
- **Spec / issue / branch:** `.ai/specs/implemented/2026-12-06-vereino-facility-season-rentals-and-renter-billing.md`; #1212 (author OWNER); branch `docs/issue-1212-facility-renters-spec` from `origin/main` at `fe029a07`.

## Goal

#1212 asked for a draft spec for brief phase 5: the facility calendar, blocking time for the club's own sessions and matches, and bookings by outside renters. Open Questions with a recommended default for each owner choice, phasing and Ask First items; no implementation; `yarn verify` green.

## Steps

1. Duplicate guard: no other queued or running run for #1212 created before this one.
2. Spec gate (AGENTS.md "search for a covering spec"): brief phase 5 is already specified and built. `.ai/specs/implemented/2026-10-27-vereino-facilities.md` (close-out #452) and `.ai/specs/implemented/2026-11-14-vereino-parity-facilities.md` (close-out #719) cover the calendar, internal bookings and closures, one-off rentals, online requests, rates, R05 cancellations and the optional charge. The brief says "phases 1–5, which are built".
3. Stopped without a claim and posted the finding with three options on #1212 (comment 7460846104).
4. The owner (cockpit) told the run to continue on its own with reasonable assumptions. Chose the option that meets the issue's acceptance without duplicating: a narrow spec for what phase 5 still lacks for outside renters. Checked in the code that neither part exists: no recurring rentals in `facilities` (rentals are one-off); no billing data or invoices (sales documents out of 1.0 by D-022/D-023).
5. Claimed #1212 (assignee, `in-progress`, 🤖 claim comment) and renamed the branch.
6. Market check (vendor pages, agent-checked): LemonBooking, Pitchbooking, YepBooking, ClubSpark, Skedda, LeagueApps, BookingLab GovBook; KSeF schedule (mandatory for VAT payers from 2026-04-01, smallest from 2027-01-01, B2C outside).
7. Wrote the spec from `SPEC-000-template.md`, with phase 1 (season rental series) and phase 2 (billing details + monthly billing list, no invoices). Open Questions Q-SR01…Q-SR12 each carry a recommended default; Q-SR10 is the Ask First item (two additive migrations plus additive contract changes; no new module, no dependency).
8. Fresh-context staff review (subagent, read-only) against the facilities code. Applied every finding:
   - per-date e-mails suppressed through `seriesBulk`, with per-date cancellation links kept (DD-SR08);
   - personal data in the erasure, departure and export contributors;
   - a batched assessor instead of the per-date `assessRentalSlot` loop (DD-SR09);
   - series reads on `facilities.rentals.manage` (as the rental routes);
   - cancel-from only from `requested`/`confirmed`, using `cancellationOutcome`;
   - corrected journey dates (43 Tuesdays);
   - derived series status (DD-SR10), with no version check;
   - prefill and grouping only for registered renters, with the prefill route added;
   - phases independent;
   - a `pending_request` warning;
   - idempotency corrected;
   - entry ban as a per-date issue;
   - route names fixed;
   - `csvField` for the CSV.
9. Added the changelog entry; ran the checks and `yarn verify`.

## Decisions

- **No new spec for the built scope.** Duplicating two implemented specs would break the "update, never duplicate" rule; the new spec covers only the gaps.
- **No invoices issued by Vereino (recommended default, Q-SR07).** The payee is the facility owner (DD-19), and issuing would be a KSeF integration (Ask First).
- **Repo template kept.** The spec keeps an `## Open Questions` table with recommended defaults (the template, `yarn spec-questions:check` and the issue's own wording) instead of the generic skill's "Resolved assumptions" section. The PR stays a draft because nothing is approved.

## Files changed

- `.ai/specs/implemented/2026-12-06-vereino-facility-season-rentals-and-renter-billing.md` (new)
- `.ai/specs/changelog/2026-12-06-vereino-facility-season-rentals-and-renter-billing/2026-12-06-initial-draft.md` (new)
- `.ai/runs/2026-12-06-issue-1212-facility-renters-spec.md` (this log)

## Commands and results

- `yarn spec-questions:check`, `yarn spec-changelogs:check`, `yarn glossary:check`: pass.
- `yarn verify`: see the PR body for the final result.

## Open problems / next steps

- The owner answers Q-SR01…Q-SR12 (or accepts the defaults) and approves the migrations (Q-SR10); then the spec moves to `Ready for implementation` and phases 1 and 2 get their stories.
- Brief Q18/Q04 (pilot club and its facility rules) stay open as data.
