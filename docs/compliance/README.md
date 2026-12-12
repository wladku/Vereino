# Compliance pack

The documents a club needs before the first real person is entered (engineering standards S9.7, ENG-09, phase E5).
Each document is a **draft until the product owner approves and dates it** in its status line (ENG-TEST-14); the
club, as controller, adopts the records of processing, the DPIA and the data-subject procedure as its own.

| Document | S9.7 item | Status |
|---|---|---|
| [`ropa.md`](ropa.md) | records of processing (art. 30) | draft |
| [`dpia.md`](dpia.md) | DPIA (art. 35) | draft |
| [`processors.md`](processors.md) | processor and recipient register | draft |
| [`breach-register.md`](breach-register.md) | breach register (art. 33(5)) | draft, empty |
| [`retention.md`](retention.md) | retention schedule (S9.5) | draft |
| [`data-subject-requests.md`](data-subject-requests.md) | data-subject request procedure | draft |
| [`asvs-checklist.md`](asvs-checklist.md) | OWASP ASVS 5.0 level 2 map (S8.1), per section; per requirement in [`asvs-requirements.md`](asvs-requirements.md) | refreshed 2026-11-25 (#742), awaiting the owner's approval |
| [`key-inventory.md`](key-inventory.md) | key and secret inventory with rotation (ASVS V11.1, open item A-3; #740) | draft |
| [`sec-report-since-2026-11-29.md`](sec-report-since-2026-11-29.md) (and [`.html`](sec-report-since-2026-11-29.html)) | security report over the merges from 2026-11-29 to 2026-12-06 (OWASP, redacted; #1208); earlier reports in `.ai/analysis/` | 2026-12-06, findings filed as #1222 and #1223 |
| [`legal-verification.md`](legal-verification.md) | verified legal claims (S9.10) | awaiting the owner's acceptance |
| privacy notices: the default notice at `/p/<club-slug>/privacy`, text in the `club_core.privacy.*` keys of `packages/app/src/modules/club_core/i18n/{pl,en}.json`, sections in `club_core/lib/privacy-notice.ts` | Polish, English, short version for children; shown while the club has set no privacy-policy address of its own (E19-S03, #469) | draft |

Out of scope here: the data processing agreement between the host and the club. The host is Vereino sp. z o.o.,
which signs it once the company exists; no real club data is processed before that (ENG-Q-03; owner decision on #856,
2026-11-27, B-007). Production runs on an own VPS at cyber_Folks S.A. in Poland (D-047,
[`vps.md`](../ops/vps.md)); Railway holds only today's staging with fictional data.

## Before the pilot data gate

Every document approved and dated, and the open items marked as blocking the pilot data gate closed — in
particular the DPA signed by Vereino sp. z o.o. (P-0), the cyber_Folks data centre in Poland and its processing
agreement (P-1c) and the transfer mechanism of Resend (P-2a).
