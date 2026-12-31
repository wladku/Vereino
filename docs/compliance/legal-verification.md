# Legal claims checked against primary texts

The design of Vereino's consents, retention and DPIA rests on five legal statements that the engineering research
marked unverified (research C, Appendix B: B1, B2, B3, B10, B12 —
`.ai/specs/research/engineering-standards/c-domain-concerns.md`). Engineering standards S9.10 requires them to be
verified before the pilot. The product owner decided (ENG-Q-06, 2026-11-20, epic #461) that agents verify them from
primary texts with citations and that the owner accepts the result; no lawyer's opinion for now.

This document is that verification (E19-S01, #467). It is not legal advice.

## How to read it

- **Primary source** means the official text: the act or its consolidated text (*tekst jednolity*) as published in
  Dziennik Ustaw or Monitor Polski, the Official Journal of the EU, or the payment provider's own documentation.
  Secondary articles were used only to find the source and are not cited as evidence.
- **Read on** is the day the text was read. Polish acts were read from the Sejm ELI service (`api.sejm.gov.pl/eli`),
  which serves the same files as ISAP (`isap.sejm.gov.pl`, whose pages ask for human verification). EU texts were read
  from the Publications Office (`publications.europa.eu`), which serves the same documents as EUR-Lex.
- **Conclusion** is one of: **confirmed** (the primary text says what the claim says), **corrected** (the primary text
  says something different; the correct statement is given), **could not verify** (no primary text was read; what is
  missing is named). Nothing is marked confirmed on the strength of a secondary source.
- Quotes are short excerpts in the source language. Polish legal names stay in Polish; explanations are in English.

## Summary

| # | Claim (research C) | Conclusion | Changes a Vereino default? |
|---|---|---|---|
| B1 | Poland did not lower the GDPR art. 8 age of digital consent below 16 | **confirmed** | no — the 16-year default of S9.3 and `own_account_min_age` stays |
| B2 | The UODO DPIA list names children ("osoby wymagające szczególnej opieki") and the "at least two criteria" rule | **corrected** — the two-criteria rule is in the UODO list; children are a criterion of the WP29/EDPB guidelines WP 248 rev.01, not of the UODO list | no — a DPIA is still required; the DPIA (E19-S02, #468) cites the right source |
| B3 | Accounting Act art. 74: 5 years for vouchers from the year after the financial year; 6-year default covers the tax limitation period | **corrected** in one detail — 5 years after the financial year is confirmed and the 6-year default is confirmed; vouchers of loans, contracts and claims pursued in proceedings run from the year after the matter is finally settled | no change to `accounting_retention_years`; one new requirement for the retention sweep (#475) |
| B10 | The cookie rules are in PKE arts. 398–400 (Dz.U. 2024 poz. 1221) | **corrected** — the cookie rule and its exemption are in **art. 399**; art. 398 is about unsolicited commercial communication, art. 400 points consent to the data protection rules | no — S9.9 (no banner while only necessary storage is used) holds; cite art. 399 |
| B12 | On Stripe, P24 lists MCC 7941 Sports Clubs/Fields as "restricted", meaning extra information rather than refusal | **confirmed**, with the wording corrected — Stripe asks for extra information "at account creation", and support is "may be", not assured | no — an owner action when the club's Stripe account is set up |

## B1 — The Polish digital-consent age is 16

**Claim.** Poland did not use the option of GDPR art. 8(1) to set a lower age, so the default of 16 applies to
consent-based information society services offered directly to a child.

**Primary sources.**

1. Regulation (EU) 2016/679 (GDPR), art. 8(1), Official Journal L 119, 4.5.2016, p. 1 —
   <http://publications.europa.eu/resource/celex/32016R0679> (same text as
   <https://eur-lex.europa.eu/eli/reg/2016/679/oj>). Read on 2026-11-20.
   > "the processing of the personal data of a child shall be lawful where the child is at least 16 years old"
   >
   > "Member States may provide by law for a lower age for those purposes provided that such lower age is not below
   > 13 years."
2. *Ustawa z dnia 10 maja 2018 r. o ochronie danych osobowych*, consolidated text Dz.U. 2019 poz. 1781 (the latest
   consolidated text listed) — <https://api.sejm.gov.pl/eli/acts/DU/2019/1781/text.html> (ISAP
   <https://isap.sejm.gov.pl/isap.nsf/DocDetails.xsp?id=WDU20190001781>). Read in full on 2026-11-20 (Art. 1–176).
   The act contains no provision on the age in GDPR art. 8: the words "16 lat", "13 lat", "wiek", "dziecko" and "dzieci"
   do not occur; the only "dziecka" is the *Rzecznik Praw Dziecka* in art. 50 ust. 1. The act's own art. 8 is about
   appointing a data protection officer.
3. The three acts that amended it after the consolidated text, read on 2026-11-20 from the ELI PDF texts:
   - *Ustawa z dnia 23 stycznia 2026 r. o zmianie ustawy o krajowym systemie cyberbezpieczeństwa oraz niektórych innych
     ustaw* (Dz.U. 2026 poz. 252) — changes only art. 104 (where administrative fines go);
   - *Ustawa z dnia 27 marca 2026 r. o zarządzaniu danymi* (Dz.U. 2026 poz. 548) — adds art. 34 ust. 2a (UODO's tasks
     under the Data Governance Act);
   - *Ustawa z dnia 3 lipca 2026 r. o systemach sztucznej inteligencji* (Dz.U. 2026 poz. 1003) — adds art. 59a ("Prezes
     Urzędu współpracuje z Komisją Rozwoju i Bezpieczeństwa Sztucznej Inteligencji").

   None of them touches the consent age.

**Conclusion: confirmed.** Polish law sets no lower age, so GDPR art. 8(1) applies as written: 16.

**Limits.** Art. 8 covers only processing based on consent (art. 6(1)(a)) for information society services offered
directly to a child. Vereino's core processing rests on the membership contract with the guardian (S9.2), so art. 8
matters for consent-based options a 13–15-year-old might be asked for directly; those stay with the guardian. Whether
another Polish act sets a different age for a narrower purpose was not searched; this check covers the data protection
act, the act that would carry the art. 8 option.

**What would change in Vereino if it had been wrong.** A lower Polish age (13–15) would let the club accept a ward's own
consent for optional processing from that age; the default of the club setting `own_account_min_age` (club spec
REQ-002, D-022, Q-007) and the consent rules of S9.3 would follow it. Nothing changes now.

## B2 — The UODO list of processing that needs a DPIA

**Claim.** The UODO list (M.P. 2019 poz. 666) contains a criterion for persons needing special care, children
included, and the rule that processing meeting at least two criteria generally needs a DPIA.

**Primary sources.**

1. *Komunikat Prezesa Urzędu Ochrony Danych Osobowych z dnia 17 czerwca 2019 r. w sprawie wykazu rodzajów operacji
   przetwarzania danych osobowych wymagających oceny skutków przetwarzania dla ich ochrony* (M.P. 2019 poz. 666),
   annex — <https://monitorpolski.gov.pl/M2019000066601.pdf> (same file as
   <https://api.sejm.gov.pl/eli/acts/MP/2019/666/text.pdf>). Read in full (5 pages) on 2026-11-20.
   - The two-criteria rule is in the introduction of the annex:
     > "Co do zasady, przetwarzanie spełniające przynajmniej dwa z niżej wymienionych kryteriów będzie wymagać oceny
     > skutków dla ochrony danych."
   - The list has twelve criteria: (1) evaluation or scoring, (2) automated decisions with legal or similar effects,
     (3) systematic monitoring of publicly accessible places, (4) special categories and criminal data, (5) biometric
     data for identification, (6) genetic data, (7) large scale, (8) matching data from different sources,
     (9) persons whose evaluation and services depend on bodies with supervisory or evaluative powers, (10) innovative
     technology, (11) processing that prevents exercising a right or using a service, (12) location data. **None of
     them is "persons needing special care" or "children".** Children appear only as an example under criterion 10
     ("Usługi i zabawki dedykowane dzieciom", for interactive toys), and "wrażliwe podmioty danych" only in an example
     under criterion 3. The list says it was drawn up on the basis of the WP29 guidelines WP 248 and supplements them.
2. Article 29 Working Party, *Guidelines on Data Protection Impact Assessment (DPIA) and determining whether processing
   is "likely to result in a high risk"*, WP 248 rev.01, adopted 4 October 2017, endorsed by the EDPB —
   <https://ec.europa.eu/newsroom/article29/items/611236> (PDF `doc_id=47711`). Read on 2026-11-20, section III.B.a.
   - Criterion 7, "Data concerning vulnerable data subjects":
     > "Vulnerable data subjects may include children (they can be considered as not able to knowingly and thoughtfully
     > oppose or consent to the processing of their data)"
   - Criterion 4 covers data of a highly personal nature, including "financial data that might be used for payment
     fraud".
   - > "In most cases, a data controller can consider that a processing meeting two criteria would require a DPIA to be
     > carried out."

**Conclusion: corrected.** The two-criteria rule is in the UODO list (and in WP 248). The children criterion is not in
the UODO list; it is criterion 7 of WP 248, the guidelines the UODO list is built on and explicitly supplements.

**What changes in Vereino.** The DPIA requirement stands: Vereino processes children's data (WP 248 criterion 7) and
payment data (criterion 4), two criteria, so the club carries out a DPIA before the pilot (S9.7). The DPIA
(`docs/compliance/dpia.md`, E19-S02, #468) must name its triggers as WP 248 criteria 4 and 7 under GDPR art. 35(1),
with the UODO list's two-criteria rule, and must not cite a UODO criterion for children. No setting or default
changes, so no follow-up issue.

## B3 — Accounting retention

**Claim.** *Ustawa o rachunkowości* art. 74: vouchers are kept 5 years counted from the start of the year after the
financial year in which the operations were concluded; approved financial statements 5 years from the start of the
year after approval (changed in 2019 from "permanently"). Vereino's default of 6 full years after the end of the
financial year (S9.5, setting `accounting_retention_years`) adds a year for the tax limitation period.

**Primary sources.**

1. *Ustawa z dnia 29 września 1994 r. o rachunkowości*, consolidated text Dz.U. 2026 poz. 522 (*Obwieszczenie
   Marszałka Sejmu z dnia 30 marca 2026 r.*) — <https://api.sejm.gov.pl/eli/acts/DU/2026/522/text.pdf>. Read on
   2026-11-20. The two later amending acts (Dz.U. 2026 poz. 640 and 644) were read too; neither changes art. 74.
   - Art. 74 ust. 1 (approved annual statements): "podlegają przechowywaniu przez okres co najmniej 5 lat, licząc od
     początku roku następującego po roku obrotowym, w którym zatwierdzono sprawozdanie finansowe".
   - Art. 74 ust. 2 pkt 8 (the general rule for vouchers): "pozostałe dowody księgowe i sprawozdania, których obowiązek
     sporządzenia wynika z ustawy – 5 lat", and pkt 1: "księgi rachunkowe – 5 lat".
   - Art. 74 ust. 3: "Okresy przechowywania ustalone w ust. 2 oblicza się od początku roku następującego po roku
     obrotowym, którego dane zbiory dotyczą."
   - Art. 74 ust. 2 pkt 4 (the exception): vouchers on "pożyczek, kredytów oraz umów handlowych, roszczeń dochodzonych w
     postępowaniu cywilnym lub objętych postępowaniem karnym albo podatkowym" are kept "przez 5 lat od początku roku
     następującego po roku obrotowym, w którym operacje, transakcje i postępowanie zostały ostatecznie zakończone,
     spłacone, rozliczone lub przedawnione".
2. *Ustawa z dnia 29 sierpnia 1997 r. – Ordynacja podatkowa*, consolidated text Dz.U. 2026 poz. 622 (*Obwieszczenie
   Marszałka Sejmu z dnia 22 kwietnia 2026 r.*) — <https://api.sejm.gov.pl/eli/acts/DU/2026/622/text.pdf>. Read on
   2026-11-20.
   - Art. 70 § 1: "Zobowiązanie podatkowe przedawnia się z upływem 5 lat, licząc od końca roku kalendarzowego, w którym
     upłynął termin płatności podatku."
   - Art. 86 § 1: taxpayers keeping tax books keep them and the related documents "do czasu upływu okresu przedawnienia
     zobowiązania podatkowego, chyba że ustawy podatkowe stanowią inaczej".

**Conclusion: corrected in one detail; the default is confirmed.**

- Confirmed: books and ordinary vouchers are kept at least 5 years, counted from the start of the year after the
  financial year they concern; approved statements 5 years from the start of the year after approval.
- Confirmed: the 6-year default is the right reading of the tax rule. Tax for financial year *N* falls due in year
  *N+1*, so the limitation period runs to the end of *N+6*; keeping records 6 full years after the end of the financial
  year covers both acts.
- Corrected: "from the year in which the operations were concluded" is not the general rule; it applies only to the
  art. 74 ust. 2 pkt 4 category (loans, credits, commercial contracts, claims pursued in civil proceedings or covered by
  criminal or tax proceedings), whose 5 years start only after the matter is finally settled.
- Could not verify (and not needed): that the statements rule changed in 2019 from "permanently". The current text's
  footnote dates the present wording of ust. 1 to an amendment in force from 1 January 2022; the earlier history was
  not read.

**What changes in Vereino.** `accounting_retention_years` keeps its default of 6. The retention sweep (TEST-C04 of
research C, built under E19-S04 #470 and its follow-ups) must not count from the financial year for records of a charge
the club pursues in court or that is part of criminal or tax proceedings: those run from the year after the proceedings
end. Follow-up issue: #475.

**Side note (not one of the five claims).** Research C mentions the simplified revenue and cost records (*uproszczona
ewidencja przychodów i kosztów*) and a proposed rise of their threshold to 1 mln zł. *Ustawa o działalności pożytku
publicznego i o wolontariacie* (consolidated text Dz.U. 2025 poz. 1338, read on 2026-11-20) art. 10a ust. 1 pkt 5 still
says "nieprzekraczającej 100 000 zł"; the amending act Dz.U. 2026 poz. 1040 does not change art. 10a (it raises a
different 100 000 zł figure, in art. 23 ust. 6c). Whether the club uses the simplified records is a question for its
accountant (club spec Q-034); it changes what the accountant needs, not the retention period.

## B10 — The cookie rules in the Electronic Communications Law

**Claim.** *Prawo komunikacji elektronicznej* (PKE, Dz.U. 2024 poz. 1221, in force 10 November 2024) regulates
storing and reading information on the user's device in arts. 398–400, replacing art. 173 of *Prawo
telekomunikacyjne*; storage necessary for a service the user asked for needs no consent.

**Primary sources.**

1. *Ustawa z dnia 12 lipca 2024 r. – Prawo komunikacji elektronicznej* (Dz.U. 2024 poz. 1221), original text —
   <https://isap.sejm.gov.pl/isap.nsf/download.xsp/WDU20240001221/O/D20241221.pdf>. Read on 2026-11-20. The five acts
   that amended it since (Dz.U. 2025 poz. 637 and 820, Dz.U. 2026 poz. 252, 815 and 1296) were read too; none changes
   art. 399.
   - Art. 399 ust. 1 is the rule: storing or reading information in the user's terminal equipment "jest dozwolone, pod
     warunkiem że" the user was first informed clearly of the purpose and of how to control it through software
     settings, and then "wyrazi na to zgodę".
   - Art. 399 ust. 2: the consent may be given through the settings of the software on the device.
   - Art. 399 ust. 3 is the exemption: the conditions do not apply where storing or access "jest konieczne do: […]
     dostarczania usługi telekomunikacyjnej lub usługi świadczonej drogą elektroniczną, żądanej przez abonenta lub
     użytkownika końcowego".
   - Art. 398 bans automated calling systems and terminal equipment for sending commercial information without prior
     consent (direct marketing), not cookies.
   - Art. 400: "Do uzyskania zgody abonenta lub użytkownika końcowego stosuje się odpowiednio przepisy o ochronie danych
     osobowych."
   - Art. 450: the act enters into force on the date set by the introductory act.
2. *Ustawa z dnia 12 lipca 2024 r. – Przepisy wprowadzające ustawę – Prawo komunikacji elektronicznej* (Dz.U. 2024 poz.
   1222) — <https://api.sejm.gov.pl/eli/acts/DU/2024/1222/text.pdf>. Read on 2026-11-20. Art. 68 ust. 1: "Traci moc
   ustawa z dnia 16 lipca 2004 r. – Prawo telekomunikacyjne" (with two exceptions unrelated to art. 173). The act
   enters into force three months after publication; both acts were published on 9 August 2024, and the ELI record
   gives 10 November 2024 as the date in force.
3. Directive 2002/58/EC (ePrivacy), art. 5(3), consolidated text of 19 December 2009 —
   <http://publications.europa.eu/resource/celex/02002L0058-20091219>. Read on 2026-11-20. The exemption PKE art. 399
   ust. 3 implements: storage or access "as strictly necessary in order for the provider of an information society
   service explicitly requested by the subscriber or user to provide the service".

**Conclusion: corrected.** The act, its citation and its date in force are confirmed, and so is the repeal of *Prawo
telekomunikacyjne* (with art. 173). The cookie rule and its exemption are in **art. 399** alone; art. 398 is the
direct-marketing rule and art. 400 sends consent to the GDPR rules. Cite "art. 399 PKE" in the privacy notice and the
cookie information.

**What changes in Vereino.** Nothing in the design: S9.9 holds — while Vereino stores only what the requested service
needs (session and sign-in, CSRF, locale, rate limit), art. 399 ust. 3 needs no consent and no banner; analytics or
third-party embeds would need consent under art. 399 ust. 1 and a spec change. The privacy notices (E19-S03, #469) cite
art. 399. No setting changes, so no follow-up issue.

## B12 — Przelewy24 on Stripe for a sports club

**Claim.** On Stripe, the Przelewy24 (P24) payment method lists MCC 7941 Sports Clubs/Fields as "restricted", which
means Stripe asks for more information at activation rather than refusing.

**Primary sources.**

1. Stripe documentation, *Przelewy24 payments* — <https://docs.stripe.com/payments/p24>. Read on 2026-11-20.
   - The MCC table row: "7941 Sports Clubs/Fields Restricted".
   - > "Prohibited MCCs are not supported by this payment method. Restricted MCCs may be supported, but require
     > additional information at account creation."
   - > "You can contact Stripe support to appeal any P24 capability restrictions."
   - The merchant's website must display the business address, the tax identification number, the business
     registration number, the return and refund policy, a privacy policy and terms of service.
   - Besides the MCC table, P24 prohibits some business categories, among them "Entertainment and event promotion
     services"; sports clubs are not in that list.
2. Stripe, *Prohibited and restricted businesses* — <https://stripe.com/legal/restricted-businesses>. Read on
   2026-11-20. It has no MCC list; it says restricted businesses "require additional due diligence by Stripe" and that
   approval may be refused or revoked.
3. Przelewy24 terms (<https://www.przelewy24.pl/en/regulations>), read on 2026-11-20: no rule on sports clubs or
   merchant categories.

**Conclusion: confirmed, with the wording corrected.** MCC 7941 is "Restricted" for P24. Stripe's own words are "may
be supported, but require additional information at account creation": not a refusal, but not a promise either. What
Stripe asks for and how long it takes is not documented; only Stripe support can say.

**What changes in Vereino.** Nothing in the design. Owner action when the club's Stripe account is set up: expect a
request for more information before P24 is enabled, and make sure the club's public pages show the business address,
NIP, KRS (or other registration) number, refund policy, privacy policy and terms (the club spec's public pages). BLIK
has no MCC table on its page, so nothing is restricted there.

## Follow-up issues

- #475 — the accounting retention sweep keeps records of claims pursued in proceedings until 5 years after the year the
  proceedings end (B3). Answered 2026-11-22: deferred, since the club pursues no dues in court; the build is #560
  (retention schedule R1a, open item R-H).

No other conclusion changes a default or a requirement: B1 and B12 are confirmed, and the corrections of B2 and B10
change only which source the DPIA and the privacy notices cite.

## Items for the lawyer

Questions that the verification above cannot settle from primary texts; each blocks the production release it names,
not the build. This is the one list of every open lawyer item (#1761, E55-S01): an item recorded only in its spec or
issue is added here. Each item keeps the working default its spec built; nothing below changes a decision. Examples
use the fictional club KS Victoria.

Last re-checked against every spec in `.ai/specs/`, `.ai/specs/implemented/` and `docs/` on 2026-12-19.

### Blocks the first production club

Items without which a real club cannot start, or cannot use a feature it gets from the first day. The first row gates
every real person's data in any club.

| Id | Question | Source | Blocks |
|---|---|---|---|
| P-0, Q-PR09 | Write or approve the **data processing agreement** between the club and Vereino sp. z o.o. (the sub-processors of [`processors.md`](processors.md) and the club's right to object to a new one, GDPR art. 28), and within it approve or change the **lapse rule** of a pilot that ends without a decision: 14 days of grace, then 90 days in which only the club administrator has read-only access and can export, guardians, participants and coaches keep only their data-subject rights and the public forms take no new data, then deletion under the agreement by the operator's explicit command. Also say how long the operator keeps the **pilot register** row (and its usage rows) after a club leaves | [`processors.md`](processors.md) P-0 (B-007); pilot register spec (`.ai/specs/implemented/2026-12-01-vereino-pilot-register.md`, Q-PR09, REQ-PR12, D-048), owner decision on #983; club access state spec (`.ai/specs/implemented/2026-12-13-vereino-club-access-state.md`); usage statistics spec (`.ai/specs/2026-12-09-vereino-operator-usage-statistics.md`, DD-US13); [`clubs.md`](../ops/clubs.md) | the agreement: real people's data in any club (the pilot data gate, P-0); the lapse rule: `VEREINO_PILOT_LAPSE_RULE` stays off on production until answered; the register's retention: rows are kept until answered |
| OA-I1 | Write or approve the **image consent** texts, which ship as drafts in the `people` catalogs (en, pl) until then: the wording `people.consents.image.wording`, the effect line `people.consents.image.effect`, the withdrawal confirmation `people.consents.image.confirm.text`, the staff withdrawal help `people.consents.image.staff.withdraw.help`; and answer Q-I04 (a 13–17-year-old's own agreement) and Q-I07 (how long consent decisions are kept as proof) | event photos spec (`.ai/specs/implemented/2026-11-26-vereino-event-photos-and-image-consent.md`, D-035 lawyer items), phase 1 #871 | real club data with image consents (before phase 2, #872, publishes any photo) |
| OA-I2 | Approve the texts staff confirm when they mark people on an event picture, which ship as drafts in the `activities` catalogs (en, pl) under `activities.clubEvents.pictures.confirm.*`: the photo confirmation ("every recognisable person is marked and nobody outside the club is recognisable", DD-I04) and the graphic confirmation ("no person can be recognised"); and the "Do not write children's names" warning on the picture description | event photos spec (REQ-I03, D-035 lawyer items), phase 2 #872; [`dpia.md`](dpia.md) D-12, D-16 | real club data with published event photos |
| Q-J09 | Confirm **art. 6(1)(b) GDPR** (steps taken at the request of the data subject, or of the child's parent, before entering into a membership contract) as the legal basis for applications to a section by people who are not members ([`ropa.md`](ropa.md) A17), and the default information text shown to applicants (club setting `application_information`; null = the built-in default) | section sign-up form spec (`.ai/specs/implemented/2026-11-25-vereino-section-sign-up-form.md`), owner decision 2026-11-26 | the production release of E26 phase 2 (#799) |
| Q-OE11 | Confirm the legal basis of entries to open events ([`ropa.md`](ropa.md) A20): **art. 6(1)(b) GDPR** for a child signed up by a guardian (steps before a participation agreement) and **art. 6(1)(f)** for the contact person of an entering team, and the default information text shown to entrants (an open event's `information_text`; null = the built-in default) | open tournaments spec (`.ai/specs/implemented/2026-12-02-vereino-open-tournaments-external-sign-up.md`), Q-OE11; D-052 | enabling sign-up in production: `OPEN_EVENTS_SIGNUP_PRODUCTION` stays off until confirmed (#1112) |
| Q-GA02 | Approve the **information to guardians about one account shared across clubs** (each club a separate controller; the link confirmation text ships as a draft in the `account_links` catalogs, en and pl, under `account_links.link.confirmBody` and `account_links.link.information`), say whether linking needs more than the person's confirmation, and whether the random account id present in two clubs' exports must be mentioned ([`ropa.md`](ropa.md) A22) | guardian account spec (`.ai/specs/implemented/2026-12-02-vereino-guardian-account-across-clubs.md`, D-054), phase 1 #1139 | production enablement of `VEREINO_ACCOUNT_LINKS` (building and staging are not blocked) |
| Q-O06 | Confirm **explicit consent, art. 9(2)(a) GDPR**, as the legal basis for keeping a participant's **medical certificate expiry date** (no law obliges the club to keep it; without consent no date is stored and the status is "missing"), or name another basis ([`ropa.md`](ropa.md), [`dpia.md`](dpia.md), [`retention.md`](retention.md)) | training outlines and medical expiry spec (`.ai/specs/2026-11-23-vereino-training-outlines-and-medical-expiry.md`, Q-O06, D-038), owner decision on #671 | the production release of E24 phase 1 (medical certificate expiry) |
| D-027 | Approve the **privacy notice text on social sign-in**: the club's privacy notice names Google and Facebook, and the spec's working wording calls them processors; confirm their role and the wording | social sign-in spec (`.ai/specs/2026-10-27-vereino-social-sign-in.md`, *Minors* and *Compliance*), D-027, #849 | Google and Facebook sign-in on production (with the Google consent-screen verification and Facebook App Review) |
| Q-WP08 | Does **web push** need its own consent text or a line in the privacy notice (in-app opt-in plus the browser permission; the browser vendors' push services receive the encrypted payload, the endpoint and the timing)? | web push spec (`.ai/specs/implemented/2026-12-02-vereino-web-push-notifications.md`, Q-WP08, D-053), #1081 | production enablement: `VEREINO_WEB_PUSH` stays off until answered ([`web-push.md`](../ops/web-push.md)) |
| E53 | Confirm the legal basis for **inviting every imported guardian** at once after the import (the club's membership relation, art. 6(1)(b) GDPR, assumed; each invitation is the existing one), and whether the **one reminder** to guardians who have not joined after N days needs an opt-out | gap analysis P1 (`.ai/analysis/2026-12-19-gap-analysis.md`), epic E53 #1756, spec story #1759 | the production release of E53's bulk invitation and reminder |
| Q-PD01, Q-PD02, Q-PD11, Q-PD14 | **Participation declarations** (D-066): (L1, L2, Q-PD01) does a confirmation in the app (a signed-in account plus the log) replace a signed paper for each kind, in particular a membership declaration a club's statute requires in writing, and when is a handwritten or qualified signature still needed; (L3, Q-PD02) is one guardian's confirmation enough for a minor; (L4, Q-PD11) how long are confirmations kept after a person leaves (default: as consent decisions, until the retention sweep anonymises the person); (L5, Q-PD14) the legal basis for keeping confirmations and whether the club's information text must mention it | participation declarations spec (`.ai/specs/implemented/2026-12-16-vereino-participation-declarations.md`, *Security* legal items, Q-PD01…Q-PD14), decision D-066, owner decision sheet on #1650 | production enablement of declarations: waits for L1, L3 and L4; L2 and L5 do not block |
| Q-AN05, Q-AN06 | **Absence and injury notices**: the legal basis (the guardian's explicit consent or the club's legitimate interest in the safety of a minor in its care) and the parent's information text for the categories "injury" and "illness" (health data) and the free-text note read by the session's coach, the section coordinator and the club administrator (Q-AN05); and the retention of the category and the note, 30 days after the notice ends (Q-AN06) | absence and injury notices spec (`.ai/specs/implemented/2026-12-09-vereino-absence-and-injury-notices.md`), D-059, owner decision on PR #1373 | production enablement of phase 2 (coordinator list, notifications, reminders, retention) |
| Q-LF04 | Approve the **private-arrangement notice** a person acknowledges before their first lift offer or request, and the legal basis of the processing (the family's `joinLifts` consent assumed) | parent lifts spec (`.ai/specs/implemented/2026-11-28-vereino-parent-lifts.md`, Q-LF04), E32 #918, D-046 | switching lifts on at a real club (`lifts_enabled` stays off) |
| Q-VD04 | The legal basis for processing **volunteers'** names and showing "Anna K." to other families of the group (legitimate interest of the club, or consent by signing up), and the who-sees-what text of the sign-up sheet | volunteer duty sign-up spec (`.ai/specs/implemented/2026-12-02-vereino-volunteer-duty-sign-up.md`, Q-VD04), D-051, #1079, #1263 | switching duties on at real clubs: `VEREINO_DUTIES` stays unset on production |
| L-CS01, L-CS02, L-CS03 | **Coach substitutions and hours**: (L-CS01) a coach's optional reason for not running a session may reveal health data, labelled "not a reason, just a note for colleagues" and retained like the substitution history; (L-CS02) the legal basis (contract or the club's legitimate interest) and the retention of hours led per coach per month, and the statement that this is not a working-time register under Kodeks pracy art. 149; (L-CS03) showing candidate coaches that a colleague needs cover, and who accepted, as a legitimate interest among staff, with no availability profiling | coach substitutions and settlement spec (`.ai/specs/implemented/2026-12-13-vereino-coach-substitutions-and-settlement.md`, *Security*), owner decision on #1542 | the production release of the affected texts and data (cover requests, phase 1; who ran it, phase 2; hours, phase 3) |
| Q-ST13 | Must the club's information text mention the **fading flag**, an automated indicator about a child shown only to the child's coaches, the section coordinator and the club administrator (no effect of its own, nothing stored, recomputed on every read)? | coach attendance statistics spec (`.ai/specs/implemented/2026-12-17-vereino-coach-attendance-statistics.md`, *Profiling*, Q-ST13), D-068, #1687 | production enablement of the attendance statistics |

### Blocks only a later release

Items that gate a channel or a business line no first club depends on.

| Id | Question | Source | Blocks |
|---|---|---|---|
| Q-GP11 | The **Google Play** Data safety answers (data types, purposes, sharing, children's data entered by clubs and guardians, wards' own logins from 16), the target audience 18+, the content rating, the Vereino privacy policy text and the retention wording on "Usuń konto" and `/account-deletion` | Google Play spec (`.ai/specs/2026-12-03-vereino-google-play-android-app.md`, Q-GP11), D-055, #1119; `docs/store/google-play/` | the store's production release of the Android app |
| Q-GP12 | **Vereino's role in its privacy policy**: processor for the clubs, and controller of its own operation and of the store app's sign-in data? | Google Play spec (Q-GP12), #1119; [`processors.md`](processors.md) | the store's production release of the Android app |
| Q-O03 | Confirm the **licence of shared outlines**, CC BY-SA 4.0 (decided 2026-11-24), and the terms text the author accepts at the first publication | training outlines and medical expiry spec (Q-O03), D-038, #671 | the production release of E24 phase 4 (the shared outline library) |
| L-EX1, L-EX2, L-EX4 | **Shared exercises**: (L-EX1) the same CC BY-SA 4.0 licence as shared outlines, and whether loading one exercise of a shared outline on its own is a reuse the licence allows with the credit shown; (L-EX2) one terms text for outlines and exercises (a new `LIBRARY_TERMS_VERSION`), accepted again at the first exercise publication; (L-EX4) images uploaded by coaches (third-party diagrams, photos of children): the author confirms the rights and that no child is recognisable | exercise library spec (`.ai/specs/2026-12-17-vereino-exercise-library-for-outlines.md`, *Security*), #1690 | the production release of exercise library phase 3 (sharing exercises) |
| L-EX3 | **Starter base from published programmes**: is a text in Vereino's own words that names the programme it is based on (for example the PZPN *Program Szkolenia U6–U13*, "based on the ideas of", no logos) free of the programme's copyright and of trademark issues? | exercise library spec (*Security*, phase 4), [starter base sources](../../.ai/specs/research/2026-12-18-starter-base-sources.md), #1690 | the production release of exercise library phases 4 and 5 (starter sets) |
| Q-CR05, Q-CR12 | **Operator CRM**: confirm Vereino as controller of CRM contacts, art. 6(1)(f) GDPR as the legal basis, the art. 14 information to contacts not collected from them, and the retention of Q-CR05: 24 months after the last contact for refused or silent contacts and for former clients | operator CRM spec (`.ai/specs/2026-12-10-vereino-operator-crm.md`, Q-CR05, Q-CR12), D-062, PR #1419 (its phase 3 adds activity O1 to [`ropa.md`](ropa.md)) | real contacts in the CRM on production (staging uses fictional data) |
| E23 | **Enterprise contracts**: (CLA) the contributor licence agreement allowing dual licensing, in addition to the DCO sign-off (D-035 point 3, #648); (EULA) the licence of the private Vereino Enterprise package (enterprise package spec `.ai/specs/2026-11-23-vereino-enterprise-package.md`, *Licence compliance*); (partner agreement) the text written from [`agreement-outline.md`](../partners/agreement-outline.md), with its *Questions for the lawyer* 1–5 (the partner's data protection role, the non-compete on forks, a trademark licence before registration, the subscription share, copyright in agent-written code), the open points of [`trademark.md`](../partners/trademark.md) and Annex E (data processing agreement) | D-035, epic E23 #646 (#648, #649, #650); [`docs/partners/`](../partners/README.md) | CLA: the first outside contribution merged; EULA: the first Enterprise customer; partner agreement: the first partner's first club |
| D-063 C7–C9 | **The core's licence**: FSL-1.1 or a "sustainable use" licence, the conversion licence and period, and a Polish text (C7); what a club, a partner and a hobby host may do, and whether a club may host Vereino for a few neighbouring clubs (C8); what to do on a breach, and what the date of the change means for code already public (C9) | D-063 (`.ai/specs/research/decisions/D-063-source-available-core-and-private-operator-tools.md`, *Open questions*) | the licence change PR (`LICENSE`, licence fields, README, licence checks); until then the current `LICENSE` stays |
| L-FI01 | **Fixtures copied from the league portal**: the Łączy nas piłka regulamin (§VII.3) forbids extracting database contents and secondary use without written consent. May a coordinator copy their own team's fixtures (typed into the template from the portal, or a paste of the portal's "Mecze" rows) into the club's calendar and its public page? Vereino itself never calls the portal (V-14). Working default: allowed as the club's own scheduling, no other team's or bulk use | fixture import spec (`.ai/specs/2026-12-19-vereino-fixture-import.md`, *Security*, Q-FI07), V-14 of the club spec, E58 #1779, #1780 | the production release of the paste (phase 3, `VEREINO_FIXTURE_PASTE` stays off on production) |
| Q-G03, Q-G06, Q-G10 | **Grant settlement** (spec in Draft): may a grant pay the gross amount, VAT included, or only the net amount (Q-G03); what is the GDPR basis for giving the funder a named list of participants (first name, last name, birth year, attendances), and must guardians be told (Q-G06); how long must grant documents and the statement be kept, and must a leaving club be warned or its deletion delayed (Q-G10) | grant settlement spec (`.ai/specs/2026-12-08-vereino-grant-settlement.md`), D-056, #1345 | Q-G06: the named list of phase 3 (counts only until then); Q-G03, Q-G10: the production release of the grant settlement |
| L-CF1, L-CF2, L-CF3 | **Personal calendar feed** (phases 1 and 2 built behind the switch, #1827, #1852; ropa A24, retention R32, DPIA D-19): (L-CF1) a calendar address anyone holding it can read shows a child's training times; is the minimum content (group, kind of session, times, cancelled or not) acceptable on the guardian's own opt-in, with the place and the children's first names only as the guardian's further choices, and must the information text mention that the guardian's calendar provider (Google, Apple, Microsoft) receives these data on the guardian's instruction; (L-CF2) is "off until the member turns it on" required, and may a participant 16+ with an own account turn on their own feed; (L-CF3) is deleting a revoked or expired feed after the dead-link cutoff, and a departed user's feeds at once, enough | calendar subscription feed spec (`.ai/specs/implemented/2026-12-19-vereino-calendar-subscription-feed.md`, *Security*), epic E56 #1771, #1772 | production enablement: `VEREINO_CALENDAR_FEEDS` stays off on production until L-CF1 and L-CF2 are answered |

## Acceptance

Accepted by the product owner on: _(date, to be filled in by the owner)_.
