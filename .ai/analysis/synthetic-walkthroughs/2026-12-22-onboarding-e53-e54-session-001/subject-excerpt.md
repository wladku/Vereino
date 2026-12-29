# Subject excerpt: the first evening of a new club and the first sign-in of its families

This file is the subject the personas walk. It is an excerpt of two specs (UI and journeys, edge cases, decisions in play), written as what a person in the club would meet. It holds no product goals, assumptions or hypotheses.

Sources: `.ai/specs/2026-12-19-vereino-club-start-checklist.md` (E54; journeys J-CS01…J-CS03, UI contracts, DD-CS01…DD-CS07, risks) and `.ai/specs/implemented/2026-12-19-vereino-family-invitations-after-import.md` (E53; journeys J-FI01…J-FI04, UI contracts, DD-FI01…DD-FI10, risks). The example club is the fictional KS Victoria.

## Part A — The club administrator sets up KS Victoria (desktop, the club's panel)

Before this evening the operator (the person who runs the service for several clubs) created the club and sent the administrator an invitation e-mail.

- **A1. First sign-in.** The administrator signs in from the invitation and lands on the panel's dashboard. One card is titled **"Start of the club"**. It says "0 of 8 required steps done" with a progress bar, and lists ten lines in a fixed order:
  1. Club settings (short name, bank account, contact phone)
  2. Sections and places
  3. Season (and age categories)
  4. Groups
  5. Families — import the spreadsheet. Hint under the line: "Create the groups first; they are matched by name."
  6. Fees — marked **Optional**
  7. Online payment — marked **Optional** (card or BLIK through a payment provider; needs keys from the provider)
  8. Coaches with an account
  9. Club page published (a public page of the club)
  10. First coach signed in

  Each line is a link to the page where that step is done, with a badge "Done" or "To do". Open lines are not moved to the top; the order is the advice. There is nothing to tick by hand: a line turns done when the club's data shows it (for example, one active group makes "Groups" done).
- **A2. Settings.** They click Club settings, fill the short name "KS Victoria", the bank account and the phone, save, and go back. The line now shows Done (the card refreshes when the dashboard opens, or with its refresh button).
- **A3. Working down the list.** Sections and places; a season; groups. "Done" rules are minimums: one section and one place make "Sections and places" done even if the club has five.
- **A4. The import.** On the import page the administrator uploads the club's spreadsheet of children and parents (columns such as child name, birth date, group, guardian name, guardian e-mail, guardian birth date). Groups must exist first or the "group" column matches nothing. After the commit, the result page says "Families imported: 118 — **Invite families**".
- **A5. The invitation page** (new page "Invitations" under People). It opens with "Whole club" selected (a section or a single group can be chosen instead). A preview shows six tabs, each a list of names with the children's first names and groups (no e-mails or phones shown):
  - Will be invited: 96
  - No e-mail: 11
  - No birth date: 7 (an account needs the parent's birth date; the club's sheet often lacks it)
  - Shared e-mail: 4 (two parents with one address; only the first is invited, the second must give their own address)
  - Already invited: 0
  - Already joined: 2

  The "No e-mail" and "No birth date" tabs link each parent to their person page, so the administrator can fill the data and come back.
- **A6. Send.** They click **Send 96 invitations** and confirm in a dialog: "96 guardians get an invitation e-mail now. A reminder follows once after 5 days to those who have not joined." A progress bar advances in steps. The result reads "96 invited, 0 failed".
- **A7. When something goes wrong.**
  - The network fails mid-way: the bar stops with **Try again**; a new preview shows the ones already sent as "Already invited", so nobody gets two invitations.
  - "Too many invitations this hour; try again in N minutes" (at most 600 per club per hour).
  - "Another invitation is being sent; try again in a moment" (another administrator is sending at the same time).
  - A parent whose e-mail is already used as someone's login is listed with the reason; the rest are not affected.
- **A8. Coaches.** "Coaches with an account" turns done when a person who coaches a group has an account; "First coach signed in" when one of them has signed in once. The administrator creates coach accounts on each person's page.
- **A9. Finished.** When all eight required steps are done (fees and online payment do not count), the card folds to one line: "KS Victoria is set up", with "Show steps". The card itself cannot be removed from the dashboard.
- **A10. Failure states of the card.** If one part of the system does not answer in time, its lines show "Could not check — Refresh to try again"; the other lines still show, and the card does not fold while a required line is unknown. A module the club has switched off (for example payments) simply has no lines.
- **A11. Dashboard widget "families joined".** The administrator's dashboard also gets a card with, per group, how many families have joined, are invited, were not invited yet, or have no e-mail. A row opens the invitation page with that group selected.
- **A12. Setting.** In club settings: "Reminder to families who have not joined (days, 0 = none)", default 5.

Not described by the specs: what the operator does if the administrator gets stuck; any help text beyond the one-line hints; what the families' invitation e-mail says (it is the club's existing invitation e-mail); what a parent sees after signing in.

## Part B — Coordinator and coach on the phone (`/club`, the member area)

- **B1. Coach at training.** The coach of "Orliki 2016" opens his group page. Next to the existing **Invite families** link it says "14 of 18 joined". He taps it.
- **B2. Counter card.** The Invitations page shows a card: Joined 14 · Invited 3 · Not invited 0 · No e-mail 1. Below it, the existing list of invited parents who have not joined yet. Tapping a parent opens a sheet with a personal QR code / link the coach can show on the spot (a new link replaces the old one). The numbers are counts of children: a child counts as joined when at least one guardian has an active account.
- **B3. No e-mail.** "No e-mail 1" explains why one family is missing from the list; the coach tells the parent to give the club an e-mail address. The coach cannot send invitations himself.
- **B4. Coordinator invites a section.** The coordinator of the football section opens Invitations, picks the section and taps **Invite families (12)**. A bottom sheet shows the counts and the twelve names, with **Send**. Result: "12 invited". Parents whose child is also in another section, or who themselves hold a staff role in the club, never appear in the coordinator's list; they are the administrator's.
- **B5. Empty states.** "No families in your groups yet"; "Nobody to invite in this section".

Not described: what the coach does for a parent who says the e-mail never came; whether staff can see who opened the e-mail; any message to the group chat.

## Part C — The guardian (phone, e-mail)

- **C1. Invitation e-mail.** After the administrator sends, each parent gets the club's invitation e-mail with a link to set a password. That link works for 48 hours. (The e-mail's text is not part of these specs.)
- **C2. Setting the password.** The parent opens the link and sets a password; the account is active and the family counts as joined.
- **C3. Reminder.** Five days after the invitation (the club's setting), a parent who has not set a password gets, at 18:00, one e-mail: subject "KS Victoria is waiting for you in Vereino", one button **Set your password**, opening a personal page of the club (link valid 7 days), and the sentence "This is the only reminder we send." No second reminder is ever sent to that person.
- **C4. Who is not reminded.** A parent who was never invited (no e-mail, no birth date, shared e-mail) gets nothing. A parent whose personal link a coach handed over recently is not sent a new one until that link has expired.
- **C5. Shared address.** If two parents share one e-mail address, only one is invited; the other needs their own address.

Not described: what the parent sees after setting the password (the first screen), whether there is an app to install, what happens if the e-mail lands in spam, and how the parent knows the e-mail is really from their club.
