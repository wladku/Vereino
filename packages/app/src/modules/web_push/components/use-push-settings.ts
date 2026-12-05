'use client'
// The state and actions behind both push settings surfaces (web push spec *UI*; #1123, #1125): the member profile's
// "Notifications" section (`ProfilePushSection`) and the panel page `/backend/profile/push` (`PanelPushSettings`). The
// feature check runs before any other push read, so an account without `web_push.use` sees nothing and no refusal
// reaches the page; every action reloads the settings afterwards, and a stale preferences save (409) is reported.
import * as React from 'react'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { pushViewState, type PushViewState } from '../lib/client-state'
import {
  currentSubscription,
  fetchConfig,
  fetchDevices,
  fetchPreferences,
  permissionState,
  pushFeatureGranted,
  readCurrentDeviceId,
  removeDevice,
  savePreferences,
  sendTest,
  subscribeThisDevice,
  thisDeviceSupport,
  unsubscribeThisDevice,
  type Device,
  type Preferences,
  type PushConfig,
} from './push-client'

export type PushSettings = {
  config: PushConfig
  state: PushViewState
  devices: Device[]
  preferences: Preferences | null
  currentId: string | null
}

export type PushSettingsLoad =
  { status: 'loading' } | { status: 'hidden' } | { status: 'error' } | { status: 'ready'; data: PushSettings }

export type PushSettingsMessage = { kind: 'info' | 'error'; text: string }

async function load(): Promise<PushSettingsLoad> {
  if (!(await pushFeatureGranted())) return { status: 'hidden' }
  const config = await fetchConfig()
  if (!config) return { status: 'error' }
  const support = thisDeviceSupport()
  const subscribed = support === 'supported' ? Boolean(await currentSubscription().catch(() => null)) : false
  const state = pushViewState({ available: config.available, support, permission: permissionState(), subscribed })
  if (!config.available)
    return { status: 'ready', data: { config, state, devices: [], preferences: null, currentId: null } }
  const [devices, preferences] = await Promise.all([fetchDevices(), fetchPreferences()])
  if (!devices || !preferences) return { status: 'error' }
  return { status: 'ready', data: { config, state, devices, preferences, currentId: readCurrentDeviceId() } }
}

/** The explanation shown instead of the device switch, per state. */
export const PUSH_STATE_TEXT: Record<Exclude<PushViewState, 'on' | 'off'>, string> = {
  unavailable: 'web_push.profile.state.unavailable',
  unsupported: 'web_push.profile.state.unsupported',
  ios_not_installed: 'web_push.profile.state.iosNotInstalled',
  denied: 'web_push.profile.state.denied',
}

export function usePushSettings() {
  const t = useT()
  const [loadState, setLoadState] = React.useState<PushSettingsLoad>({ status: 'loading' })
  const [busy, setBusy] = React.useState(false)
  const [message, setMessage] = React.useState<PushSettingsMessage | null>(null)

  const reload = React.useCallback(async () => {
    setLoadState(await load().catch((): PushSettingsLoad => ({ status: 'error' })))
  }, [])

  React.useEffect(() => {
    let active = true
    void load()
      .catch((): PushSettingsLoad => ({ status: 'error' }))
      .then((next) => {
        if (active) setLoadState(next)
      })
    return () => {
      active = false
    }
  }, [])

  const data = loadState.status === 'ready' ? loadState.data : null

  const run = async (work: () => Promise<void>) => {
    setBusy(true)
    setMessage(null)
    try {
      await work()
    } finally {
      setBusy(false)
    }
  }

  const toggleDevice = (on: boolean) =>
    run(async () => {
      if (on) {
        const outcome = await subscribeThisDevice(data?.config.publicKey ?? '')
        if (outcome === 'failed') setMessage({ kind: 'error', text: t('web_push.profile.subscribeFailed') })
      } else {
        await unsubscribeThisDevice()
      }
      await reload()
    })

  const save = (change: Record<string, unknown>) =>
    run(async () => {
      const preferences = data?.preferences
      if (!preferences) return
      const saved = await savePreferences({ updatedAt: preferences.updatedAt, ...change })
      if (!saved.ok) {
        setMessage({
          kind: 'error',
          text: saved.conflict ? t('web_push.profile.conflict') : t('web_push.profile.saveFailed'),
        })
      }
      await reload()
    })

  const test = (id: string) =>
    run(async () => {
      const outcome = await sendTest(id)
      setMessage(
        outcome === 'sent'
          ? { kind: 'info', text: t('web_push.profile.testSent') }
          : {
              kind: 'error',
              text:
                outcome === 'rate_limited' ? t('web_push.profile.testRateLimited') : t('web_push.profile.testFailed'),
            },
      )
    })

  const remove = (id: string) =>
    run(async () => {
      if (!(await removeDevice(id))) setMessage({ kind: 'error', text: t('web_push.profile.removeFailed') })
      await reload()
    })

  return { loadState, busy, message, reload, toggleDevice, save, test, remove }
}
