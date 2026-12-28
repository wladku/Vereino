# Walkthrough: first evening of a new club and first sign-in of its families, E53 + E54 specs, 2026-12-22

**All of this is synthetic. Nothing here is evidence, and nothing satisfies the Definition of Ready.**

**Most consequential repeated hypothesis.** Guardians would not act on the invitation e-mail, or on the one reminder. In both runs, every guardian persona let the 48-hour link expire. What moved each of them was the coach, in person at training, combined with a rule that friendly attendance counts only in the app. If this is true, E53's activation depends on the coach's QR code and on a club rule, not on the bulk e-mail and the reminder.

**Real check needed next:** at the first club's launch, count how many guardians activated from the e-mail, from the reminder and from a coach's link or QR code. This is the A01 test the brief already plans; it would only need the channel split.

Stance: adversary (brief mode `own`)
Panel: 2 runs × 5 personas. Run 1: P01–P05. Run 2: P06–P10.
Basis: `.ai/specs/product-brief.md` (Target group, Problems, Key flows, with its quotations of non-public interview notes), the research files `2026-10-20-protopersonas.md`, `vpc-coach.md`, `vpc-parent.md` and `journey-current-state-parent.md`, and `docs/ops/clubs.md` §5. Evidence tiers: `[INTERVIEW]` (via the brief's quotations only), `[DOCUMENT]`, `[BENCHMARK]`, `[ASSUMPTION]`.
Subject: `.ai/specs/2026-12-19-vereino-club-start-checklist.md` (E54) and `.ai/specs/implemented/2026-12-19-vereino-family-invitations-after-import.md` (E53), walked through the excerpt [`subject-excerpt.md`](subject-excerpt.md).
Panel snapshot: [`personas.md`](personas.md) (both runs, with source tags)
Session: `.ai/analysis/synthetic-walkthroughs/2026-12-22-onboarding-e53-e54-session-001/`. The flow is "club start and family onboarding". The report sits under `.ai/analysis/` as issue #1880 asks, not under the skill's default `research/walkthroughs/`.
Composition: assumed. There is one persona per segment named by the brief and the specs (administrator, coordinator, coach, guardian who uses another club's app, guardian who barely cares). No data gives proportions.
Saturation: not reached. In the last three interviews (P08–P10), about 7 of roughly 40 topics were new, which is well above one in twenty.
Parity: skipped. The real interview notes are not in the repository, and the panel was built from the brief's quotations of them, so there is nothing held out.
Elapsed: personas and subject excerpt ~25 min; interviews and walks ~2 min (10 subagents in parallel, each 1–1.5 min); consolidation ~20 min; parity 0.
Not askable of this panel:
- A02, the treasurer's pain about overdue fees: not this flow.
- A03 and A04, other clubs' choices and facilities: about other clubs.
- A06, children in several organisations: not this flow.
- A08, a hosted instance: about the team's hosting, not a persona's past.
- A09, seeing who else is called up: raised unprompted by two guardians, but not asked.

## 🎯 Scope and limits

- **Medium:** a narrative walk, on paper, of the two specs' journeys and UI contracts. No app or prototype was opened, and no screen was judged.
- **Walks:** Part A (E54 J-CS01–J-CS03 and E53 J-FI01) by the administrator. Part B (E53 J-FI02, J-FI03) by the coordinator and the coach. Part C (E53 J-FI04 and the invitation) by the guardians.
- **Not walked:**
  - the operator's side (§2–4 of the runbook);
  - the club settings field for the reminder delay, beyond its existence;
  - the online payment keys;
  - what a guardian sees after signing in. No spec in scope describes it, so every persona recorded it as a missing case.
- **Interviewer notes that qualify the findings:**
  - The excerpt told the personas that the invitation e-mail's text "is not part of these specs". In code (`foundation/services/accounts.ts:98`, `:550`), the existing club invitation is sent as "<club> via Vereino" with the subject "Your invitation to {club}". Its body says "{club} created an account for you in Vereino, the app in which the club shares training sessions, attendance and news…". The E53 reminder's subject also starts with the club name. So the "is it really my club?" concern (M2) is partly answered by text the personas never saw; it stays a hypothesis about trust, not about missing information.
  - The guardian personas' reluctance to read club e-mail partly comes from persona lines. For P05 and P10 the line is `[ASSUMPTION]`; for P04 and P09 it is the `[INTERVIEW]` line about urgent news going through WhatsApp. Barrier B1 is therefore partly built into the panel and must be read with that bias.
  - Some answers retell a passage's episode as the persona's own (for example P10 Q2, the standing order). They are flagged and carry no finding. K4 rests only on the walk's step records.

## 🔍 Barriers that repeated

Ranking: B1, B2, B3 and B5 are tied (weight 4, spread 0). B4 is below them (weight 2, spread 0), but each run had only one administrator seat, so its weight is at the maximum that segment allows.

### B1. The invitation comes only by e-mail, with a 48-hour link, and would expire unread (tied first)

[SYNTHETIC]

Weight: 4 among guardians (P04, P05 in run 1; P09, P10 in run 2; spread 0). Four staff personas raised the same 48-hour concern from their side (P01, P02 in run 1; P06, P07 in run 2), for a total of 8 (4/4).
- **Step:** C1. The guardian's fast reaction was indifference or weariness: "I don't read club e-mail in the evening", and the link "runs out before I would see it". On reflection, the guardians' channel for anything urgent is the group chat.
- **Staff side:** P01 and P06 expect the expired links to come back to the administrator. P07 notes that a weekend tournament known only days ahead takes a guardian past 48 hours.
- **Touches:** A07 ("in-app notifications and e-mail reach guardians") and D09, plus the brief's own note under A07 that "a view the guardian checks themselves … matters more than notifications".
- **Real check:**
  - at the first club, the time from invitation to activation per guardian (`auth_users.created_at` and the first sign-in), and the share of links that expired unused;
  - ask 3–5 guardians how they last found out about a club e-mail and when they last opened one.

### B2. "14 of 18 joined" would be read at training as who is coming (tied first)

[SYNTHETIC]

Weight: 4 (P02, P03 in run 1; P07, P08 in run 2; spread 0).
- **Steps:** B1 and B2. The staff personas' goal is a head count: "how many children are coming", or "a squad that turns up — we sometimes travel with exactly 11". The counter sits on the group page they open before a session, and it counts children with an account.
- **Related confusion:** three personas noticed that the counts are children while the list shows parents (P02, P03, P08).
- **Touches:** DD-FI06, which defines a family as one child for exactly the coach's question ("whose parents are still missing?"). The coach personas asked a different question.
- **Real check:** show two coaches the group page as specified (a paper or staging screen) and ask what "14 of 18 joined" means, without explaining it first.

### B3. The coach would have nothing to do with "I never got the e-mail" or "No e-mail" (tied first)

[SYNTHETIC]

Weight: 4 (P02, P03 in run 1; P07, P08 in run 2; spread 0).
- **Step:** B3. The coach can only tell the parent "give the club an e-mail address". Nothing says where the parent sends it, and nothing lets the coach check whether an e-mail went out. The coach personas said the address would end up on their own phone, in Messenger, or forgotten.
- **Coordinator side:** both coordinators said these problems land on them by default.
- **Touches:** E53 non-goals (coaches never send), IL-D03.
- **Real check:** at the first club's launch week, ask coaches to note every "never got it" or "no e-mail" conversation at training and what happened to the address afterwards.

### B5. The one reminder would read as ignorable (tied first)

[SYNTHETIC]

Weight: 4 (P04, P05 in run 1; P09, P10 in run 2; spread 0).
- **Step:** C3. All four guardians read "This is the only reminder we send" as permission to let it go, not as a push. Three of them named 18:00 as a busy hour: on the way to training, giving lifts, at dinner. All four said the "Vereino" part of the sender or subject looked like an outside company. That last point is weakened by the note in *Scope and limits*: the subject starts with the club's name.
- **Touches:** REQ-FI05 and the "one reminder, never repeated" owner decision. This does **not** argue for more reminders. It questions the hour and the wording.
- **Real check:** at the first club, the reminder's delivery and activation within 48 hours of it (`foundation_deliveries` and sign-ins), compared with the first invitation.

### B4. Fixing missing data and creating coach accounts one person page at a time

[SYNTHETIC]

Weight: 2 (P01 in run 1; P06 in run 2; spread 0; one seat per run).
- **Steps:** A5 (11 with no e-mail, 7 with no birth date, 4 shared e-mails, each linked to a person page) and A8 (coach accounts per person).
- **Reaction:** both administrators said this is exactly the one-by-one work they will not do in launch week. Both sent the 96 and left the rest, or pushed them to coaches and the board.
- **Touches:** E53 risk "import sheets rarely hold guardians' birth dates" and Q-FI02 ("revisit after the first pilot import").
- **Real check:** the first pilot import's preview counts, which Q-FI02 already asks for, and the administrator's time spent on the "No birth date" tab.

## 📋 Missing cases that repeated

### M1. What the guardian sees after setting the password

[SYNTHETIC]

Weight: 5 (P03, P04, P05 in run 1; P09, P10 in run 2; spread 1).

None of the specs in scope says what the first screen is, whether an app has to be installed, or what the guardian gets: the time, the pitch with a map pin, who else is going, or the fee status. The personas' only stated result was "the family counts as joined", which is the club's goal, not theirs (see K4).

**Real check:** a moderated first sign-in with 3 guardians of the first club on staging: "you just set your password, find Saturday's gathering time".

### M2. How a guardian knows the e-mail is really from the club, and what happens if it lands in spam

[SYNTHETIC]

Weight: 5 (P02, P04, P05 in run 1; P09, P10 in run 2; spread 1).

The existing e-mail already names the club in the sender and the subject (see *Scope and limits*), so this is about trust and spam, not missing text.

**Real check:** ask guardians whether they found the invitation and where (inbox, spam, promotions), and whether they recognised the sender.

### M3. Guardians the club cannot invite are never told

[SYNTHETIC]

Weight: 4 (P04, P05 in run 1; P09, P10 in run 2; spread 0). P01 added that the administrator's widget does not show "no birth date" or "shared e-mail" guardians separately.

A guardian with no birth date or a shared address hears nothing, and silence reads as "nothing to do". Only the "no e-mail" case reaches the guardian, through a coach (B3).

**Real check:** at the first club, after the bulk send, ask the guardians in the "No birth date" and "Shared e-mail" tabs how and when they learned of the app.

### M4. On a shared address, which parent is "first"?

[SYNTHETIC]

Weight: 4 (P04, P05 in run 1; P09, P10 in run 2; spread 0).

Only the first guardian of a shared address is invited, "sorted by name". The personas said that may be the parent who does not handle football or does not drive that week. Nothing tells the second parent how to join.

**Real check:** in the first import, the number of shared-address pairs, and for a few of them, which parent handles the club.

### M5. Empty states on the phone give no reason and no next step

[SYNTHETIC]

Weight: 4 (P02, P03 in run 1; P07, P08 in run 2; spread 0).

"No families in your groups yet" and "Nobody to invite in this section" look the same whether everyone joined, everyone was left to the administrator, the group name did not match on import, or something is broken.

**Real check:** show coordinators and coaches both empty states and ask what they would do next.

### M6. The coordinator gets no count of the families held back for the administrator

[SYNTHETIC]

Weight: 2 (P02 in run 1; P07 in run 2; spread 0; one coordinator seat per run).

IL-D03 removes families with a child in another section or a parent with a staff role. Both coordinators said those are the families standing next to them at the hall. Both handed the names to the administrator over Messenger.

**Real check:** in the first multi-section club, the number of families IL-D03 leaves to the administrator per coordinator.

### M7. Nothing reaches the group chat

[SYNTHETIC]

Weight: 4 (P02, P03, P05 in run 1; P07 in run 2; spread 2).

Staff and guardians expect the call to join to show up in the group chat where everything else happens. The flow has no "share to the group" step for the invitation. The coach canvas once listed a "share to group" button.

**Real check:** at the first club, whether staff posted about the app in the group chat on their own, and whether activations rose after that post.

### M8. The administrator cannot read the invitation e-mail before sending it to 96 families

[SYNTHETIC]

Weight: 2 (P01 in run 1; P06 in run 2; spread 0).

Step A6. P01 feared mailing a hundred families by mistake. P06 wanted to see whether the e-mail mentions fees.

**Real check:** ask the first club's administrator, before the send, what they want to check in the e-mail.

### M9. No next step for a parent whose e-mail is already a login

[SYNTHETIC]

Weight: 2 (P01 in run 1; P06 in run 2; spread 0).

Step A7: the parent is listed with the reason, but nothing says what to do next.

**Real check:** the first send's `failed` list and the administrator's next action for each entry.

### M10. Import rows whose group does not match

[SYNTHETIC]

Weight: 2 (P01 in run 1; P06 in run 2; spread 0).

Steps A3 and A4. Nothing says how exact "matched by name" is, or what happens to rows that match no group or to a second import that fills gaps.

**Real check:** the first pilot import's unmatched rows.

## ⚠️ Contradictions with the brief

### K1. The coach in person and a club rule would move guardians, not the e-mail

[SYNTHETIC]

Weight: 4 (P04, P05 in run 1; P09, P10 in run 2; spread 0).
- **Baseline:** in both runs, every guardian let the invitation expire.
- **Coach's chat post (pressure a):** flipped P09 and partly P04. It did not move P05 or P10.
- **Day-5 reminder (pressure b):** flipped only P09, and late.
- **"Friendly attendance counts only in the app" (pressure c):** flipped all four. Each signed up at training, mostly with the coach's QR code.
- **Touches:** A01 (guardians will declare in Vereino) and A07. It also supports the brief's interpretation that "the club itself has to bring in a rule that parents answer only through the app".
- **Real check:** the A01 test at the first club, with activation split by channel (invitation, reminder, coach's link or QR), and whether the club announced such a rule.

### K2. The flow would make the coach and coordinator the ones who chase

[SYNTHETIC]

Weight: 4 (P02, P03 in run 1; P07, P08 in run 2; spread 0).

The QR code per parent during training, collecting addresses by word of mouth, and the families held back for the administrator would all fall on staff who said they will not take on extra work: "one more screen before a match", "pay demands for extra work", "won't handle passwords on top of grants". Under a board rule, two of them (P03, P08) would spend warm-up time chasing anyway.

**Touches:** the protopersona coach's "pain: parents write privately about everything", and the first-club note on few hands.

**Real check:** in launch week, ask the first club's coaches how much training time went to accounts.

### K3. The administrator would not send before the board makes the app the rule

[SYNTHETIC]

Weight: 2 (P01 in run 1; P06 in run 2; spread 0).

Both administrators sent the 96 invitations at baseline. Both flipped to holding the send when the board had not told parents to use the app (pressure a), at the risk of missing Monday's training.

**Touches:** the brief's interpretation "the board decides", and E54's success measure (no operator call in §5 steps 2–9). The real blocker may be a board decision, which the runbook does not list as a step.

**Real check:** ask the first club's administrator who decided that parents move to the app, and whether that was announced before the send.

### K4. "Set up" and "joined" are the club's success, not the persona's

[SYNTHETIC]

Weight: 4 (P01, P04 in run 1; P09, P10 in run 2; spread 0).

The administrator's success is "parents stop asking me". The guardian's is the right time and pitch, or who else is going for lifts. The flow ends at "KS Victoria is set up" and "the family counts as joined".

**Touches:** the brief's vision ("a small club runs the club, not Excel and Messenger") and the stop criterion D61, which counts weekly use, not accounts.

**Real check:** at the first club, two weeks after the launch, whether activated guardians come back (weekly sign-ins and declarations), as D61 will need.

## 🔍 Outliers

- **P10 (run 2), indifferent guardian.** The only persona that neither the e-mail, the reminder nor the coach's chat post moved at all. Only the coach in person, tying the app to the child playing friendlies, worked, and he signed up once and kept reading the chat. If this persona is common, E53's reminder adds nothing for that group.
- **P07 (run 2), coordinator with a grant report due.** Under that pressure he refused to open the app at all and sent the parent to the coach. This is the only case where a staff persona dropped the task entirely.
- **P06 (run 2), administrator who is also the treasurer.** He read the Fees and Online payment lines on the setup card as the tool "wanting to take over the money process", even though they are marked optional. The material holds one such treasurer (first-club note), so the reaction may matter more for adoption than its weight suggests.

## 🔁 Seen once, not reported as a finding

- **P01 (run 1):**
  - "0 of 8 required" next to ten lines confused them, and "First coach signed in" cannot be finished in one evening.
  - The "Create the groups first" hint sits on line 5, after the groups are already made.
  - Asking for the club's phone number clashes with "stop being the one everyone phones".
  - "Families imported: 118" next to preview tabs that add up to 120 confused them. The tabs count guardians and the result line counts families, but neither says so.
- **P06 (run 2):**
  - Nothing says what the bank account in settings is used for, or whether parents see it.
  - The optional lines stay "To do" for good and cannot be hidden.
- **P08 (run 2):** a new QR code kills the old link, so a parent says "the link doesn't work". This is already accepted in the E53 risk table.
- **P02 (run 1):** last season's sheet gave per-group sums for settlement; this gives none.
- **P09 (run 2):** the club itself bypasses its app (kit orders on WhatsApp), so why should families stick to it?
- **P04 (run 1):** do three sons mean one invitation or three?
- **P10 (run 2):** the address with a map pin. A wrong address once made the family late.

## 🧪 To confirm with real users

| # | Hypothesis | Personas / runs | Settles | Who to recruit | How |
|---|---|---|---|---|---|
| 1 | B1: e-mail with a 48-hour link expires unread | P04, P05 / 1; P09, P10 / 2 | A07, D09 | the first club's guardians (all) + 3–5 for a call | data: invitation → activation time, expired links; ask "when did you last open a club e-mail?" |
| 2 | B2: "n of m joined" read as attendance | P02, P03 / 1; P07, P08 / 2 | DD-FI06 wording | 2 coaches, 1 coordinator | show the group page, ask what the number means, before any explanation |
| 3 | B3: coach has no path for "never got it" or "no e-mail" | P02, P03 / 1; P07, P08 / 2 | E53 non-goal (coach never sends) | the first club's coaches | log of such conversations in launch week and what happened to each address |
| 4 | B5: the one reminder reads as ignorable; 18:00 is a busy hour | P04, P05 / 1; P09, P10 / 2 | REQ-FI05 wording and hour | the first club's guardians | data: activation within 48 h of the reminder vs the invitation; ask the ones who joined after it |
| 5 | B4: missing data fixed one page at a time | P01 / 1; P06 / 2 | Q-FI02, E53 risk | the first club's administrator | time spent on the "No birth date" and "No e-mail" tabs; the preview counts |
| 6 | M1: nothing says what a guardian gets after the password | P03, P04, P05 / 1; P09, P10 / 2 | A01 | 3 guardians | moderated first sign-in on staging: "find Saturday's gathering time" |
| 7 | M2: trust in the sender; spam | P02, P04, P05 / 1; P09, P10 / 2 | A07 | the first club's guardians | ask where they found the invitation and whether they recognised it |
| 8 | M3: guardians who cannot be invited are never told | P04, P05 / 1; P09, P10 / 2 | E53 scope | guardians in the "No birth date" and "Shared e-mail" tabs | ask how and when they learned of the app |
| 9 | M4: shared address invites the wrong parent | P04, P05 / 1; P09, P10 / 2 | E53 `shared_email` rule | 2–3 shared-address families | ask which parent handles the club |
| 10 | M5: empty states give no reason or next step | P02, P03 / 1; P07, P08 / 2 | E53 UI states | 2 coaches, 1 coordinator | show both empty states, ask what they would do next |
| 11 | M6: no count of families held back for the administrator | P02 / 1; P07 / 2 | IL-D03 in practice | the coordinator of a multi-section club | count per coordinator; ask what they did with those families |
| 12 | M7: the call to join never reaches the group chat | P02, P03, P05 / 1; P07 / 2 | A01, A07 | the first club's coaches | did staff post about the app in the chat; activations before and after the post |
| 13 | M8: invitation text not visible before sending | P01 / 1; P06 / 2 | E53 A6 step | the first club's administrator | ask, before the send, what they want to check in the e-mail |
| 14 | M9: no next step for an e-mail already used as a login | P01 / 1; P06 / 2 | E53 failure list | the first club's administrator | the `failed` list of the first send and what they did with each |
| 15 | M10: unmatched group names on import | P01 / 1; P06 / 2 | E54 order hint | the first club's administrator | unmatched rows in the first pilot import |
| 16 | K1: the coach in person plus a rule moves guardians, not the e-mail | P04, P05 / 1; P09, P10 / 2 | A01, A07 | the first club (all guardians) | activation split by channel (invitation, reminder, coach's link or QR); was a rule announced |
| 17 | K2: the flow makes staff the chasers | P02, P03 / 1; P07, P08 / 2 | coach and coordinator workload | the first club's coaches and coordinator | ask in launch week how much training time went to accounts |
| 18 | K3: the administrator waits for a board rule | P01 / 1; P06 / 2 | E54 success measure, the brief's "board decides" | the first club's administrator | ask who decided the move to the app, and whether it was announced before the send |
| 19 | K4: "set up" and "joined" are not the persona's success | P01, P04 / 1; P09, P10 / 2 | D61 | the first club | weekly return of activated guardians in the first two weeks |

## 📋 Proposed follow-ups (not filed)

Each is a proposal for the owner. None is a decision, and none is filed.

1. **E53, coach's counter wording (B2):** say what the number counts ("families with an account"), so it is not read as attendance. Catalogue text only.
2. **E53, "share to the group chat" for the invitation step (M7, K1):** a text and link the coach or administrator can paste into the group chat, as the coach canvas once listed. A spec question, because it touches what a link may carry (D44 rejects open join links).
3. **E53, a path for "I never got the e-mail" at training (B3):** the coach already has the QR code for invited guardians. For "no e-mail" and "no birth date", the question is whether the coach may pass the address to the administrator inside the app. This would be Ask First, because it touches who writes person data.
4. **E53, empty states with a reason (M5)** and **a count of families held back for the administrator on the coordinator's sheet (M6).**
5. **E53, a preview of the invitation e-mail on the bulk page (M8).**
6. **E53, the reminder hour and wording (B5):** check 18:00 and the "only reminder" sentence against the first club's activation data before production enablement (already gated by E55).
7. **Runbook `docs/ops/clubs.md` §5 (K3):** ask the club board to announce the move to the app before the administrator sends the invitations.
8. **Guardian first screen (M1):** describe or check what a newly activated guardian sees first. A usability check with real guardians, not a spec change by default.
9. **Brief:** add the channel split to the A01 test (row 16 above).

## 📝 Interviews

One transcript per persona and run in [`transcripts/`](transcripts/): `run-1-P01.md` … `run-1-P05.md`, `run-2-P06.md` … `run-2-P10.md`. Each holds the eight questions with fast and considered answers, feelings, adversary lines and grounding; the four yes/no answers; the decision simulation; the step records; and the topics. The persona subagents wrote their own transcript files (a small departure from the skill's "read-only" subagent). They received only their stripped persona block, their questions with the attached passages, and the subject excerpt.

### Acquiescence (four balanced past-behaviour yes/no questions)

Across both runs: 10 yes, 13 no, 17 "no basis" (40 asked). The yes share of the answered questions is 10 of 23, below one half, where the material would put it at about one half (two likely yes and two likely no). No acquiescence is reported. The 17 "no basis" answers show the material's gaps, mostly the coordinator's and the indifferent guardian's.

### Persona biases checked

- **Over-positivity:** none (the adversary stance). The opposite risk applies, and every finding rests on step records, not on objections alone.
- **One tool proposed by everyone:** the group chat (Messenger or WhatsApp) comes up in every transcript. This is the material, not a model habit: every source names it.
- **Everyone from the same place:** all personas come from the same few sources: two guardian accounts, two coordinator conversations and one prospective-club coach. P05 and P10 come from one guardian note (one voice twice), and P01 and P06 are assumption personas. The panel is thin for the administrator and the indifferent guardian.
- **Everyone equally engaged:** no. P05 and P10 barely care, and P07's grant pressure produced the one refusal.

## 📸 Evidence

This was a narrative walk with no screens. Nothing was opened in a browser.

---

Personas: .ai/specs/research/personas.md
Walkthrough: .ai/analysis/synthetic-walkthroughs/2026-12-22-onboarding-e53-e54-session-001/report.md
Runs: 2 runs × 5 personas; 19 findings survived every run; saturation not reached
Parity: skipped: the real interview notes are not in the repository and the panel was built from the brief's quotations of them
Hypotheses: 19 to confirm with real users
Next: om-spec-writing "E53 open questions from the synthetic walkthrough: counter wording, share to group chat, coach path for missing e-mails, empty states, invitation preview"
