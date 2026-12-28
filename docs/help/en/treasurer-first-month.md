# The treasurer's first month

You are the club's treasurer. In Vereino you keep the fees, the charges, the bank statements and the cash. Your
admin panel shows the dashboard and **Finance** only; people, groups and the club settings stay with the club
administrator.

## Sign in

1. The club administrator gives you the role **Treasurer** and creates your account. Open the invitation e-mail and
   choose **Open the invitation**, then **Set your password**. The link is valid for 7 days; if it has expired, ask
   the administrator to choose **Send the invitation again**.
2. Your role signs in with a second factor: after the password, **Check your e-mail** asks for the six-digit code
   from the e-mail (valid 10 minutes). Enter it and choose **Sign in**; **Send a new code** if it did not arrive.

## Week 1: fees and settings

- **Fees and discounts** (`/backend/payments/fees`): **Add fee schedule** for each fee, then on the **Discounts** tab
  **Add discount rule** (for example siblings).
- On the **Coaches and payments** tab, under **Automatic charges and reminders**: **Generate the month’s charges
  automatically** and its **Day of the month** (1–28; the 1st unless you change it), and **Remind payers of overdue
  charges** (the day after the due date, then every 7 days, at most 4 times). Both are on for a new club. The same
  tab sets what coaches may do with fees and the online payment methods.

## Week 2: charges

**Charges** (`/backend/payments/charges`) lists every charge. The tabs **Overdue**, **Without payer** and
**To refund** show what needs you.

- **Generate period** creates the month's charges by hand. Existing charges are skipped, so it is safe to run again.
  **Generations** lists every run; **Undo** cancels the run's charges that are still open.
- **Add charge** adds a single charge, for example a tournament fee.
- Open a charge to **Record payment** received as **Cash** or **Transfer**, or to **Cancel charge** with a reason.
  An online payment can be returned with **Refund**.
- **Export CSV** downloads the list for the accounts.

A charge **Without payer** cannot be paid: ask the club administrator to add the child's payer.

## Week 3: bank statements

On **Bank statements** (`/backend/payments/bank`) import the bank's file under **Import a statement** (CSV or MT940,
up to 2 MB) and choose **Import**. Transfers with the payer code and the exact amount are recorded at once if
**Automatically record confident matches** is on. **To confirm**: check the match and **Confirm**. **Unmatched**:
**Assign** a payer, or **Skip** a transfer that is no fee. **Undo** reverses a decision.

## Week 4: cash

You take cash on your phone with a numbered receipt on **Accept cash** (`/club/cash`). Coaches collect cash for their
groups; when a coach hands it over, you are notified: confirm it on **Handovers to confirm** (`/club/cash-handovers`) or
in the panel on **Cash to settle** (`/backend/payments/cash-custody`) with **Accept handover**.

## Also yours

- **Order campaigns** (`/backend/payments/orders`): kit order forms, **New order form**, **Remind everyone**.
- **Online payment** (`/backend/payments/online`): the club's own Stripe keys; the page lists the steps, then
  **Check and save**.

## What payers see

Guardians see their charges on **Payments** (`/club/payments`): they pay online with **Pay** and the amount (with the
methods you allow, once the Stripe keys are saved) or use **Pay by bank transfer**, which shows the club's account and
their payer code for the transfer title.

[Back to the index](README.md) · [Polska wersja](../pl/treasurer-first-month.md)
