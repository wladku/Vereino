# Run — issue #1441: name the absence categories as health data (privacy page, compliance package)

- **Trigger:** Cezar run `1636779f-c41c-4ca4-b1b0-9b58387531e5`, label `cezar` on #1441 (owner-filed), skill `om-auto-fix-issue`.
- **Issue:** #1441 — refs D-059, #1358, PR #1431 (absence notices phase 2).
- **Spec:** `.ai/specs/implemented/2026-12-09-vereino-absence-and-injury-notices.md` (read only; DD-AN05, DD-AN06, REQ-AN12, Q-AN05, Q-AN06). Not changed.
- **Branch:** `docs/issue-1441-privacy-health-absence-categories`.
- **Route:** `direct` (docs and catalog texts only; no contract, schema or migration).

## Steps

1. Duplicate guard: no other run for #1441. Claimed the issue (assignee, `in-progress`, `🤖` claim comment).
2. Read the spec and the phase 1 code (`activities_absence_notices`, `encryption.ts`, `departure-contribution.ts`) to cite tables, readers and deletion paths accurately.
3. `club_core.privacy.data.note1` (en, pl): replaced "the only health information" with two places — the consented medical certificate date (wording kept) and the absence category "injury"/"illness" with its note: who sees the category (coach of covered sessions, section coordinator), who may read the note (they and the club administrator, reads logged), that others see neither, that the note must never contain a diagnosis, and the 30-day deletion. No legal basis is claimed for the categories (Q-AN05 open). No new key, so the page key list and its unit test stay as they are.
4. `docs/compliance/ropa.md`: new activity **A23 Absence notices** (basis ⚠ Q-AN05, data categories by table, recipients, retention R31); the art. 9 paragraph now names both places; processor record "A1–A23". Also corrected A22's retention reference (R29 → R30, the account links row).
5. `docs/compliance/retention.md`: new **R31** — category, note and withdrawal reason cleared 30 days after the notice ends (Q-AN06), enforced by the phase 2 job `activities:absence-notices-daily` (PR #1431; gap until it lands), erasure and club deletion.
6. `docs/compliance/dpia.md`: description and lawful-basis row mention the categories; new risk **D-18** (health data in absence notices) and measure **DP-7** (lawyer: basis, information text, period).

## Decisions

- New ids A23, R31, D-18, DP-7 appended (next free ones; no open PR edits these files except processors.md in #1097) rather than renumbering anything "next to D-8"; D-18 cites the same art. 9 concern.
- The retention job lives in the still-open PR #1431, so R31 marks a gap until it lands instead of claiming enforcement.
- Recipients exclude Resend: coaches are notified in the app and by push only (DD-AN08).

## Commands and results

- `yarn workspace @vereino/app jest src/modules/club_core/lib/__tests__/privacy-notice.test.ts --coverage=false` — 7 passed.
- `yarn verify` — every step up to `test` passed; `test` failed once in an unrelated suite: `src/modules/web_push/lib/__tests__/config.test.ts` ("checks the VAPID pair shape": `Expected: true Received: false`; the generated random private key had 42 characters, a flaky key generation, not touched by this change). `yarn verify --from test` then passed: test, test:scripts, build — all green.

## Open problems / next steps

- Lawyer answers on Q-AN05 and Q-AN06 (DP-7); then the privacy text may name the basis.
- Merge before or with the phase 2 production enablement (#1431).
