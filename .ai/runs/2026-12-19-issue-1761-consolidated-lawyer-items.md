# Run — consolidated lawyer items (#1761, E55-S01)

- **Goal and trigger:** cezar task `4836e91e-b0a3-4894-ac40-e1daabceb890` (workflow `vereino-issue`), skill `om-auto-fix-issue` with the repo override, asked to work on #1761: move every open lawyer item into `docs/compliance/legal-verification.md` § *Items for the lawyer*, with its source and the release it blocks, grouped by what blocks the first production club and what blocks only a later release.
- **Spec / issue / branch:** gap analysis `.ai/analysis/2026-12-19-gap-analysis.md` P2; epic E55 #1758; #1761; `docs/issue-1761-consolidated-lawyer-items`.

## Steps

1. Duplicate guard: one other run for #1761 (`e27ee35d…`, queued, created 21:07Z), later than this run (20:56Z); this run proceeds.
2. Claimed #1761 (assignee, `in-progress`, `🤖` claim comment naming the run, worktree and branch).
3. Read the five rows already in the table and the P2 list of the gap analysis.
4. Read each listed item in its source: Q-O03, Q-O06 (training outlines spec); Q-GP11, Q-GP12 (Google Play spec); L-CS01…L-CS03 (coach substitutions spec); Q-ST13 (attendance statistics spec); L-EX1…L-EX4 (exercise library spec); Q-LF04 (parent lifts spec, the E32 notice); Q-PR09 (pilot register spec) with P-0 of `processors.md` (the processing agreement); Q-PD01, Q-PD02, Q-PD11, Q-PD14 (participation declarations spec, D-066); D-035, the enterprise package spec and `docs/partners/` (E23 CLA, EULA, partner agreement); the social sign-in spec (privacy notice naming Google and Facebook); Q-CR05, Q-CR12 (operator CRM spec); E53 from the gap analysis P1 (#1756, #1759).
5. Re-checked every spec and `docs/` for lawyer items not on the P2 list (`grep -i lawyer`, then each id's question row). Added: Q-WP08 (web push), Q-VD04 (volunteer duties), Q-AN05 and Q-AN06 (absence and injury notices), D-063 C7–C9 (the core's licence), Q-G03, Q-G06, Q-G10 (grant settlement, spec in Draft). Checked and not added: Q-I04 and Q-I07 (already inside OA-I1), Q-OA06 (the attachments spec records that no lawyer item is added), every other id found near "lawyer" (decided by default, not a lawyer question).
6. Rewrote the section: intro naming it the one list, a re-check date, two sub-tables. The five existing rows stay verbatim in the first table.

## Decisions

- **Grouping.** "Blocks the first production club" holds the issue's named items (processing agreement and lapse rule, image consent, medical date, privacy notice, applicants, open events, declarations) plus the club features whose production switch waits for the lawyer (guardian account, web push, E53 invitations, absence notices, lifts, duties, substitutions, the fading flag): a first club uses them from day one. "Blocks only a later release" holds Play, the public outline and exercise library, the CRM, Enterprise contracts, the core's licence and grant settlement (spec still Draft).
- **Ids.** Items without a question id use the id of their decision or epic (D-027 for the social sign-in notice, E53, E23, D-063 C7–C9, P-0 for the processing agreement).
- **No new decision.** Every row states the spec's working default as written; nothing is decided or changed. No cover letter (the owner prepares it privately).
- The CRM's `ropa.md` activity O1 is not yet in `ropa.md` (phase 3 of the CRM spec adds it); the row says so instead of linking a missing anchor.

## Files changed

- `docs/compliance/legal-verification.md` — § *Items for the lawyer*.
- `.ai/runs/2026-12-19-issue-1761-consolidated-lawyer-items.md` — this log.

## Commands and results

- Duplicate guard: `curl …/api/v1/runs` — see step 1.
- `yarn verify`: all 28 steps passed (exit 0). `yarn guard`: no blocking findings.

## Open problems / next steps

- None for agents. The owner takes the table to the lawyer; each answer is recorded in its spec and the row is removed here.
