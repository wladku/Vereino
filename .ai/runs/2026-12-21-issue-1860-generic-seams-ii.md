# Run: issue #1860 — E50 generic seams II (D-067): PC-5 to PC-8

- **Goal and trigger:** cezar run (`vereino-issue` workflow, label `cezar`) for #1860. Build the second set of generic
  seams the owner approved on 2026-12-21 for an Enterprise module (D-067, epic #1651). Each seam is documented without
  naming the Enterprise feature.
- **Issue / branch:** #1860, `feat/issue-1860-generic-seams-external-collector`, cezar worktree `76095cab-…`.
- **Spec:** there is no feature spec in this repository (D-067: the feature spec is private). The seams are documented
  in the contracts table of `.ai/specs/2026-11-23-vereino-enterprise-package.md` (changelog file
  `2026-12-21-issue-1860-generic-seams-ii.md`), in `BACKWARD_COMPATIBILITY.md` §4 and in each module's README.

## Steps

1. Duplicate guard (`/api/v1/runs`): only this run for #1860. Claimed #1860 (assignee, `in-progress`, and a `🤖` claim
   comment naming the run).
2. **Ask First: PC-5 needs a core migration.** `payments_payments` had nowhere to store an external collector.
   Neither the issue nor the private spec's AF-7/AF-8 approved a core migration (AF-8 covers only the module's own
   tables, and #1781 had its core column approved separately). The run asked on the issue and in the cockpit. The owner
   answered in the cockpit: continue autonomously with reasonable assumptions. So the recommended option was built and
   recorded on the issue: four nullable columns, one index, no backfill.
3. **PC-8 delegated** to a cezar child task (`9037926e`, scope `communication` only, disjoint from the rest). It was
   merged after review (see step 7).
4. **PC-7** (`groups`): `groups.activeParticipantNames` (`services/active-participant-names.ts`). The participant rule
   in `lib/participant-counts.ts` gained `activeParticipantIdsByGroup` and `participantNamesByGroup`. Names come from
   `people.personDirectory.findPersons`. Anonymised or unknown persons are left out, and names are sorted by surname,
   then first name (Polish collation). The counts read (PC-2) now shares the membership load
   (`loadActiveParticipantIds`), and its output is unchanged.
5. **PC-5** (`payments`): `payments.externalCollections.record` (`services/external-collections.ts`).
   - It parses `externalCollectionSchema` and reads the club day before the transaction (#549).
   - In its own transaction it locks the charge row (`FOR UPDATE`). It refuses through
     `lib/external-collections.ts#externalCollectionRefusal`: unknown or rental charges get 422
     `cash_charges_invalid`, then the `cashRefusal` rules for one charge.
   - Cash takes the next `KP` number under the club's numbering lock.
   - It writes the payment with the collector fields, no `collected_by_person_id` and no `recorded_by_person_id`,
     settles the charge, and emits `payments.payment.recorded` after commit.
   - Migration `Migration20261221182809_payments` adds `collector_type`, `collector_id`, `collector_label` (encrypted,
     `encryption.ts`) and `origin`, plus the index `payments_payments_org_external_collector_idx`. It was generated
     offline and never applied to any database. The pre-deploy `sync-maps --all --reencrypt` adds the encrypted field
     to existing tenants (lesson `new-encryption-map-reaches-existing-tenants-at-deploy`).
   - `payments.payments.reverse` copies the collector fields onto the reversing entry. The label is read decrypted on a
     read-only fork.
6. **PC-6** (`payments`): `payments.chargesOfGroups.chargesOfGroups` (`services/charges-of-groups.ts`) lists the fee
   charges of the groups' fees with status open, partially paid or paid and a due date in the period. It adds names
   from the person directory and, for a paid charge, the settling payment (latest live payment, `settlingPayment`).
   The charge's encrypted description is never read; the fee name is shown.
7. PC-8 merge: see "PC-8" below.
8. Docs: the READMEs of `groups`, `payments` and `communication`, BC §4, the Enterprise package spec table, and its
   changelog file.

## Decisions

- PC-5 runs in its own transaction instead of joining the caller's. That keeps the lock-then-refuse rules and the
  post-commit event in one place. The calling module records its own link (for example to a statement) after the call,
  and writes its own audit entry.
- PC-5 sets no `collected_by_person_id`: no club person holds the money, so the core cash custody and handovers do not
  list it. The collector module accounts for it.
- PC-5 gives a `KP` number to cash only. A transfer is documented by the transfer itself.
- The issue asks for "unit tests including concurrency". The pure rules are unit-tested at 100 %, including the
  sequential consequence of the row lock (the second call sees `paid` and answers 409, and a checkout after a
  collection answers `charge_not_open`). The real race runs against PostgreSQL in the integration test `ISSUE-1860`
  through a probe process (`_fixtures/collector-seams-probe`), because the seams have no route.
- Racing the online checkout: the capture is a webhook, so its booking is asynchronous. The test asserts the invariant
  "paid once": either the collection wins the lock and the late capture becomes an overpayment "to refund" (the
  existing Q-049 rule), or the capture wins and the collection answers 409 `charge_already_paid`. `checkout.create`
  on a collected charge answers 409 `charge_not_open`.
- PC-6 returns `dueDate` and `collectorType` in addition to the fields the issue names. Both are additive and needed to
  tell "paid at the collector" from "paid online".

## Files changed

See the PR diff; summary: `groups/{di.ts,README.md,lib/participant-counts.ts,lib/__tests__/participant-counts.test.ts,services/active-participant-counts.ts,services/active-participant-names.ts}`,
`payments/{di.ts,README.md,encryption.ts,data/entities.ts,data/validators.ts,commands/ledger.ts,lib/external-collections.ts,lib/__tests__/external-collections.test.ts,services/external-collections.ts,services/charges-of-groups.ts,migrations/*}`,
`communication/**` (PC-8), `packages/app/.ai/qa/tests/{_fixtures/payments.ts,_fixtures/collector-seams-probe/probe.mjs,payments/ISSUE-1860-collector-seams.spec.ts}`,
`BACKWARD_COMPATIBILITY.md`, `.ai/specs/2026-11-23-vereino-enterprise-package.md` and its changelog file.

## Commands and results

- `yarn db:generate` (offline): only `payments` changed (the migration above).
- `npx jest …external-collections… …participant-counts… --coverage`: 18 passed, 100 % for both files.
- `yarn generate` ok; `yarn typecheck` exit 0.
- `yarn test:integration:vereino --filter ISSUE-1860` (payments spec only, before the PC-8 merge): 1 passed (2.1m).
- `yarn verify` before the merge: the first run failed at `lint` with 2 errors in the new test files:
  `no-confusing-void-expression` in the probe runner of `_fixtures/payments.ts`, and
  `no-unnecessary-type-assertion` in the spec. After the fix, `yarn verify --from typecheck:qa` passed every step.
- After merging PC-8:
  - `yarn verify`: all 28 steps passed.
  - `yarn test:integration:vereino --filter ISSUE-1860` (both specs, payments and communication): 2 passed (1.9m).
  - `yarn guard`: no blocking findings.

## PC-8

- Built by the child task `9037926e` on `feat/issue-1860-thread-scope-seam` (commits `9b1b68c76`, `fd0e38b6f`, about
  $70.73) and merged with `--no-ff` after review.
- Provider: `ThreadScopeProvider { type, participants, access, sectionSnapshot }`, registered with
  `registerThreadScope` or under `communication.threadScope.<type>`; rules in `lib/thread-scopes.ts`. It fails closed:
  only a literal `true` grants, posting needs reading, invalid participant ids are dropped, unknown reasons are
  ignored, persons the club's contact lookup does not find are neither stored nor reached, and an unregistered scope
  answers 403 `scope_denied`.
- New command `communication.threads.create_in_scope` (`replayable: false`). Reply, revise, delete and mark-read on a
  module scope's thread take the caller's own person plus the provider's access. Mark-case keeps the built-in rule plus
  provider read.
- Built-in lists, the unread count and All clubs list only built-in scope types.
- Route metadata: `GET`/`POST /threads`, `GET /threads/{id}`, `POST …/replies`, `POST …/read`,
  `PATCH`/`DELETE …/messages/{messageId}` and `GET …/deliveries` now declare `requireAuth` only. The feature check moved
  into the handler (`api/shared.ts`: `builtInFeatureRefusal`, `threadFeatureRefusal`) with the platform guard's 403
  body, before any 400, for every thread but a module scope's. Reviewed by the coordinator: the scope-type lookup is
  narrowed to the viewer's trusted scope, and an unknown, malformed or foreign id gets the built-in check.
- Child evidence: jest `communication` 114 passed, lib 100 %. Integration (one id per run): `ISSUE-1860` (its
  in-process probe `communication/thread-scope-probe`), TEST-M05…M10, M12, M13, E06-S20, E06-S21, TEST-A18, ISSUE-1665,
  TEST-N15 and ISSUE-628 passed. `yarn verify` passed 28 steps.
- Open, from the child: the `/club` and backend thread pages are not adapted to module scopes (no scope label;
  `useCanPost` reads the features), so a consumer needs its own UI. A provider must leave out former persons itself.
  Module scope threads are not counted in the unread tile, by design.

## Open problems / next steps

- PC-8 has no UI for module scopes in the core pages (see PC-8 above). A consumer brings its own.
- The private package's own tests will exercise the real consumers.
- An empty commit `ddf9aeba9` slipped into the branch history. It is harmless, because the PR is squash-merged.
