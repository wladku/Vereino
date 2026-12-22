---
number: D-063
date: 2026-12-11
owner: Władek Kuć
source: the owner's conversation with Claude Code on 2026-12-11 ("opcja B i rób zgodnie z propozycją"), after asking whether someone could host Vereino the way he does and take away his income
status: confirmed (direction: a source-available core that forbids a competing hosted service; the operator's tools and cross-club reporting in the private repository; what stays in the core) / confirmed 2026-12-22 (FSL-1.1-ALv2, switched before the lawyer's answer) / open (the lawyer's confirmation of the licence, its Polish text, the CLA, the move plan)
supersedes: D-035 point 1 (AGPL-3.0-only core). D-035 points 2–6 stay.
---
# D-063 A source-available core that forbids competing hosting, and the operator's tools in the private repository

## Context

- D-035 moved the core from MIT to AGPL-3.0-only. Under the AGPL anyone may run Vereino as a paid hosted service for clubs, which competes with Vereino Cloud (D-034). They only have to publish their changes and must not use the name (D-035 point 5). Competing hosting is ordinary use of the AGPL, not a breach.
- The owner's concern (2026-12-11): someone sets up hosting the way he does and takes away his ability to earn from Vereino.
- The public repository also holds the operator's own tools for running the multi-club service:
  - the pilot register (D-048, module `pilot_register`);
  - usage statistics (D-060, E45; phase 1 merged in #1399);
  - the operator CRM spec (D-062, E46).

  A fork gets these with the app.
- The owner is the only author of the code. Every commit is his, plus a dependency bot. He can license future versions on new terms without anyone's consent. Code that is already public stays available under the licence it was published with, and that cannot be withdrawn.
- Release 0.1.0 (#732) is not published yet.

## Decision

1. **The core becomes source-available, and a competing hosted service is not allowed.**
   - The core leaves AGPL-3.0-only. It moves to a licence that allows everything except offering Vereino, or a substantially similar product, as a competing service.
   - **Working choice: the Functional Source License (FSL-1.1).** Each version converts to Apache-2.0 two years after its release.
   - The alternative is a licence of the "sustainable use" kind (as n8n uses). The lawyer confirms the exact licence, its Polish text and the conversion licence (Apache-2.0 or MIT).
   - Still allowed: a club running Vereino for itself, reading, changing and testing the code, contributing, and teaching.
   - Implementation partners work under an agreement with Vereino (D-035 point 6), and the agreement grants them the commercial use.
   - Until the lawyer answers, the repository keeps its current `LICENSE`. The change lands in one PR (the `LICENSE` file, `package.json` licence fields, the README, the licence checks and the public site's wording), and before 0.1.0 if possible.
   - Update 2026-12-22: the owner decided not to wait for the lawyer and to switch to **FSL-1.1-ALv2** now.
     - Why now: everything merged under the AGPL stays available under it for good, and 0.1.0 is not released yet.
     - The new licence applies to every version from the merge of the licence PR.
     - Questions C7–C9 stay open. If the lawyer advises another licence, it applies to later versions; versions published under FSL-1.1-ALv2 keep it, with their conversion to Apache-2.0.
     - The licensor is the owner in person until the rights to the code pass to the company; `LICENSE` and `NOTICE` then name the company.
2. **The operator's tools and cross-club reporting go to the private repository** `wladku/vereino-enterprise`.
   - What moves:
     - the pilot register (D-048);
     - usage statistics (D-060, E45);
     - the operator CRM set-up (D-062, E46);
     - the billing basis;
     - any later cross-club report, comparison or analytics;
     - the municipality and federation views (D-035 point 2).
   - They form an **operator** group in the private package. It is always on in Vereino's own cloud build and needs no per-club licence key. Per-club Enterprise modules keep the licence key (Enterprise spec DD-E04 to DD-E07).
   - Their specs move with them. The public repository keeps only what the public build needs:
     - the module ids in the `modules.ts` switch block;
     - generic public services that name no operator or Enterprise feature, for example a module's own aggregate counts.
   - Grant settlement (D-056, E41) is Enterprise already. Its detailed spec also moves to the private repository.
   - Update 2026-12-13: the operator tool group is switched on by one licence key issued for the operator tenant.
3. **What stays in the core** (the Enterprise spec's boundary rule DD-E09 is unchanged):
   - everything a small club needs to run;
   - multi-club for families and staff: one guardian in several clubs (E39), staff across clubs (D-054), the "All clubs" agenda and club subdomains;
   - the many-clubs-on-one-instance architecture itself (D-034);
   - every legal duty and the reports a club must produce itself: GDPR export, anonymisation, financial records and their export, the coach units report, the SZSP copy view (D-050) and the club administrator's dashboard (#820).
4. **Work on hold until the move is planned.**
   - #1428, #1429 (E45 phases 2 and 3) and #1361 (grant settlement owner answers) carry `do-not-merge`. Their content goes to the private repository instead.
   - Operator code already on the public `main` is removed from it once the private modules are in place. It stays in the public history under the licence it was published with.
   - The move needs #853 (signing key pair and staging overlay image) and the agent's access to the private repository.
5. **Wording.**
   - After the change, nobody calls the core "open source". The terms to use are "kod źródłowy dostępny publicznie" / "source-available".
   - The public site, the README and partner material (for example Open Mercato's project page) are updated in the licence PR.

## Consequences

- A competing hosted Vereino needs the owner's agreement. Forks for a club's own use and contributions stay possible.
- The core is no longer OSI open source.
  - Some contributors and clubs value that label, and the public site must stop using it.
  - Open Mercato's MIT licence allows building a product on it under any licence.
- Earlier public code (MIT before D-035, AGPL-3.0-only until the licence PR) stays usable under those terms. The protection covers what comes next.
- Whether code written with AI agents is protected by copyright, and so how far any licence binds, is an open question for the lawyer. It is already on the list as C2.
- The CLA (D-035 point 3, #648) is still needed before the first outside contribution, so that the owner can keep licensing on these terms.

## Open questions (lawyer list, section C)

- C7 (confirmation after the switch of 2026-12-22): FSL-1.1 or a "sustainable use" licence, the conversion licence and period, and a Polish text or translation.
- C8: what a club, a partner and a hobby host may do. Can a club host Vereino for a few neighbouring clubs?
- C9: what to do on a breach, and what the date of the change means for code already public.
