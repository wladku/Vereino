# Data protection impact assessment (DPIA)

> **Status: draft — not approved.** Approved by the product owner on: _(date)_. Adopted by the club (controller) on:
> _(date, by whom)_. To be completed **before the pilot** (S9.7) and reviewed when the processing, the hosting or a
> risk changes, and at least yearly.

GDPR art. 35; engineering standards S9.7. The structure follows the minimum content of art. 35(7) — (a) description,
(b) necessity and proportionality, (c) risks to the people concerned, (d) measures — which is also the content the
WP 248 rev.01 guidelines (Annex 2), on which the UODO list builds, ask for. It is not legal advice.

## 0. Why a DPIA is required

Art. 35(1) requires a DPIA for processing "likely to result in a high risk". The UODO list of processing that needs a
DPIA (*Komunikat Prezesa UODO z dnia 17 czerwca 2019 r.*, M.P. 2019 poz. 666) says that processing meeting **at least
two criteria** generally needs one, and it was drawn up on the basis of the WP29 guidelines WP 248 rev.01, which it
supplements ([`legal-verification.md`](legal-verification.md), B2). Vereino meets two WP 248 criteria:

| WP 248 rev.01 criterion | Why it applies |
|---|---|
| **4** — sensitive data or data of a highly personal nature, including "financial data that might be used for payment fraud" | charges, payments, bank statement imports with counterparties' account numbers and transfer titles (`payments_bank_transactions`) |
| **7** — data concerning vulnerable data subjects; "Vulnerable data subjects may include children" | most participants are wards under 18, including children under 13 (`people_persons.birth_date`, `people_guardianships`) |

The children criterion is WP 248's, not one of the UODO list's twelve criteria (B2 corrected). Two criteria are met, so
a DPIA is carried out.

## 1. Description of the processing (art. 35(7)(a))

- **Nature.** A web application for one club: membership register, guardianships and consents, groups and session
  attendance, messages and e-mail notices, fees and payments (manual, bank import, online through Stripe), orders,
  place rentals for outside renters, facility logs and incidents, the validity date of sports medical certificates
  (art. 9 data, with explicit consent; #682), the shared outline library, applications to a section from people who
  are not members (#799), photos of club events published with image consent (#872), absence notices with the
  categories "injury" and "illness" (art. 9 data; D-059, #1420), and a personal calendar feed of a member's own and
  wards' sessions (#1827). The activities A1–A24 and their tables are in
  [`ropa.md`](ropa.md).
- **Scope.** The pilot club: its members, wards, guardians, staff, outside renters and applicants — in the order of
  hundreds of people, one organization. No profiling, no automated decisions with legal effect, no monitoring of
  public places, no biometric, genetic or location data.
- **Context.** Children cannot judge the processing themselves; guardians act for them (S9.3). Accounts of 13–17-year
  olds are enabled by a guardian, never by self sign-up; consent-based options follow the 16-year rule (B1). Staff
  are volunteers or part-time coaches using their own phones.
- **Purposes.** Running the club's membership and activities and its accounting (S9.2).
- **Hosting.** An own VPS at cyber_Folks S.A. in Poland (D-047, [`vps.md`](../ops/vps.md); the data centre's location
  is to confirm, P-1c), operated by the host — Vereino sp. z o.o. (B-007) — as processor; no real club data is
  processed before the company exists and has signed the DPA (P-0). Today's staging on Railway holds fictional data
  only; off-site encrypted backups at a second EU provider;
  e-mail through Resend; Stripe as an independent controller ([`processors.md`](processors.md)).

## 2. Necessity and proportionality (art. 35(7)(b))

| Question | Answer |
|---|---|
| Lawful basis | art. 6(1)(b) for core processing, 6(1)(c) for accounting, 6(1)(f) for safety logs, 6(1)(a) only for optional processing (among them event photos, with copyright law art. 81; [`ropa.md`](ropa.md) A18), art. 9(2)(a) explicit consent for the medical certificate date (S9.2; [`ropa.md`](ropa.md) A15); the art. 9(2) basis for the absence notice categories "injury" and "illness" is not confirmed yet ([`ropa.md`](ropa.md) A23, Q-AN05, DP-7) |
| Minimisation | a field exists only if a club spec requirement needs it; PESEL optional; of a medical certificate only the "valid until" date; public pages show no participant or guardian names; no personal data in logs, events, URLs or errors (S9.4) |
| Accuracy | members correct their contacts themselves (`PUT /api/people/me`); staff correct the rest ([`data-subject-requests.md`](data-subject-requests.md)) |
| Storage limitation | [`retention.md`](retention.md) — several periods are not yet enforced by a job (gaps R1, R3; R9 enforced since #525); applications to a section are deleted or anonymised by the `enrolment` jobs (R22–R24) |
| Information | privacy notices in Polish and English and a short version for children (E19-S03, #469) |
| Data subjects' rights | [`data-subject-requests.md`](data-subject-requests.md) |
| Processors and transfers | [`processors.md`](processors.md); DPA not yet signed (P-0) |
| Views of data subjects (art. 35(9)) | _(the club records whether it asked members or guardians, e.g. at a general meeting, and what they said)_ |

## 3. Risks to the people concerned (art. 35(7)(c))

Likelihood and severity: low / medium / high. "Residual" is the risk after the measures in §4 that already exist;
open measures are listed in §5.

| # | Risk | Likelihood | Severity | Existing measures | Residual |
|---|---|---|---|---|---|
| D-1 | Another club or an outsider reads a child's data through a scope or authorization bug | low | high | server-derived tenant and organization scope, fail closed; feature-based ACL; second-tenant and insufficient-feature tests per route (S8.3, S13.4) | low |
| D-2 | A staff member reads more than needed (e.g. all guardians' phone numbers) | medium | medium | contacts shown to coaches only with the `share_contact_with_coaches` consent; every read logged in `activities_contact_access_log` | low |
| D-3 | A personal link (declaration, order, rental) is forwarded or leaked and opened by someone else | medium | medium | 32-byte tokens stored as hashes, one purpose and one subject, expiry, `no-referrer`, `no-store` (S8.6, S8.7) | medium — dead tokens are deleted 30 days after use or expiry (R9, #525) |
| D-4 | An administrator's or treasurer's account is taken over (phishing, reused password) and payment or child data is exposed or changed | medium | high | platform sign-in rate limits; audit log; staff sessions end after 30 min idle and within 8 h, no "remember me" for staff, an e-mail change needs the current password (ENG-Q-12, #737) | **medium** — no MFA in 1.0 (ENG-Q-09) |
| D-5 | Data are lost (database failure, operator mistake) | low | medium | nightly encrypted off-site dump, restore drill, RTO ≤ 60 min ([`backups.md`](../ops/backups.md)) | medium — up to 24 h of data can be lost (no PITR, ENG-Q-03) |
| D-6 | Payment data are misused (wrong person charged, fraud with account numbers from bank imports) | low | high | encrypted counterparty data; only exact payer-code matches booked automatically (S10.7); immutable payments; no card data stored | low |
| D-7 | E-mail goes to the wrong person or reveals another family's data | low | medium | templates without other participants' names; addresses from the person record; staging only to an allowlist (S12.6) | low |
| D-8 | Health or family information written into free text (incident description, people involved, substitution reason, notes) — art. 9 data without a documented basis | medium | high | these fields are encrypted at rest | **medium** — the club instructs staff to record only what safety requires; art. 9(2) basis to be decided by the club (open item DP-4) |
| D-9 | Data kept longer than needed: former participants, dead links, messages, logs, audit snapshots | high | medium | anonymisation on request; import purge, request purge, delivery e-mail wipe | **medium** — automatic 12-month anonymisation (#471), token deletion and several periods are open ([`retention.md`](retention.md)) |
| D-10 | Erased data come back or persist: backups up to ~13 months, audit snapshots (V-L03), order contact data | medium | medium | backups encrypted, key held by two people only | medium — see R-F, R-G, R-E |
| D-11 | Transfer to US vendors' staff (Resend) without a confirmed mechanism | medium | medium | EU regions chosen; production hosted in Poland by a Polish company (D-047, location to confirm, P-1c) | medium until P-2a is confirmed |
| D-12 | A child's name or image is published without permission | low | high | public pages show no participant names (S9.4); event photos (A18, #872): the consent rule BR-I01 is checked on every public read, so a withdrawal hides a photo on the next read (JSON cached 60 s at most, bytes `private, no-store`); only a guardian (on their own guardianship) or the adult grants the image consent, staff only record a withdrawal, and one guardian's withdrawal is a veto (BR-I02, BR-I05); a photo is public only when a manager marked the people on it and confirmed it, and changing the marks clears the confirmation; the alternative text is written by staff, never the marked names, and the form warns against names; marks are never public; EXIF/GPS, XMP, IPTC and comments are removed at upload; unpublished photos open only for the event's managers; erasure of a marked person deletes the photo and its bytes (R25) | low — staff may mark the wrong child or miss one (the confirmation records who and when; guardians see the count of public photos of their child); consent texts to be approved by the lawyer before real data (OA-I1) |
| D-13 | A person cannot get a copy of their data (no export) or the request is missed | medium | low | procedure ([`data-subject-requests.md`](data-subject-requests.md)) and the logged person data export (#527) | low |
| D-14 | A coach sees health-related data of players (medical certificate validity); exposed if a staff account is taken over (#682) | medium | medium | only a "valid until" date, no scan, result, doctor or diagnosis; encrypted with the club's tenant key; coaches see status and date only for their own groups, and every coach read is logged through `auditedRead`; stored only with explicit consent of the adult or a guardian, cleared on withdrawal, erasure, or 12 months after the date passed (R20) | low — legal basis to be confirmed by the lawyer before the production release (Q-O06); account takeover as D-4 |
| D-15 | Applications to a section (A17, #799): a stranger submits a child's data that is not theirs; a mistyped e-mail sends the confirmation or status link to someone else, who sees the child's name and the application; the public form is used for spam or to probe who applied | medium | medium | one-time confirmation link valid 1 hour, and nothing reaches the club (no notice, no inbox row) before it is confirmed; unconfirmed applications deleted after 24 hours (R22); only the fields of BR-J1 — no address, PESEL, school or health data; honeypot, per-IP limits and a fail-closed per-e-mail limit; names, contacts and note encrypted with the club's tenant key, lookups by keyed hashes only; the status page shows only that one application and no person of the club; the form and the link requests answer a uniform 202, so they reveal nothing about who applied; closed applications anonymised 30 days after closing (R23, R24) | low — legal basis and information text to be confirmed by the lawyer before the production release (Q-J09) |
| D-16 | A photo shows a recognisable child of another club (a visiting team at a tournament), who cannot be marked and whose guardians gave no consent (A18, #872; the spec calls this risk D-13, which this file already uses) | medium | high | a photo is published only after a manager confirms that every recognisable person is marked and nobody outside the club is recognisable (DD-I04); Vereino does not accept outside consents held on paper; a graphic must show no recognisable person and cannot be marked; any change of the marks clears the confirmation | medium — staff may confirm wrongly |
| D-17 | Entries to open events (A20, #1112): a stranger submits a child's name that is not theirs; a mistyped e-mail sends the confirmation or status link to someone else; a published start list or a notice reveals a child; the public form is used for spam or to probe who entered | medium | medium | one-time confirmation link valid 1 hour, and nothing reaches the organisers before it is confirmed; unconfirmed entries deleted after 24 hours (R27); only the fields of BR-OE1/BR-OE2 — birth year, no birth date, no PESEL, address, school or health data; honeypot, per-IP limits, a fail-closed per-e-mail limit and a cap of 300 open entries per event; names, contacts, the note and the reason encrypted with the club's tenant key, lookups by keyed hashes only; the public block shows "full" without counts and (phase 4) team and club names only, never a person; organiser notices name the event and category only; the status page shows only that one entry; uniform 202 answers; entries deleted 30 days after the event (R28) | low — legal basis and information text to be confirmed by the lawyer before sign-up is enabled in production (Q-OE11) |
| D-18 | Absence notices (A23, D-059, #1420): the categories "injury" and "illness" and the note are art. 9 data about children; a guardian writes a diagnosis into the note despite the warning; a coach or coordinator sees the category of a child outside their groups; the data are kept after the child is back; the basis is not confirmed | medium | medium | three fixed codes, no club-defined reasons, no documents or files; a 200-character note encrypted at rest, with a warning in the form not to write medical details; the category only for the coach of a covered session and the section coordinator, the note also for the club administrator, every staff note read logged in `activities_contact_access_log`; other guardians and participants see nothing; push and lock-screen texts name neither the surname nor the category; category and note cleared 30 days after the notice ends (R31); cross-club and per-grant isolation tests (TEST-AN11) | **medium** until the lawyer confirms the art. 9(2) basis, the information text and the period (Q-AN05, Q-AN06, DP-7); phase 2 stays off in production until then; **low** after |
| D-19 | Calendar feeds (A24, #1827): an address anyone holding it can read exposes a child's training times (and, by the guardian's choice, the place and the child's first name; the calendar's name shows the club); the address leaks through a shared calendar, a forwarded e-mail or a proxy log; a feed keeps showing a child after the guardianship ends | medium | low | off until the member turns it on; minimum content by default (group, kind, times, status), the place and first names only by choice, never another child, a coach, a contact or a declaration; a 256-bit random address stored only as its hash, answered only on its own club's address, the same 404 for every refusal, rate-limited per client and per token, `no-store`, `noindex`, `no-referrer`; computed from the current grants on every read, so an ended guardianship drops the child at the next read; reissue and turn-off in the profile; 365-day expiry with a reminder; deleted with the account, the person and the club; cross-club test TEST-CF06 | **medium** until the lawyer answers L-CF1 and L-CF2; the switch stays off in production until then; **low** after |

## 4. Measures (art. 35(7)(d))

Technical and organisational measures in place are listed in [`ropa.md` §3](ropa.md#3-security-measures-art-321-art-301g)
and [`asvs-checklist.md`](asvs-checklist.md); the incident and breach path is in [`incident.md`](../ops/incident.md).

## 5. Measures still needed before or soon after the pilot

| Id | Measure | Reduces | Owner |
|---|---|---|---|
| DP-1 | Sign the DPA (Vereino sp. z o.o., P-0); confirm the cyber_Folks data centre in Poland and conclude its processing agreement (P-1c); confirm the region and transfer mechanism of Resend (P-2a, P-2b); choose the backup provider and the uptime monitor (P-4, P-5) | D-11 | product owner |
| DP-2 | Decide ENG-Q-09 (MFA); ENG-Q-12 (session lifetime) answered and built on 2026-11-26 (#737) | D-4 | product owner |
| DP-3 | Build the retention jobs: former participants after 12 months (#471), dead tokens, and the open periods (R-A … R-G) | D-3, D-9, D-10 | #471, #525, #526, #528 |
| DP-4 | Club instruction to staff on free text; decide the art. 9(2) basis for incident and substitution notes (e.g. art. 9(2)(c) vital interests or (f) legal claims) | D-8 | club |
| DP-5 | ~~Person data export for access and portability~~ — done (#527) | D-13 | #527 |
| DP-6 | Privacy notices, including backups and retention (#469) | transparency | #469 |
| DP-7 | Lawyer: the art. 9(2) basis for the absence notice categories "injury" and "illness" and the note, the information text for guardians and the 30-day period (Q-AN05, Q-AN06); the privacy page names the categories and who reads them without claiming a basis (#1441) | D-18 | product owner, lawyer |

## 6. Conclusion

_(to be completed by the club with the owner after §5)_ With DP-1 done and DP-2 decided, the residual risks are
medium at most and do not require prior consultation with UODO under art. 36. If the club accepts D-4 or D-8 at a
high residual level, it consults UODO before the pilot.

| | |
|---|---|
| Assessed by | _(name, role, date)_ |
| Accepted by the club | _(name, role, date)_ |
| Next review | _(date)_ |
