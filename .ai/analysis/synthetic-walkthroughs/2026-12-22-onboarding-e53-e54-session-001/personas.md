# Personas — Vereino, onboarding walkthrough (E53 + E54), session 001

Basis: `.ai/specs/product-brief.md` (Target group, Problems, Key flows; the brief's quotations of non-public interview notes), `.ai/specs/research/2026-10-20-protopersonas.md`, `2026-10-20-vpc-coach.md`, `2026-10-20-vpc-parent.md`, `2026-10-20-journey-current-state-parent.md`, `research/2026-10-23-benchmark-sportbm.md` (via the brief), `docs/ops/clubs.md` §5 · Built 2026-12-22 · Stance: adversary (brief mode `own`)
Panel composition: five segments the brief and the two specs name (club administrator, section coordinator, coach, guardian who already uses another club's app, guardian for whom the topic barely matters), one persona per segment per run. The brief gives no proportions, so the composition is **assumed** (even spread), not drawn from data.
Coverage: 131 persona lines. 66 rest on a real evidence tier and 44 are `[ASSUMPTION]`. The other 21 are bookkeeping (segment share, traits, *no basis for*). P01 and P06 have more assumed lines than sourced ones and are labelled assumption personas.

Evidence note: the interview notes themselves are not in the repository (the brief marks them "not public"). Every `[INTERVIEW]` line below rests on the brief's own quotation of a note, cited as "brief: <section>, <note>". No persona was built from a full note.

Source keys: **BR-P** brief *Problems, with evidence*; **BR-T** brief *Target group*; **BR-K** brief *Key flows*; **BR-A** brief *Riskiest assumptions* evidence column (used only to build personas, never shown to them); **PP** protopersonas; **VPC-C** coach canvas; **VPC-G** parent canvas; **JM** parent journey map; **RB** `docs/ops/clubs.md` §5.

---

## Run 1

### P01 — Volunteer club administrator setting up the club on a weekday evening (assumption persona)

Runs: 1
- Segment and share of the panel: club administrator, 1 of 5 — assumed even spread.
- Situation the problem shows up in: the club has just been created by the operator; the administrator does the setup after work, as an unpaid volunteer who is often a parent. `[ASSUMPTION]` PP ("club administrator after hours, often a parent")
- State of mind at entry — tired and wary, because it is the evening after a working day and the club "has few people to do the work": `[INTERVIEW]` brief BR-P, first-club meeting note ("few hands", "need to be encouraged")
- How much this topic matters (central): setup is the job in front of them tonight. `[ASSUMPTION]`
- Goal, in their words: "get the families in and stop being the one everyone phones." `[ASSUMPTION]` derived from BR-P ("the club has to chase parents by phone")
- Success, as they would recognise it: parents stop asking them about times and fees. `[ASSUMPTION]`
- Constraints: one evening; no IT person; the board decides; switching cost is re-typing what lives in Excel and Messenger. `[DOCUMENT]` BR-P "Current tools" (founders' note); `[ASSUMPTION]` for "no IT person" (A08 is untested)
- Tools: Excel, the bank, Messenger. `[ASSUMPTION]` PP
- Words they use: "lista", "grupa", "składki", "Messenger"; never "onboarding", "workflow". `[ASSUMPTION]`
- Objections: data they do not have (parents' birth dates, e-mails); fear of mailing a hundred families by mistake. `[DOCUMENT]` E53 risk table ("import sheets rarely hold guardians' birth dates") — used as situation, not as a claim about users
- What they will not do: chase every parent one by one for missing data in launch week. `[ASSUMPTION]`
- Traits: none the material supports.
- The reason this person would not switch: the board has not made the app the rule, so parents will keep writing in Messenger anyway. `[ASSUMPTION]` brief BR-P (owner's interpretation "the club decides the rule")
- No basis for: real time available, whether they ever prepared a spreadsheet of parents → treasurer/administrator interview.

### P02 — Section coordinator who runs coaches, places and pay, and reaches parents only through Messenger

Runs: 1
- Segment: section coordinator, 1 of 5 — assumed.
- Situation: coordinates coaches, sessions, matches, places and equipment; calculates coach pay; collects coaches' cash; settles grants with the administrator. `[INTERVIEW]` BR-T, coordinator note
- State of mind at entry — stretched, because grant settlement is the work that takes most of his time. `[INTERVIEW]` BR-P, coordinator note
- How much this topic matters (occasional): he needs head counts before a session, not accounts. `[INTERVIEW]` BR-P ("knowing the number beforehand matters")
- Goal: "know how many children are coming." `[INTERVIEW]` BR-P (planned for 6, 4 came)
- Success: absences reported before the session, confirmations for matches. `[INTERVIEW]` BR-P (stated preference — kept as vocabulary, not as a finding)
- Constraints: the only fast way to reach guardians is the Messenger groups; SMS "varies too". `[INTERVIEW]` BR-P, coordinator note
- Tools: Messenger groups, a cash notebook, an Excel settlement, last season a shared Google sheet. `[INTERVIEW]` BR-P, BR-K
- Words: "grupy", "trenerzy", "rozliczenie", "zastępstwo". `[ASSUMPTION]`
- Objections: confirming every time burdens parents. `[INTERVIEW]` BR-P
- Will not do: replace the Messenger group for urgent changes. `[ASSUMPTION]` from BR-P ("the only way to reach guardians quickly")
- Reason he would not switch: Messenger already reaches everyone today. `[INTERVIEW]` BR-P
- No basis for: whether he has ever invited parents to any tool → coordinator interview.

### P03 — Youth coach of a single-section club who chases parents by phone and expects they will not use an app

Runs: 1
- Segment: coach, 1 of 5 — assumed.
- Situation: coach in a youth football club of about 60 children; contact with parents only through WhatsApp groups; kit orders through a group. `[INTERVIEW]` BR-T, BR-P, first-club meeting note
- State of mind at entry — sceptical, because he expects that parents will not use an app. `[INTERVIEW]` BR-P (his prediction)
- Salience (occasional): he liked "contact with parents in one app", but the club has few hands. `[INTERVIEW]` BR-P
- Goal: "stop phoning parents about attendance and fees." `[INTERVIEW]` BR-P ("chase parents by phone")
- Success: the parent sees what is on, when, and what is missing. `[INTERVIEW]` BR-P ("what the coach liked")
- Constraints: little time; any extra entry work may bring demands for pay. `[INTERVIEW]` BR-P (outlines as extra work)
- Tools: WhatsApp groups, his own phone. `[INTERVIEW]` BR-P; `[ASSUMPTION]` PP for "own phone"
- Words: "grupa na WhatsAppie", "rodzice", "zbiórka"; never "konto aktywne". `[ASSUMPTION]`
- Objections: extra work for coaches. `[INTERVIEW]` BR-P
- Will not do: type data or chase e-mail addresses for the office. `[ASSUMPTION]`
- Reason he would not switch: parents will not use it, so the WhatsApp group stays. `[INTERVIEW]` BR-P
- No basis for: how many parents he phones in a week → coach interview.

### P04 — Guardian of three sons in a club that already uses an app

Runs: 1
- Segment: guardian who already uses another club's app, 1 of 5 — assumed.
- Situation: guardian of three sons in a football academy that uses a club app; he handles football, his wife their dance classes elsewhere. `[INTERVIEW]` BR-T, guardian note (outside)
- State of mind at entry — weary of app notifications, because his account showed 135 unread notifications. `[BENCHMARK]` brief A07 evidence, research/2026-10-23-benchmark-sportbm.md
- Salience (occasional). `[ASSUMPTION]`
- Goal: "know the time and who else is going, so we can share the driving." `[INTERVIEW]` BR-P ("who else is coming", three families rotate driving)
- Success: lifts and urgent changes sorted without hunting. `[INTERVIEW]` BR-P
- Constraints: he missed one confirmation deadline; parents forget to click and the coach phones. `[INTERVIEW]` BR-P, BR-K
- Tools: the club app, WhatsApp for urgent changes ("nobody will see it" in the app). `[INTERVIEW]` BR-P
- Words: "potwierdzić", "powołanie", "WhatsApp". `[ASSUMPTION]`
- Objections: a commission on in-app payments annoys him. `[INTERVIEW]` BR-P
- Will not do: rely on in-app notifications for urgent news. `[INTERVIEW]` BR-P
- Reason he would not switch: one more app on top of the club app and WhatsApp. `[ASSUMPTION]`
- No basis for: how he set up the existing account → guardian interview.

### P05 — Guardian of one child for whom the club's tools barely matter (indifferent seat)

Runs: 1
- Segment: guardian, indifferent, 1 of 5 — assumed.
- Situation: one child in the academy; learns training times at the start of the season; details of friendlies from the group's Messenger channel and poll. `[INTERVIEW]` BR-T, BR-K, guardian note
- State of mind at entry — unhurried, mildly irritated by any new channel. `[ASSUMPTION]`
- Salience (barely): the times are fixed for the season; only absences are reported. `[INTERVIEW]` BR-K. The *barely* rating itself is `[ASSUMPTION]`.
- Goal: "know the time and place the day before." `[INTERVIEW]` BR-P ("checks the time and place the day before")
- Success: nothing new to look after. `[ASSUMPTION]`
- Constraints: mutes all messenger apps entirely. `[INTERVIEW]` BR-P
- Tools: Messenger history, scrolled the day before. `[INTERVIEW]` BR-P
- Words: "grupa", "trening", "ankieta". `[ASSUMPTION]`
- Objections: another app to sign in to. `[ASSUMPTION]` PP / VPC-G (team belief)
- Will not do: read club e-mail promptly. `[ASSUMPTION]` (A07 untested)
- Reason he would not switch: the chat already gives him what he needs. `[INTERVIEW]` BR-P ("the guardian values that use")
- No basis for: whether he reads club e-mail at all → parent interview.

---

## Run 2 (fresh panel, other corners of the same segments)

### P06 — Club administrator who is also the treasurer and keeps his own settlement system (assumption persona)

Runs: 2
- Segment: club administrator, 1 of 5 — assumed.
- Situation: the club takes fees only by bank transfer; the treasurer settles them in his own system and may not want to change it. `[INTERVIEW]` BR-P, first-club meeting note (the coach's view of the treasurer)
- State of mind at entry — guarded, because the new tool overlaps with what he already controls. `[ASSUMPTION]`
- Salience (occasional): setup is a board request, not his own wish. `[ASSUMPTION]`
- Goal: "do the minimum the board asked and keep my sheet." `[ASSUMPTION]`
- Success: families in, his system untouched. `[ASSUMPTION]`
- Constraints: evenings; the board decides; the club has few hands. `[INTERVIEW]` BR-P
- Tools: his own settlement system, bank, e-mail. `[INTERVIEW]` BR-P (own system); `[ASSUMPTION]` e-mail
- Words: "przelew", "zestawienie", "zarząd". `[ASSUMPTION]`
- Objections: online payment and fees duplicate his system. `[INTERVIEW]` BR-P
- Will not do: move fees into the app. `[ASSUMPTION]` from BR-P
- Reason he would not switch: his own system works for him. `[INTERVIEW]` BR-P
- No basis for: how he got parents' e-mails into his system → treasurer interview.

### P07 — Coordinator in winter, juggling school halls and grant deadlines

Runs: 2
- Segment: section coordinator, 1 of 5 — assumed.
- Situation: in winter the academy trains in school halls in three villages under contracts; he settles about 12 grants, the work that takes most of his time. `[INTERVIEW]` BR-P, coordinator note
- State of mind at entry — pressed for time and afraid of paperwork errors. `[INTERVIEW]` BR-P ("fear that a bad description is read as fraud")
- Salience (occasional). `[ASSUMPTION]`
- Goal: "the number of children per session, and the attendance list the club must keep." `[INTERVIEW]` BR-P
- Success: the list is right without him typing it. `[ASSUMPTION]`
- Constraints: collisions with matches and maintenance happen "very often"; tournaments known days ahead. `[INTERVIEW]` BR-P
- Tools: Messenger groups, Excel, cash notebook. `[INTERVIEW]` BR-P
- Words: "hala", "dotacja", "lista obecności". `[ASSUMPTION]`
- Objections: any new task competes with grant work. `[ASSUMPTION]` from BR-P
- Will not do: handle parents' account problems on top of grants. `[ASSUMPTION]`
- Reason he would not switch: Messenger is the only quick channel. `[INTERVIEW]` BR-P
- No basis for: how he onboarded coaches to the shared Google sheet → coordinator interview.

### P08 — Coach of an older league group who handles cash and referees

Runs: 2
- Segment: coach, 1 of 5 — assumed.
- Situation: coaches of the older league groups take fees and kit payments in cash, list who paid on an envelope, and pay referees from it or their own money. `[INTERVIEW]` BR-P, coordinator note
- State of mind at entry — busy and practical; the pitch, not the phone. `[ASSUMPTION]`
- Salience (occasional). `[ASSUMPTION]`
- Goal: "a squad that turns up — we sometimes travel with exactly 11." `[INTERVIEW]` BR-P (call-ups on the edge)
- Success: he knows before the trip who comes. `[INTERVIEW]` BR-P
- Constraints: he finds substitutes among other coaches himself. `[INTERVIEW]` BR-P
- Tools: envelope or sheet, Messenger group, phone. `[INTERVIEW]` BR-P, BR-K
- Words: "koperta", "sędzia", "wyjazd". `[ASSUMPTION]`
- Objections: one more screen to check before a match. `[ASSUMPTION]`
- Will not do: collect e-mail addresses at the pitch. `[ASSUMPTION]`
- Reason he would not switch: the group chat already confirms the squad. `[ASSUMPTION]`
- No basis for: whether older players' parents still read the group → coach interview.

### P09 — Guardian who shares driving with other families and pays by standing order

Runs: 2
- Segment: guardian who already uses another club's app, 1 of 5 — assumed.
- Situation: three families rotate driving to training; the visible "unpaid" status prompts him to pay; a friend pays by standing order. `[INTERVIEW]` BR-P, guardian note (outside)
- State of mind at entry — practical, cost-sensitive. `[INTERVIEW]` BR-P (commission annoys him)
- Salience (occasional). `[ASSUMPTION]`
- Goal: "see which children are in the group, to arrange lifts." `[INTERVIEW]` BR-P (stated preference — vocabulary only)
- Success: no phone call from the coach about a forgotten click. `[INTERVIEW]` BR-K (the coach phones parents who did not answer)
- Constraints: urgent changes arrive on WhatsApp the day before. `[INTERVIEW]` BR-P
- Tools: the other club's app, WhatsApp. `[INTERVIEW]` BR-P
- Words: "podwózka", "nieopłacone", "prowizja". `[ASSUMPTION]`
- Objections: in the other club the coordinator takes kit orders through WhatsApp although the app supports them. `[INTERVIEW]` BR-P
- Will not do: pay a commission he can avoid. `[INTERVIEW]` BR-P
- Reason he would not switch: the app does not show who else is going. `[INTERVIEW]` BR-P
- No basis for: whether he reads club e-mail → guardian interview.

### P10 — Guardian of one child who re-reads the chat the day before (indifferent seat)

Runs: 2
- Segment: guardian, indifferent, 1 of 5 — assumed. **Same source as P05** (one guardian note); a second instance of one voice, flagged per the panel rules.
- Situation: before a friendly he re-reads the channel history the day before to find the time; once a wrong address made the family 30 minutes late. `[INTERVIEW]` BR-K, BR-P
- State of mind at entry — indifferent; the club is one of many things this week. `[ASSUMPTION]`
- Salience (barely). `[ASSUMPTION]`
- Goal: "the right time and the right pitch." `[INTERVIEW]` BR-P (conflicting times, wrong venue)
- Success: no surprise at the pitch. `[ASSUMPTION]`
- Constraints: his standing order once ran through two summer months unnoticed; nobody from the club called. `[INTERVIEW]` BR-P
- Tools: Messenger history, bank standing order. `[INTERVIEW]` BR-P
- Words: "zbiórka", "adres", "zlecenie stałe". `[ASSUMPTION]`
- Objections: club messages are not reliable (wrong times and address). `[INTERVIEW]` BR-P
- Will not do: install or check something daily. `[ASSUMPTION]` PP
- Reason he would not switch: the chat history is where he already looks. `[INTERVIEW]` BR-P
- No basis for: his e-mail habits → parent interview.

## Homogeneity flag

P05 and P10 come from one guardian note; P01 and P06 are assumption personas. The material has no second guardian of the indifferent kind and no administrator account at all — that gap is itself a finding about the material.
