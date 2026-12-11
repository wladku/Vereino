// Whether the page runs inside the Android store app (a Trusted Web Activity; Google Play spec DD-GP07, #1191). The
// app's root (`club_core`'s web app client, which owns the TWA flag) provides it, so other modules can adapt their
// wording without reaching into `club_core` (#1300: the denied-notifications text names the app's settings, not the
// browser's). Presentation only, never access; false outside the provider and in a browser.
import * as React from 'react'

export const MemberStoreAppContext = React.createContext(false)

/** True while the page runs inside the store app. */
export function useInStoreApp(): boolean {
  return React.useContext(MemberStoreAppContext)
}
