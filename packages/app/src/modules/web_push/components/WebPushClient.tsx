'use client'
// The app-start part of push (web push spec *Proposed Solution* 7, Q-WP02 item 3; #1123): once per page load on a
// member or panel page it confirms this device's subscription (or subscribes again after a key rotation) — a browser
// subscribed on `/backend/profile/push` (#1125) is confirmed there too, or the daily cleanup would delete it after 60
// days — and on the member pages it registers the member shell's sign-out hook that removes this device's subscription
// before the session ends. A device without push permission or without a subscription makes no call at all.
import * as React from 'react'
import { registerBeforeSignOut } from '@vereino/ui'
import { confirmThisDevice, permissionState, thisDeviceSupport, unsubscribeThisDevice } from './push-client'

let confirmed = false

export function WebPushClient({ pathname }: { pathname: string | null }) {
  const memberPage = pathname?.startsWith('/club') === true
  const panelPage = pathname?.startsWith('/backend') === true
  React.useEffect(() => {
    if (!(memberPage || panelPage) || thisDeviceSupport() !== 'supported' || permissionState() !== 'granted') {
      return undefined
    }
    if (!confirmed) {
      confirmed = true
      void confirmThisDevice().catch(() => undefined)
    }
    return memberPage ? registerBeforeSignOut(() => unsubscribeThisDevice()) : undefined
  }, [memberPage, panelPage])
  return null
}
