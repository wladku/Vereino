'use client'
// The app-start part of push (web push spec *Proposed Solution* 7, Q-WP02 item 3; #1123): once per page load on a
// member or panel page it confirms this device's subscription (or subscribes again after a key rotation) — a browser
// subscribed on `/backend/profile/push` (#1125) is confirmed there too, or the daily cleanup would delete it after 60
// days — and registers the sign-out hook that removes this device's subscription before the session ends. The member
// shell's sign-out form runs that hook itself; the panel's sign-out (the platform user menu's
// `<form action="/api/auth/logout">`) has no hook, so on a panel page this client catches that form's submit, runs the
// hooks (bounded by `SIGN_OUT_HOOK_TIMEOUT_MS`, a failure never blocks the sign-out) and then posts it (#1170). On a
// panel page the confirm still renews only a subscription this browser stored for the signed-in user: the next person
// on a shared office computer never takes over a previous user's subscription (#1166 review). A device without push
// permission or without a subscription makes no call at all.
import * as React from 'react'
import { hasBeforeSignOut, registerBeforeSignOut, runBeforeSignOut } from '@vereino/ui'
import { isSignOutFormAction } from '../lib/client-state'
import { confirmThisDevice, permissionState, thisDeviceSupport, unsubscribeThisDevice } from './push-client'

let confirmed = false

/** Catches the panel sign-out form's submit; returns the listener's removal. */
function catchPanelSignOut(): () => void {
  const onSubmit = (event: SubmitEvent) => {
    const form = event.target
    if (!(form instanceof HTMLFormElement) || event.defaultPrevented) return
    if (!isSignOutFormAction(form.action, window.location.origin) || !hasBeforeSignOut()) return
    event.preventDefault()
    void runBeforeSignOut().then(() => {
      // The prototype's submit: posts without firing `submit` again, even if the form has a control named "submit".
      HTMLFormElement.prototype.submit.call(form)
    })
  }
  document.addEventListener('submit', onSubmit, true)
  return () => {
    document.removeEventListener('submit', onSubmit, true)
  }
}

export function WebPushClient({ pathname }: { pathname: string | null }) {
  const memberPage = pathname?.startsWith('/club') === true
  const panelPage = pathname?.startsWith('/backend') === true
  React.useEffect(() => {
    if (!(memberPage || panelPage) || thisDeviceSupport() !== 'supported') return undefined
    if (!confirmed && permissionState() === 'granted') {
      confirmed = true
      void confirmThisDevice({ ownOnly: !memberPage }).catch(() => undefined)
    }
    // Registered whatever the permission now: push turned on later on this page load is removed at sign-out too; with
    // no subscription in the browser the hook makes no call.
    const removeHook = registerBeforeSignOut(() => unsubscribeThisDevice({ silent: true }))
    const removeCatch = panelPage ? catchPanelSignOut() : undefined
    return () => {
      removeCatch?.()
      removeHook()
    }
  }, [memberPage, panelPage])
  return null
}
