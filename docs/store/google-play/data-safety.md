# Google Play Data safety answers — draft

Draft answers of the Data safety form of the app "Vereino" (`org.vereino.app`), Google Play spec DD-GP10, REQ-GP12,
BR-GP4, #1194. The owner enters them in Play Console → *Policy and programs → App content → Data safety*.

> ⚠ **Lawyer batch (Q-GP11, Q-GP12).** Every answer below is a draft for the lawyer: the data types, the purposes, the
> "not shared" answer, children's data entered by clubs and guardians, and wards' own logins from 16. The closed test
> may use the draft; the production release waits for the lawyer's confirmation. Record the confirmed version here in
> the same pull request that changes Play Console.

## How the app handles data

The app is a Trusted Web Activity: every screen is the Vereino web app at `app.vereino.org` and the club addresses
`{club}.vereino.org`, opened in Chrome. The Android package itself stores nothing and collects nothing; everything
below is what the web app handles, the same in the app and in a browser.

- **Roles.** Each club is the controller of the data it keeps about its members, guardians and staff; Vereino processes
  that data on the club's behalf as its processor (data processing agreement, GDPR art. 28). Vereino is the controller
  only of the data needed to run the service: sign-in and security records, technical logs and correspondence with the
  operator. The Vereino privacy policy (`https://app.vereino.org/privacy`) says the same and links to each club's notice.
- **Who uses it.** Adults: members, parents and guardians, coaches and club staff. The listing targets 18 and over
  (BR-GP4). Clubs and guardians enter children's data (players under 18); a ward may get an own login from 16 by
  default (R10, D-022; never under 13).
- **Service providers** (processing on Vereino's behalf, not "sharing" in Google's sense): hosting and database
  (EU), transactional e-mail, the browsers' push services (Google Firebase Cloud Messaging for Chrome on Android), and
  the club's own payment provider (Stripe) when the club takes online payments.

## Overview answers

| Question | Answer | Why |
|---|---|---|
| Does your app collect or share any of the required user data types? | **Yes** | the web app collects account and club data |
| Is all of the user data collected by your app encrypted in transit? | **Yes** | HTTPS only (HSTS, TLS on every host) |
| Do you provide a way for users to request that their data is deleted? | **Yes** | in the app: Profile → "Usuń konto" (phase 2, #1192); on the web: `https://app.vereino.org/account-deletion` |
| Delete account URL | `https://app.vereino.org/account-deletion` | public, no sign-in (REQ-GP07) |
| Is your app's data collection optional for users? | per type below | — |
| Independent security review | No | — |

## Data types

Collected = sent off the device to Vereino's servers. Shared = **No** for every type (service providers above only).
Processing is not ephemeral for any type: the club keeps the records under its retention rules.

| Category | Data type | Collected | Required or optional | Purposes | Notes |
|---|---|---|---|---|---|
| Personal info | Name | Yes | Required | App functionality, Account management | members, guardians, children; entered by the club or the guardian |
| Personal info | Email address | Yes | Required | App functionality, Account management, Developer communications | sign-in, invitations, club e-mails |
| Personal info | Phone number | Yes | Optional | App functionality | the club's contact list |
| Personal info | Address | Yes | Optional | App functionality | the member's address, when the club keeps it |
| Personal info | Other info | Yes | Required | App functionality | date of birth (age groups), guardianship, roles in the club |
| Financial info | Purchase history | Yes | Optional | App functionality | club fees charged and paid; card data stays with the club's payment provider |
| Health and fitness | Health info | Yes | Optional | App functionality | the expiry date of a player's sports medical certificate, when the club records it (⚠ lawyer) |
| Messages | Other in-app messages | Yes | Optional | App functionality | club threads, announcements, replies |
| Photos and videos / Files and docs | Files and docs | Yes | Optional | App functionality | documents and attachments a club or member uploads |
| App activity | Other user-generated content | Yes | Optional | App functionality | attendance reports, confirmations, absence notes |
| App activity | App interactions | Yes | Required | Fraud prevention, security, and compliance | the audit log of changes in the club |
| App info and performance | Crash logs, Diagnostics | Yes | Required | App functionality, Analytics (operations only) | server error reports and technical logs; no third-party analytics or advertising SDK |
| Device or other IDs | Device or other IDs | Yes | Optional | App functionality | the push subscription endpoint of the device, only when the person turns notifications on (D-053) |

Not collected: location (approximate or precise), web browsing history, contacts, calendar events, audio, photos taken
by the camera, installed apps, advertising ID. The app shows no ads and has no in-app purchases.

## Account deletion (Google Play's account deletion requirements)

- **In the app:** Profile → "Usuń konto" (`/club/profile/delete-account`, DD-GP06, phase 2 #1192). It deletes the login
  at once: sessions, API tokens, Google and Facebook links, push subscriptions and the account itself; a ticked box
  files a request to the club to erase the person's club data.
- **On the web:** `https://app.vereino.org/account-deletion` explains the steps without sign-in and names the operator's
  contact e-mail for a person who cannot sign in (REQ-GP07).
- **What is kept and why** (Play allows retention with a disclosed reason): the club keeps its own records of the
  person — payments under accounting law, attendance and membership history — under its retention rules, until the club
  erases them (DD-L06, DD-L07). ⚠ The wording is part of the lawyer batch (Q-GP11).
