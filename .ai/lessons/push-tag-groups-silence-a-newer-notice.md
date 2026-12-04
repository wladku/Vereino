---
title: "A push tag shared by several notices replaces them silently; group pushes only where replacing is right"
modules: ["web_push"]
areas: ["architecture"]
topics: ["web-push", "service-worker", "notifications"]
---

# A push tag shared by several notices replaces them silently; group pushes only where replacing is right

**Context**: Web push phase 2 (#1124). The spec asked for a `Topic` "per thread" for message pushes, but the stored
in-app notification of a message names only the message (its source) and no thread. Grouping every message push of
a person under one category tag was the obvious stand-in.

**Problem**: `public/sw.js` shows a push with `tag` = the payload's tag and `renotify: false`. A second notice with
the same tag replaces the first on the lock screen **without a sound or vibration**, and the push service's `Topic`
header drops an undelivered older push of the same topic. One tag for all messages would turn the second unread
message into a silent update — the opposite of why guardians want push.

**Rule**: Give pushes the same tag/`Topic` only when a newer one really supersedes the older (a second change of the
same session, the collapsed cap notice). Otherwise group by the notification's own source (`AllowListEntry.topic =
'source'`). Before adding an allow-list entry, check what `sourceEntityId` and `linkHref` the module actually stores;
`pushTopicKey` in `web_push/lib/push-copy.ts` derives the session from either.

**Applies to**: `packages/app/src/modules/web_push/lib/categories.ts`, `lib/push-copy.ts`, `public/sw.js`.
