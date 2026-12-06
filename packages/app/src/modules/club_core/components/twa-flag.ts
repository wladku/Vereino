'use client'
// The TWA flag in the browser (Google Play spec DD-GP07, REQ-GP11; #1191): set on an origin's `sessionStorage` when the
// page was opened by the store app's launch (its referrer) or carries the one-time `vereino_twa=1` parameter, which is
// then removed from the address. It only changes presentation (the install entry and the iPhone hint hide, the club
// sign-in page shows "Another club?"), never access. Without storage the flag lives for the page load only.
import * as React from 'react'
import { TWA_STORAGE_KEY, isTwaLaunchReferrer, withoutTwaParam } from '../lib/store-app'

let inMemory = false
const listeners = new Set<() => void>()

/** Whether this origin's tab runs inside the store app. */
export function readTwaFlag(): boolean {
  if (inMemory) return true
  try {
    return window.sessionStorage.getItem(TWA_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

/** Reads the launch referrer and the one-time parameter of this page load; called once at the app's root. */
export function adoptTwaFlag(): void {
  let found = isTwaLaunchReferrer(document.referrer)
  const cleaned = withoutTwaParam(window.location.href)
  if (cleaned !== null) {
    found = true
    window.history.replaceState(window.history.state, '', cleaned)
  }
  if (!found) return
  inMemory = true
  try {
    window.sessionStorage.setItem(TWA_STORAGE_KEY, '1')
  } catch {
    // The in-memory flag keeps this page load right.
  }
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** The TWA flag as React state (false on the server and before the root adopted it). */
export function useTwaFlag(): boolean {
  return React.useSyncExternalStore(subscribe, readTwaFlag, () => false)
}
