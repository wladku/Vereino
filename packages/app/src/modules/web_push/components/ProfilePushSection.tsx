'use client'
// "Notifications" on `/club/profile` (web push spec *UI* → `/club/profile` section; REQ-WP01–REQ-WP04, REQ-WP11;
// #1123), on `people`'s spot `vereino:club:profile:sections`. One explanation per device state (push off on the
// instance, unsupported browser, iPhone outside the installed app, permission blocked); the switch asks for the
// permission only after a tap; the categories and quiet hours save on change with `updatedAt` (409 → reload); the
// person's devices with Remove; a test push to this device. The section renders nothing for an account without
// `web_push.use` (checked before any other read, so a refusal never reaches the page).
import * as React from 'react'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { Button } from '@open-mercato/ui/primitives/button'
import { Input } from '@open-mercato/ui/primitives/input'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { MemberSkeleton, MemberSwitchField, Notice, grantsFeature } from '@vereino/ui'
import { pushViewState, type PushViewState } from '../lib/client-state'
import {
  currentSubscription,
  fetchConfig,
  fetchDevices,
  fetchPreferences,
  permissionState,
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

type Loaded = {
  config: PushConfig
  state: PushViewState
  devices: Device[]
  preferences: Preferences | null
  currentId: string | null
}

type Load = { status: 'loading' } | { status: 'hidden' } | { status: 'error' } | { status: 'ready'; data: Loaded }

async function allowed(): Promise<boolean> {
  const call = await apiCall<{ granted?: unknown[] }>('/api/auth/feature-check', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ features: ['web_push.use'] }),
  })
  return (
    call.ok && Array.isArray(call.result?.granted) && grantsFeature(call.result.granted.map(String), 'web_push.use')
  )
}

async function load(): Promise<Load> {
  if (!(await allowed())) return { status: 'hidden' }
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

const STATE_TEXT: Record<Exclude<PushViewState, 'on' | 'off'>, string> = {
  unavailable: 'web_push.profile.state.unavailable',
  unsupported: 'web_push.profile.state.unsupported',
  ios_not_installed: 'web_push.profile.state.iosNotInstalled',
  denied: 'web_push.profile.state.denied',
}

export function ProfilePushSection() {
  const t = useT()
  const locale = useLocale()
  const [loadState, setLoadState] = React.useState<Load>({ status: 'loading' })
  const [busy, setBusy] = React.useState(false)
  const [message, setMessage] = React.useState<{ kind: 'info' | 'error'; text: string } | null>(null)

  const reload = React.useCallback(async () => {
    setLoadState(await load().catch((): Load => ({ status: 'error' })))
  }, [])

  React.useEffect(() => {
    let active = true
    void load()
      .catch((): Load => ({ status: 'error' }))
      .then((next) => {
        if (active) setLoadState(next)
      })
    return () => {
      active = false
    }
  }, [])

  if (loadState.status === 'hidden') return null
  const heading = (
    <h2 id="club-profile-push" className="text-lg font-semibold">
      {t('web_push.profile.title')}
    </h2>
  )
  const frame = (body: React.ReactNode) => (
    <section
      aria-labelledby="club-profile-push"
      className="bg-card flex flex-col gap-3 rounded-lg border p-4"
      data-testid="club-profile-push"
      aria-busy={busy || loadState.status === 'loading'}
    >
      {heading}
      {body}
    </section>
  )
  if (loadState.status === 'loading')
    return frame(<MemberSkeleton shape="rows" count={3} label={t('web_push.profile.loading')} />)
  if (loadState.status === 'error') {
    return frame(
      <div className="flex flex-col gap-2" data-testid="club-profile-push-error">
        <p className="text-sm">{t('web_push.profile.loadError')}</p>
        <Button type="button" variant="outline" className="min-h-11 self-start" onClick={() => void reload()}>
          {t('web_push.profile.retry')}
        </Button>
      </div>,
    )
  }
  const { config, state, devices, preferences, currentId } = loadState.data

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
        const outcome = await subscribeThisDevice(config.publicKey ?? '')
        if (outcome === 'failed') setMessage({ kind: 'error', text: t('web_push.profile.subscribeFailed') })
      } else {
        await unsubscribeThisDevice()
      }
      await reload()
    })

  const save = (change: Record<string, unknown>) =>
    run(async () => {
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

  const dateFormat = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' })
  const switchable = state === 'on' || state === 'off'

  return frame(
    <div className="flex flex-col gap-4">
      {switchable ? (
        <div className="flex flex-col gap-2">
          <MemberSwitchField
            id="club-profile-push-device"
            label={t('web_push.profile.thisDevice')}
            description={state === 'on' ? t('web_push.profile.thisDeviceOn') : t('web_push.profile.thisDeviceOff')}
            checked={state === 'on'}
            disabled={busy}
            onCheckedChange={(checked) => void toggleDevice(checked)}
          />
          {state === 'on' && currentId ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-11 self-start"
              disabled={busy}
              onClick={() => void test(currentId)}
              data-testid="club-profile-push-test"
            >
              {t('web_push.profile.test')}
            </Button>
          ) : null}
        </div>
      ) : (
        <Notice data-testid={`club-profile-push-state-${state}`}>{t(STATE_TEXT[state])}</Notice>
      )}
      {message ? (
        <p
          role={message.kind === 'error' ? 'alert' : 'status'}
          className={message.kind === 'error' ? 'text-destructive text-sm' : 'text-sm'}
          data-testid="club-profile-push-message"
        >
          {message.text}
        </p>
      ) : null}
      {preferences ? (
        <div className="flex flex-col gap-2">
          <h3 className="text-base font-semibold">{t('web_push.profile.categoriesTitle')}</h3>
          {config.categories.map((category) => (
            <MemberSwitchField
              key={category}
              id={`club-profile-push-category-${category}`}
              label={t(`web_push.categories.${category}`)}
              checked={preferences.categories[category]}
              disabled={busy}
              onCheckedChange={(checked) => void save({ categories: { [category]: checked } })}
            />
          ))}
          <MemberSwitchField
            id="club-profile-push-quiet"
            label={t('web_push.profile.quietTitle')}
            description={t('web_push.profile.quietHint')}
            checked={preferences.quietEnabled}
            disabled={busy}
            onCheckedChange={(checked) => void save({ quietEnabled: checked })}
          />
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-sm" htmlFor="club-profile-push-quiet-start">
              {t('web_push.profile.quietFrom')}
              <Input
                id="club-profile-push-quiet-start"
                type="time"
                className="min-h-11 w-32"
                defaultValue={preferences.quietStart}
                key={`start-${preferences.updatedAt ?? 'new'}`}
                disabled={busy || !preferences.quietEnabled}
                onBlur={(event) => {
                  if (event.currentTarget.value && event.currentTarget.value !== preferences.quietStart) {
                    void save({ quietStart: event.currentTarget.value })
                  }
                }}
              />
            </label>
            <label className="flex items-center gap-2 text-sm" htmlFor="club-profile-push-quiet-end">
              {t('web_push.profile.quietTo')}
              <Input
                id="club-profile-push-quiet-end"
                type="time"
                className="min-h-11 w-32"
                defaultValue={preferences.quietEnd}
                key={`end-${preferences.updatedAt ?? 'new'}`}
                disabled={busy || !preferences.quietEnabled}
                onBlur={(event) => {
                  if (event.currentTarget.value && event.currentTarget.value !== preferences.quietEnd) {
                    void save({ quietEnd: event.currentTarget.value })
                  }
                }}
              />
            </label>
          </div>
        </div>
      ) : null}
      {config.available ? (
        <div className="flex flex-col gap-2">
          <h3 className="text-base font-semibold">{t('web_push.profile.devicesTitle')}</h3>
          {devices.length === 0 ? (
            <p className="text-muted-foreground text-sm" data-testid="club-profile-push-no-devices">
              {t('web_push.profile.noDevices')}
            </p>
          ) : (
            <ul className="flex flex-col gap-2" data-testid="club-profile-push-devices">
              {devices.map((device) => (
                <li key={device.id} className="flex min-h-11 items-center justify-between gap-2">
                  <span className="text-sm">
                    {device.id === currentId ? `${t('web_push.profile.currentDevice')} · ` : ''}
                    {device.deviceLabel} · {dateFormat.format(new Date(device.createdAt))}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11"
                    disabled={busy}
                    onClick={() => void remove(device.id)}
                    aria-label={t('web_push.profile.removeDevice', { device: device.deviceLabel })}
                  >
                    {t('web_push.profile.remove')}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>,
  )
}
