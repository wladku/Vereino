// Whether the new app style is on for this page (new app style spec DD-VS07, phase 2; #2163): the root layout writes
// the class `vr` on `<html>` only when `VEREINO_STYLE_REFRESH` covers the request's surface. A `refresh:` class covers
// most of the new look in CSS alone; this hook is for the few pieces that are other markup, not other classes — the
// `DecisionCard` of a declaration, whose `--awaiting-*` tokens are declared everywhere, so the switch-off look must not
// render it. Server-rendered markup and the first client render read `false` (no hydration mismatch); the class is
// written by the server and never changes while the page lives, so the store has nothing to subscribe to.
import * as React from 'react'

/** The class the root layout writes on `<html>` while the new look is on. */
export const STYLE_REFRESH_CLASS = 'vr'

type ClassListHolder = { classList: { contains: (name: string) => boolean } }

/** True when the element (the document's root) carries the new look's class. */
export function styleRefreshActive(root: ClassListHolder | null | undefined): boolean {
  return root?.classList.contains(STYLE_REFRESH_CLASS) === true
}

const noUnsubscribe = () => undefined

/** The `useSyncExternalStore` store of the switch; exported for its unit test. */
export const styleRefreshStore = {
  subscribe: (): (() => void) => noUnsubscribe,
  getSnapshot: (): boolean => styleRefreshActive(typeof document === 'undefined' ? null : document.documentElement),
  getServerSnapshot: (): boolean => false,
}

/** True on a page that shows the new app style (`html.vr`); false on the server and in the first client render. */
export function useStyleRefresh(): boolean {
  return React.useSyncExternalStore(
    styleRefreshStore.subscribe,
    styleRefreshStore.getSnapshot,
    styleRefreshStore.getServerSnapshot,
  )
}
