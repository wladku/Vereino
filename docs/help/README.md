# Help for the people who run a club

Short, task-based guides for a club that uses Vereino, in English and Polish. They describe only what works in the
current release. The "Start of the club" widget on the administrator's dashboard links here, in the user's language
(#1877; owner decision on #1859: Markdown in `docs/` first, no page in the app). The **Help** section of the member
profile (`/club/profile`, #2051) links the guide for the reader's role and the index, in the reader's language.

| Guide | English | Polski |
|---|---|---|
| Index | [en/README.md](en/README.md) | [pl/README.md](pl/README.md) |
| The administrator's first evening | [en/administrator-first-evening.md](en/administrator-first-evening.md) | [pl/administrator-first-evening.md](pl/administrator-first-evening.md) |
| The coach at training | [en/coach-at-training.md](en/coach-at-training.md) | [pl/coach-at-training.md](pl/coach-at-training.md) |
| The guardian's first sign-in | [en/guardian-first-sign-in.md](en/guardian-first-sign-in.md) | [pl/guardian-first-sign-in.md](pl/guardian-first-sign-in.md) |
| If you train yourself | [en/training-yourself.md](en/training-yourself.md) | [pl/training-yourself.md](pl/training-yourself.md) |
| The treasurer's first month | [en/treasurer-first-month.md](en/treasurer-first-month.md) | [pl/treasurer-first-month.md](pl/treasurer-first-month.md) |
| The coordinator's launch week | [en/coordinator-launch-week.md](en/coordinator-launch-week.md) | [pl/coordinator-launch-week.md](pl/coordinator-launch-week.md) |

## Rules for these pages

- Write one page per task a person does, not per module. Keep each page short enough to read on a phone.
- Describe only what works on `main`. When a screen or a button changes, update the page in the same pull request.
- Name buttons and menu items exactly as the app shows them (the texts come from the modules' `i18n/en.json` and
  `i18n/pl.json`). The club can rename "coach" (for example to "instructor"); the guides use the default words.
- Keep both languages in step: a change to an English page changes the Polish page in the same pull request.
- Examples and screenshots use only the example club **KS Victoria** and invented people. Never a real club, person,
  address or e-mail: this repository is public.
- The widget's link points at the language index (`docs/help/<en|pl>/README.md`); the index files keep their names.
  The profile's **Help** links a guide by its file name, one guide per role (and one for a member who trains themselves), the same name in both languages:
  renaming a guide changes `CLUB_HELP_GUIDES` in `packages/core/src/club-help.ts` in the same pull request (its unit
  test fails on a guide missing in either language).

Operator documents (creating a club, the pilot register) are in [`docs/ops/`](../ops/); the operator's onboarding
runbook is [`docs/ops/clubs.md`](../ops/clubs.md).
