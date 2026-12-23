---
title: "bug(ui): CrudForm select shows no options when its loadOptions function is recreated on render"
status: draft
channel: issue
upstream: ""
found: 2026-12-23
open_mercato_version: 0.11.0
---

## Upstream evidence

Checked in the installed 0.11.0 package (`@open-mercato/ui`, `dist/backend/CrudForm.js:2805-2860`) and on upstream
`main` (`packages/ui/src/backend/CrudForm.tsx:4240`, `:4285`, 2026-12-23).

- `CrudForm` stores a select field's loaded options only while `dynamicOptionLoadersRef.current.get(field.id)` is the
  same function that loaded them, and `fieldOptionsById` ignores stored options for any other function. A form whose
  `fields` are rebuilt in a `useMemo` (new dependencies) gets a new `loadOptions` wrapper each time. A fetch that
  started with the old wrapper is then dropped, and the select renders "No options available".
- Seen in Vereino's activity form: `loadOptions: tolerant(externalTeamOptions)` inside a `useMemo` that depends on
  loaded group kinds. The opponent select of a match stayed empty (`E06-S11` in CI shard 10/12 of PR #1937).
- Duplicate search (2026-12-23): "loadOptions identity", "CrudForm options lost loadOptions": nothing relevant.

## Vereino workaround

The `tolerant()` helpers of `activities`, `groups` and `payments` (`components/client-helpers.ts`) cache one wrapper
per loader function (`WeakMap`), so the same loader keeps the same identity across renders (#1930).

## Text to file

**Title:** CrudForm select shows no options when its `loadOptions` function is recreated on render

**Describe the bug**
Since 0.11.0 a `select` field's options are kept only for the exact `loadOptions` function that loaded them. When a
form rebuilds its `fields` (a `useMemo` with dependencies that change once data loads) and the field's `loadOptions` is
a new closure, the options loaded so far are discarded. A load that is in flight when the identity changes is never
stored, so the select can end up with "No options available".

**Expected behavior**
Options stay until a new load answers, or the field is keyed by something stable (field id plus an explicit
`optionsKey`), so recreating an equivalent loader does not empty the list.

**Additional context**
Open Mercato 0.11.0, `packages/ui/src/backend/CrudForm.tsx` (`storeDynamicOptions`, `fieldOptionsById`).
