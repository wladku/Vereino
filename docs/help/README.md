# Help for the people who run a club

Short, task-based guides for a club that uses Vereino, in English and Polish. They describe only what works in the
current release. The "Start of the club" widget on the administrator's dashboard links here, in the user's language
(#1877; owner decision on #1859: Markdown in `docs/` first, no page in the app).

| Guide | English | Polski |
|---|---|---|
| Index | [en/README.md](en/README.md) | [pl/README.md](pl/README.md) |
| The administrator's first evening | [en/administrator-first-evening.md](en/administrator-first-evening.md) | [pl/administrator-first-evening.md](pl/administrator-first-evening.md) |
| The coach at training | [en/coach-at-training.md](en/coach-at-training.md) | [pl/coach-at-training.md](pl/coach-at-training.md) |
| The guardian's first sign-in | [en/guardian-first-sign-in.md](en/guardian-first-sign-in.md) | [pl/guardian-first-sign-in.md](pl/guardian-first-sign-in.md) |

## Rules for these pages

- Write one page per task a person does, not per module. Keep each page short enough to read on a phone.
- Describe only what works on `main`. When a screen or a button changes, update the page in the same pull request.
- Name buttons and menu items exactly as the app shows them (the texts come from the modules' `i18n/en.json` and
  `i18n/pl.json`). The club can rename "coach" (for example to "instructor"); the guides use the default words.
- Keep both languages in step: a change to an English page changes the Polish page in the same pull request.
- Examples and screenshots use only the example club **KS Victoria** and invented people. Never a real club, person,
  address or e-mail: this repository is public.
- The widget's link points at the language index (`docs/help/<en|pl>/README.md`), so the file names of the guides can
  change without a code change; the index files themselves keep their names
  (`club_core/lib/start-checklist.ts`, `clubHelpHref`).

Operator documents (creating a club, the pilot register) are in [`docs/ops/`](../ops/); the operator's onboarding
runbook is [`docs/ops/clubs.md`](../ops/clubs.md).
