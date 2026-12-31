# The administrator's first evening

You are the club administrator of a new club. In one evening you set up the club so that the coaches can run their
sessions and the families can join. Do the steps in this order: each one needs the one before it.

You need: a computer, the club's bank account number and phone number, and the club's spreadsheet of players and
their parents (CSV or XLSX).

## 1. Sign in

1. Open the invitation e-mail and choose **Set up your password**. The link is valid for 48 hours; if it has expired,
   ask the person who created the club for a new one.
2. Set the password, then sign in with it. **Check your e-mail** asks for the six-digit code from the e-mail: enter it
   and choose **Sign in**. The admin panel opens with the dashboard.
3. The **Start of the club** widget on the dashboard lists the steps below, each with **To do** or **Done**. Click a
   step to open its page. Come back to the dashboard to see what is left.

## 2. Club settings

On **Club settings** (`/backend/club/settings`) fill in at least the short name (for example "KS Victoria") and the
bank account (26 digits; payers see it). Add the club's own consent texts and the links to the rules and the privacy
policy if you have them. The club phone is on the **Publication** page (`/backend/club/publication`).

## 3. Sections and places

Add at least one section (`/backend/club/sections`, for example "Football") and one place where the club trains
(`/backend/club/places`, for example "Victoria Stadium, pitch 2").

## 4. Season and age categories

Add the current or the next season (`/backend/groups/seasons`). Check the age categories
(`/backend/groups/age-categories`); a football club starts with the PZPN categories.

## 5. Groups

Create one group per team or training group (`/backend/groups/groups`), with its age category, for example "U11
Orlik". Create all groups **before** the import: the import finds a child's group by its name.

## 6. The training schedule

For each active group add its regular training: **Classes** › **Activities** › **New activity**
(`/backend/activities/activities/create`), for example "U11 Orlik training, every Tuesday 17:00–18:30, Victoria
Stadium, pitch 2". Before saving you see the sessions of the next 16 weeks and their conflicts. A one-off tournament
or match does not count. Do this **before** you invite the families: a parent who signs in sees the club's calendar,
and an empty one gives them no reason to come back. The step is done once every active group has a regular
activity.

## 7. Families: import the spreadsheet

On **Families — import the spreadsheet** (`/backend/people/imports`):

1. Upload the file: CSV or XLSX, at most 5 MB and 1,000 rows, one row per child. The columns hold the child and up to
   two guardians (first name, last name, birth date, PESEL, the club's own identifier, e-mail, phone) and the group
   name. Polish and English column headers are recognised.
2. Check the suggested column mapping.
3. Read the preview. Every row is **New**, **Matched** (the person already exists), **To review** (you decide:
   match, create or skip) or **Error** (the column is named: fix the sheet and upload it again).
4. Commit. The people, their guardians and the group memberships are created.
5. Check the people before you invite the families. A wrong or doubled sheet can be taken back with **Undo import**
   on the import's page, but only until the families are invited: an invited guardian has an account, also before
   the first sign-in, and the import can no longer be undone.

Uploading the same sheet again with the identifier column matches the people instead of creating them twice. You can
also add a child by hand on **People**. When the club may already have that person (same name and date of birth,
same e-mail or same phone), the form shows "This person may already be in the club" with the matching records: open
them and check before you save. It is only a warning: if it is someone else, save.

## 8. Invite the families

After the import, **Invite families** (`/backend/people/invitations`) sends the club's invitation e-mail to the
guardians of the children in groups, in one step. Choose the whole club, sections or groups, check the tabs (no
e-mail, no birth date, shared e-mail, already invited) and send. Guardians who are already invited or have joined get
nothing. Send the families the [guardian's guide](guardian-first-sign-in.md).

## 9. Fees and online payment (optional)

If the club collects fees through Vereino, add the fees and discounts (`/backend/payments/fees`). The first charges
are made on the generation day (the 1st of the month unless you change it). Card and BLIK payments need the club's
own Stripe account (`/backend/payments/online`); the page explains which keys to copy.

## 10. Coaches

For each coach:

1. Open the coach's person record (from the import, or **People** › create a new person).
2. Add the coach to their group: on the group's **Roster** tab choose **Add to roster** with the role **Coach** or
   **Assistant coach**.
3. On the person's **Account** tab enter the e-mail for the invitation and choose **Create account**. The coach gets
   the invitation e-mail.

If a coach did not get the e-mail or it expired, **Send the invitation again** on the same tab sends a new personal
link, valid for 7 days. Send the coaches the [coach's guide](coach-at-training.md).

## 11. Publish the club page

On **Publication** (`/backend/club/publication`) switch on **Publish the club page** and the blocks you want, then
**Save publication**. The page is then at the club's address and families can find the club.

## Fixing a mistake

- A wrong file in the import: before you commit, **Cancel the import**; nothing is saved. After the commit, and
  before you invite the families, **Undo import** on the import's page removes what it created. Once the families
  are invited the undo is refused with "The person has an account": correct that person by hand, or use **Leaving
  the club** on their **Leaving** tab.
- A person created by mistake: on the person's **Leaving** tab, under **Created by mistake?**, choose
  **Delete person**. Only a person without any history in the club can be deleted; otherwise the panel lists what
  holds the person, each with **Open**. You can undo a deletion from the history of changes.
- A wrong login e-mail: on the person's **Account** tab choose **Change login e-mail**. An account that is not
  activated yet gets the invitation at the new address, and the old link stops working.
- An account that must stop at once: **Block** on the **Account** tab signs the person out; **Unblock** lets them back.
- Someone who can no longer pass the second factor (Google, or the e-mail code): after you have verified them, for
  example by calling back the number on their record, choose **Reset second factor** on their **Account** tab.
- A session cancelled by mistake: open it in the admin panel and choose **Restore session** (before its end time). A
  session closed too early: **Reopen session**. Both ask for a reason. Only you can do this, not the coach or the
  coordinator.

## Done

When the first coach has signed in, every required step shows **Done** and the widget folds to one line ("KS Victoria
is set up."). **Show steps** opens the list again.

[Back to the index](README.md) · [Polska wersja](../pl/administrator-first-evening.md)
