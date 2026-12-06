---
title: "Playwright goto drops a non-HTTP referrer; set document.referrer by init script"
modules: ["club_core"]
areas: ["testing"]
topics: ["playwright", "referrer", "twa"]
---

# Playwright goto drops a non-HTTP referrer; set document.referrer by init script

**Context**: TEST-GP04 (#1191) opened the club finder with `page.goto(url, { referer: 'android-app://org.vereino.app/' })` to simulate the store app's launch (Chrome sets `document.referrer` to the `android-app://` value for a TWA launch). The page saw an empty `document.referrer`, the TWA flag was never set and the test failed.

**Problem**: Chromium sanitizes a referrer whose scheme is not HTTP(S); Playwright's `referer` option is only a navigation referrer, so a custom-scheme value never reaches `document.referrer`.

**Rule**: To simulate a launch referrer with a custom scheme, add a `page.addInitScript` that defines `Document.prototype.referrer` for that one navigation (guard it with a `sessionStorage` marker so later pages keep the real value). Use the `referer` option only for HTTP(S) referrers.

**Applies to**: browser tests of the TWA flag (`club_core/components/twa-flag.ts`, `ClubFinder`) and any test that depends on `document.referrer` from an app or intent.
