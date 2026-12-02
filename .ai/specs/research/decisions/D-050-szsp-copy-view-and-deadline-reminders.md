---
number: D-050
date: 2026-12-01
owner: Władek Kuć
source: research of the PZPN Certification Programme documents for 2026 in a Claude session on 2026-12-01 (sources below), after the owner asked whether a certified school could avoid entering its sessions twice; drafted at the owner's request ("Tak, przygotuj") and approved by the owner the same day ("Tak, zatwierdzam")
status: confirmed
relates: D-023 (N13 integration with PZPN / Łączy nas piłka, Should), D-038 (training outlines as PDF for PZPN's system)
---
# D-050 Help certified schools copy sessions and attendance into PZPN's system, and remind them of its deadlines

## Context

- **Who is affected.** 1,603 football schools hold a PZPN certificate for 2026. Each must keep its schedule and attendance in PZPN's "System Zarządzania Szkółką Piłkarską" (SZSP, certyfikacja-pzpn.laczynaspilka.pl). D-038 already covers outlines (PDF in the PZPN layout, uploaded by hand).
- **What a school enters by hand in SZSP:**
  - every session with an event type and subtype from PZPN's dictionary, date, time, place and name (topic);
  - the attendance of every player as present, absent or excused;
  - outlines (from the bronze level), medical examinations and parents' statements.
- **Money depends on it.** Coach pay is funded at up to 80 zł per hour of training, at most 2 hours per session. Hours are read from the SZSP schedule on the 4th of the next month. A session with a wrong type or subtype, without a team or with a match entered as a training, is rejected automatically.
- **Deadlines** (criteria valid from 1 September 2026):

  | | Green level (Grassroots) | Higher levels (Elite) |
  |---|---|---|
  | Attendance list, at the latest | 216 h after the session | 72 h after the session |
  | Session in the SZSP schedule | 1 day before the microcycle | 7 days before the mesocycle |
  | Outline in SZSP | not required | 3 h before the session |

  After the deadline SZSP locks the attendance list. A monitoring visit checks the attendance of the last five sessions in SZSP.
- **No way in from outside.** SZSP has no file import and no API, and PZPN publishes no partner programme. The programme rules valid from 1 September 2026 forbid, without PZPN's consent, "downloading, secondary use" of the System and actions that "interfere with its structures". Backdating events is a gross breach. No competitor syncs attendance into SZSP; ProTrainUp exports outlines to PDF and syncs match results only.
- **Players come from PZPN.** A parent confirms the child in SZSP with the child's PESEL. Vereino does not need PESEL for this and must not try to feed SZSP's player list.
- So a certified school that uses Vereino enters every session twice. The double entry cannot be removed today; it can be made short and safe for the grant.

## Decision

1. **A club marks itself as a PZPN-certified school and picks its level** (green, bronze, silver, gold) in the club settings. Only then do the PZPN fields, the copy view and the reminders appear. Clubs without the certificate see nothing new.
2. **PZPN event type and subtype on the sessions of football groups.**
   - A session can carry the PZPN type and subtype from a dictionary that mirrors SZSP. The dictionary's exact values are confirmed with a certified club (Q1).
   - The session kind proposes a default: a training proposes a regular training; a sparring or a control match proposes a training in the form of a match with the topic set accordingly ("gra wewnętrzna", "mecz kontrolny", "mecz towarzyski", "mecz dodatkowy", "sparing").
   - Vereino warns when a session would be rejected by SZSP: no group, a league or championship match entered as a training, or longer than 2 hours.
3. **A "Do SZSP" view for the coordinator and the coach of the group.**
   - For one group and one period, it lists the sessions with the fields in SZSP's order: type, subtype, date, start and end, place, topic.
   - For each session it shows the attendance in SZSP's terms and in the order of SZSP's list (surname, first name). Mapping (proposed, Q2): marked present → present; absence declared before the session → excused; otherwise → absent.
   - Each session gets a "copied to SZSP" mark that the coordinator or the coach ticks after copying. The view works on the phone and is easier on a computer.
4. **Reminders before SZSP's deadlines,** to the group's coaches and the section coordinator, in the app and by e-mail:
   - the sessions of the next microcycle (green) or mesocycle (higher levels) are not yet marked as planned in SZSP;
   - a session's attendance is not marked "copied" when the lock is near: 24 h before the 216 h (green) or the 72 h limit (higher levels);
   - for higher levels, the outline (D-038) is not attached 3 h before the session.
5. **No automation into SZSP.** Vereino does not log in to SZSP, does not store PZPN credentials and does not fill SZSP's forms through a browser extension or a bot. This stays until PZPN gives written consent or an interface.
6. **Asking PZPN for an interface is the owner's business task, not product scope.** The argument for the letter: fewer rejected hours, fewer errors, time of coaches in 1,603 schools. If PZPN opens an import or an API, a new decision replaces points 3 and 5.

## Consequences

- **Migration:** a club setting (certified, level); PZPN type and subtype on sessions; the "planned in SZSP" and "copied to SZSP" marks on sessions, with who and when.
- **Contracts:** new optional fields on sessions; a new read endpoint for the copy view; new notification types. No breaking change.
- **Marketing:** the honest line for certified schools is: "Vereino will not type into PZPN's system for you, because PZPN does not allow it, but it prepares the list and reminds you of the deadlines, so you do not lose the grant." No claim before it works on `main` (promise rule).
- **D-023:** N13 "integration with PZPN" stays Should; this decision is its first, manual step and does not close it.

## Open questions

- **Q1 (blocking for the build):** the exact list of SZSP event types and subtypes and which of them count for coach pay. Proposed: take screenshots of SZSP's type picker with a certified pilot club.
- **Q2 (blocking for the build):** does SZSP's "excused" match a declared absence in Vereino, or does the school decide per child? Proposed: map by default and let the coordinator change it in the view.
- **Q3 (non-blocking):** the microcycle and mesocycle deadlines: does "1 day before the microcycle" mean the day before the week starts? Proposed: confirm with the same club; until then, remind 2 days before the week (green) and 8 days before the month (higher levels).
- **Q4 (non-blocking):** should matches that are not billable (league, tournaments) also appear in the view, to keep the SZSP schedule complete? Proposed: yes, marked "not billable".

## Alternatives considered

| Alternative | Why not now |
|---|---|
| CSV or Excel export for import into SZSP | SZSP has no import; a file would only be read by a person, which the view does better |
| A browser extension or bot that fills SZSP | forbidden by the programme rules from 1 September 2026; needs the administrator's PZPN24 login; risks the school's certificate and grant |
| Nothing: schools keep entering twice | the deadline lock and automatic rejections cost certified schools money; no competitor helps here, so it is also a reason to choose Vereino |

## Sources

- Zasady i wytyczne 2026 – Grassroots (8 June 2026): https://pzpn.pl/public/system/files/site_content/635/7386-Za%C5%82.%203%20ZASADY%20I%20WYTYCZNE%202026%20-%20Grassroots.pdf
- Criteria valid from 1 September 2026: https://cdn.laczynaspilka.pl/cms2/prod/sites/default/files/2026-09/zalacznik_nr_1_-_kryteria_programu_certyfikacji_wazne_od_1.09.2026.pdf
- Programme rules valid from 1 September 2026: https://cdn.laczynaspilka.pl/cms2/prod/sites/default/files/2026-08/regulamin_programu_certyfikacji_dla_szkolek_pilkarskich_wazne_od_1.09.2026_3.pdf
- SZSP guides, green and silver level (October 2025): https://cdn.laczynaspilka.pl/cms2/prod/sites/default/files/2025-10/instruktaz_grassroots_-_poziom_zielony.pdf, https://cdn.laczynaspilka.pl/cms2/prod/sites/default/files/2025-10/istruktaz_elite_-_poziom_srebrny.pdf
- Monitoring visit scope: https://www.pzpn.pl/public/system/files/articles/11634/5859-Za%C5%82%C4%85cznik%20nr%204%20-%20Zakres%20Wizyty%20Monitoruj%C4%85cej.pdf
- Certified schools for 2026: https://www.mzpn.pl/zakonczono-proces-certyfikacji-szkolek-pilkarskich-pzpn-na-2026-rok/
- ProTrainUp integrations and training export: https://protrainup.com/en/integrations, https://protrainup.com/en/features/trainings
