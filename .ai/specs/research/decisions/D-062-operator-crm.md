---
number: D-062
date: 2026-12-10
owner: Władek Kuć
source: the owner's conversation with Claude Code on 2026-12-10, accepted with "przygotuj proszę", recorded on epic E46 (#1417) and its spec story #1418
status: confirmed (reuse of the upstream `customers` module, operator only, the company ↔ club ↔ register link, the pilot as a deal, invoicing outside, personal data with Vereino as controller) / open (pipeline stages, retention periods, the import format, enabling the module and its migrations: settled on the E46 spec PR)
supersedes: none; extends D-048 (the pilot register) and D-060 (usage statistics) with a CRM next to them
---
# D-062 The operator gets a CRM for clubs and pilots, built on the Open Mercato `customers` module

## Context

- The operator talks to many clubs and schools. Each one moves through first contact, a demo, a pilot, a contract, a refusal or silence.
- Contacts, meeting notes, e-mails and follow-ups live in files outside the app, apart from the pilot register (D-048, E34) and the usage statistics (D-060, E45).
- The operator wants one place per club:
  - who the people are;
  - what was agreed;
  - what comes next;
  - how the club uses Vereino;
  - on what basis it will be billed.
- Open Mercato already ships a CRM: the `@open-mercato/core` module `customers`. It has companies, people and their roles, deals with pipelines and stages, activities, interactions, comments, labels, tags and Polish translations. Vereino does not enable it today.
- The operator must not read a club's personal data (D-034, D-048 §5, D-060). The register and the statistics prove the pattern: the operator works in a scope outside every club, with a dedicated `operator` role (pilot register spec DD-PR01, DD-PR10).

## Decision

1. **Reuse, do not build.**
   - The CRM is the upstream `customers` module, enabled and configured.
   - It is not a new Vereino module. Vereino adds only the links and the operator-specific setup.
2. **Operator only.**
   - The CRM works in the operator scope (DD-PR01) for the dedicated `operator` role (DD-PR10).
   - No club role gets any `customers.*` feature.
   - A club administrator never sees a CRM menu, page, search result or widget, on any club.
3. **One club, one place.**
   - A CRM company can be linked to a Vereino club (tenant) and to its pilot register row.
   - The company page shows the register status and the usage statistics next to the contact history.
   - Only what the register and D-060 already allow crosses from a club: status, dates and counts.
   - No club personal data enters the CRM from the app.
4. **The pilot is a deal.**
   - The pipeline follows the operator's process, for example: interested, demo, pilot, deciding, paid; lost or refused and silent as closing stages.
   - The stage names and defaults belong to the spec.
5. **Invoicing stays outside.**
   - Vereino prepares the invoice data from the register: who, which month, which tier.
   - Issuing invoices and KSeF go through an external invoicing tool.
   - The upstream `sales` module (quotes, orders, invoices) is not part of the first version. Whether it is ever used is an open question.
6. **Personal data.**
   - The CRM holds data of club contacts for which Vereino (the operator) is the controller, not the clubs.
   - Retention, the record of processing and an erasure path are part of the spec.
   - Legal confirmation joins the lawyer list.

## Proposed first version (the owner may change it on the spec PR)

- `customers` enabled, its features granted only to `operator`, menus and search hidden from every club role, with tests that prove it on a multi-club instance (D-034).
- The company ↔ club ↔ register row link, with the register status and the D-060 summary on the company page.
- One pipeline with the operator's stages, a next-step date and an e-mail reminder for overdue next steps.
- A one-off import of existing notes (companies, people, meetings, pilot and refusal history) from a simple file format. No club names or people go into the repository; test data is fictional.
- A monthly invoice-data list (club, month, tier, active players) for the external invoicing tool. No amounts are invented in the app before prices are confirmed for that club.

## Why

- The upstream module already has the entities, pages, translations, search and audit a small CRM needs. Building one would duplicate it and add a module to secure and maintain.
- The register says when a pilot ends, and the statistics say whether the club uses Vereino. Neither says who was spoken to, what was promised and what happens next. That history now sits in loose files that nobody else can continue.
- The operator scope and the `operator` role already keep the register away from every club. The CRM inherits the same isolation instead of inventing its own.
- Invoicing waits for the company and an accountant's choice of a KSeF tool (D-048 §6). Preparing the data, not the invoice, keeps one record of who pays without committing to a tool.
- Club contacts are people the operator talks to on its own behalf. Vereino, not the club, decides why and how long their data is kept, so Vereino is their controller and must say so.

## Settled in the E46 spec

What the upstream module brings and what Vereino enables, hides or configures; the way club roles are kept away from `customers.*`; the link fields; the pipeline stages; the next-step reminder; the import format; the invoice-data list; retention and erasure: `.ai/specs/2026-12-10-vereino-operator-crm.md`.

## Applied in

- The product brief: row D62, the operator in Target group and stakeholders, and Scope.
- Epic E46 (#1417) and its spec story #1418: `.ai/specs/2026-12-10-vereino-operator-crm.md`.

**To change:** a superseding record approved by the owner.

**Revisit:** when the Vereino company is founded and invoicing starts, or when a second operator account is needed.
