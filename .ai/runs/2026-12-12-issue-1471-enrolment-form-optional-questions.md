# Run: #1471 — optional modules add questions to the section sign-up form

- **Trigger:** cezar task `b6df9d41` (workflow `vereino-issue`, skill `om-auto-fix-issue`), issue labelled `cezar` by the owner.
- **Issue / spec:** #1471 (feature, priority-medium, risk-medium), opened by the owner; Ask First (new extension point in `enrolment`) approved on the issue (2026-12-11, and "approved as specified, additive, optional DI, no migration" on 2026-12-12). Covering spec reused and extended: `.ai/specs/implemented/2026-11-25-vereino-section-sign-up-form.md` (phase 5, DD-J17, BR-J7).
- **Branch:** `feat/issue-1471-enrolment-form-optional-questions`.

## Steps

1. Duplicate guard: no other queued or running run for #1471. Owner issue, no open PR, no claim. Claimed it (assignee, `in-progress`, `🤖` claim comment naming this run, worktree and branch).
2. Feature route. The FR triage found no existing extension point in `enrolment` (fixed BR-J1 fields). The covering spec is the sign-up form spec, so the run extends it instead of writing a new one (the issue already holds the approved design).
3. Pure rules in `enrolment/lib/questions.ts`: the token prefix and module discovery, the question schema (`yes_no`, `single_choice` with 2–12 choices, `short_text` ≤ 200; at most 8 per module and 24 overall, an oversize block dropped whole), the answer check naming `questions.<module>.<key>` (`required`/`invalid`), the bounded `questions` body schema, the review answer schema and the spot id. Unit tests at 100 %.
4. `enrolment/services/questions.ts`: the contract `EnrolmentQuestionsContributor` (`questions`, `store`, optional `answers`, `clear`), discovery through `container.registrations` in module-id order (as `people` does since #1409/#1410), listing and review reads that leave out a failing or invalid contributor (resolved inside the guard), and `store`/`clear` that propagate failures so the transaction rolls back.
5. Wiring: `publicForm` adds `questions` only when not empty (labelled in `?locale=`, else the club's language); the submit command lists the questions again in the narrowed scope, checks the answers before any write (422 `application_field_invalid` with every field) and calls `store` inside the transaction of a new row (a repeated application, BR-J3, stores nothing). `anonymiseApplications` (daily job, departure erasure, applicant CLI) and the new `deleteApplications` (unconfirmed after 24 h, applicant CLI) call `clear` in the same transaction; the departure contributor became a container factory for this. The detail read returns `questionAnswers`; the review view renders the spot `vereino:enrolment:application:questions` before the history with `{ application, answers }`.
6. Public form (P-J2): the questions close step 2 under "A few more questions" (radios for Yes/No and a choice, one line with a counter for a text, the required mark on required ones); the step check uses the server's `checkAnswers`; a 422 naming an answer returns the reader to step 2 with the message at the question. The form read carries `?locale=` (the query key includes it).
7. Tests: a probe process `_fixtures/enrolment-questions-probe` (fixture module `qa_questions` plus a throwing `qa_broken`) calls the real form, submit and detail routes and the module's daily CLI in-process; a browser test intercepts the form read (`page.route`) to show the block and the submit to answer one 422.
8. Spec (DD-J17, BR-J7, P-J2/M-J3 notes, Ask First row, ISSUE-1471 coverage row, phase 5), changelog file, `BACKWARD_COMPATIBILITY.md` §4 entry, module README, lesson `optional-response-block-tested-by-route-interception`.

## Decisions

- **Answers on the review page only through the spot.** The issue asks for a spot for the module's own read-only panel. The core reads the answers through the contributor's optional `answers` inside the existing detail read and puts them in the spot context. No new route, so the detail's section check (BR-J5) and its existing isolation probe (`inventory/enrolment.json`, `/api/enrolment/applications/[id]`) cover the data path.
- **Questions at the end of step 2**, after the core fields of that step (the group, the trial wish, experience and note). The example in the issue (what the child can already do, to help pick a group) belongs there rather than after the consents of step 3.
- **Locale:** labels follow `?locale=` of the form read (the browser's language) and the applicant's `locale` on submit, falling back to the club's language through the existing `applicantLocale`.
- **A failing contributor:** listing and review reads leave it out and log a warning (module id and error name only). `store` and `clear` propagate failures: answers must never outlive, or go missing from, their application.
- **No migration, no new route, no new module.** As approved on the issue.

## Commands and results

- `yarn generate` ok; `yarn typecheck` ok; `npx eslint` on the changed files: no findings.
- `npx jest src/modules/enrolment/lib/__tests__/questions.test.ts --coverage`: 9 passed, `questions.ts` 100 % statements, branches, functions and lines.
- `yarn test:integration:vereino --filter ISSUE-1471`, first run: 2 failed. (1) `expect(call.locale).toBe('pl')` received `en`: the assertion was wrong, because the submits list the questions again in the applicant's `en`. Fixed the assertion to the exact call sequence. (2) axe `aria-allowed-attr` (critical, 2 nodes) on step 2: `aria-required` on a plain `<fieldset>`. Fixed with `role="radiogroup"`.
- Second run: 2 passed (1.8m).
- `yarn verify`: all 27 steps passed.
- Final runs on the committed code: `--filter ISSUE-1471` 2 passed (1.7m); `--filter TEST-J02` (public form, unchanged without contributors) 1 passed (1.7m); `--filter TEST-J11` (retention and erasure, now through `deleteApplications`/`anonymiseApplications` with `clear`) 2 passed (2.1m).
- `yarn guard`: no blocking findings.

## Open problems

- None known.

## Next steps

- Review and merge by the train. An optional module that wants questions registers `enrolment.questions.<its id>` and a widget on `vereino:enrolment:application:questions`.
