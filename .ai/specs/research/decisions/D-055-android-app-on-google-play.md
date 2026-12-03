---
number: D-055
date: 2026-12-03
owner: Władek Kuć
source: the owner's question of 2026-12-03 about what Vereino needs to appear on Google Play and the App Store, Claude Code's answer, and the owner's instruction to prepare a decision for Google Play only, without the App Store, because of its cost ("przygotuj ale bez apple bo drogo"); the publisher account is the owner's choice, recorded outside this repository
status: confirmed (direction and rules, owner 2026-12-03: "Tak, zatwierdzam") / open (store origin, account deletion and the store forms, settled in the spec)
supersedes: none; narrows N12 further (after D-045) and adds to D-045
---
# D-055 Vereino on Google Play as an Android app that packages the installed web app; no App Store

## Context

- D-045 made Vereino an installable web app. It kept a native app out (the rest of N12) and set a review "when a native app is requested".
- D-053 (open PR) brings push notifications to the installed web app. A Google Play app packaged from the web app can deliver the same notifications.
- Clubs and guardians look for apps in the store. "Find Vereino on Google Play" is easier to say at a club meeting than "open the site and add it to the home screen".
- A store app does not need a second code base. A Trusted Web Activity (TWA) shows the installed web app full screen inside a small Android package. Google Play accepts such apps when the site proves it belongs to the app (Digital Asset Links).
- The App Store asks for a yearly developer fee, a Mac build and native features beyond a wrapped site (Apple's minimum functionality rule), plus Sign in with Apple because Vereino offers Google and Facebook sign-in. That is real extra work and cost for a small share of phones in the target group. On an iPhone the installed web app already works (D-045), and web push works on iOS 16.4 and later (D-053).

## Decision

1. **One Android app "Vereino" on Google Play**, packaged as a TWA from the installed web app (D-045):
   - no second code base: screens, rules and data stay the web app's;
   - one app for all clubs; the club is chosen at sign-in, and the club's name and logo show inside;
   - the site proves ownership with `/.well-known/assetlinks.json`;
   - the signing key is kept under Play App Signing, with the upload key stored like other production secrets;
   - push notifications from D-053 reach the app through the browser's notification delegation, with no separate push service.
2. **No App Store.** iPhone users keep the installed web app with the "Add to Home Screen" hint (D-045) and web push (D-053). Review this when a club asks for it or a native feature needs it.
3. **The store listing is for adults.** The target audience is guardians, coaches and club staff. The app is not directed at children; children's data in clubs is described honestly in the Data safety form.
4. **What the store requires must also work in the web app:**
   - deleting one's own account from inside the app and through a public web page;
   - a public privacy policy at a stable address;
   - a review account in a fictional demo club, with no real data.
5. **The publisher** is a company account (D-U-N-S) or the owner's personal account, chosen by the owner and recorded outside this repository. A personal account adds Google's closed test (12 testers for 14 days) before the first public release.

## Why

- A TWA reuses everything built for D-045 and D-053, so the store presence costs a small package and store paperwork, not a second app.
- Google Play has a one-time developer fee and accepts packaged web apps; the App Store's yearly fee and its native-feature bar are not worth it before clubs ask for it.
- Account deletion, the privacy policy and a demo club are needed for any store and are good practice for the web app anyway.

## Not decided here (for the spec)

| Item | Note |
|---|---|
| Store origin | Each club runs on its own origin `{club}.vereino.org` (D-036). A TWA trusts a fixed list of origins built into the package, with no wildcard, so new clubs would need a new app release. The spec chooses between one sign-in origin that serves every club (for example `app.vereino.org`) and a list of origins updated with each release. |
| Account deletion | Whether "Odejście z klubu" and the data deletion request already meet the store rule, or a self-service "Usuń konto" is needed; the public deletion page. |
| Data safety and content rating | The answers, reviewed with the privacy notice; ⚠ lawyer if the wording about children's data changes. |
| Store listing | Polish name, short and full description, icon 512 px, feature graphic 1024×500, phone screenshots from the demo club. |
| Release flow | Who builds the package (CI or by hand), version numbers, internal and closed testing tracks. |
| Notifications | How the D-053 permission prompt behaves inside the TWA; tests on a real Android phone. |

## Applied in

- The product brief: row D55; N12 narrowed further (the N12 row itself is updated after the D-053 brief change merges, to avoid a conflict).
- Epic E40 (#1118) and its spec story #1119 for Cezar.

**To change:** a superseding record approved by the owner.

**Revisit:** when a club asks for an iPhone app from the App Store, or when a feature needs native code.
