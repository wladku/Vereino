'use client'
// The panel page `/backend/profile/push` (web push spec *UI* → `/backend/profile/push`, REQ-WP12, J-WP06; #1125): the
// controls of the member profile's "Notifications" section for staff who work in the panel — this browser on or off,
// a test push, the categories, quiet hours and the person's devices — on the same routes and the same state
// (`usePushSettings`), drawn with the panel primitives (`Notice` of `@vereino/ui` for the explanations). Each device state has its own explanation; a stale save (409)
// is reported and the current values are shown.
import type * as React from 'react'
import { Button } from '@open-mercato/ui/primitives/button'
import { Input } from '@open-mercato/ui/primitives/input'
import { SwitchField } from '@open-mercato/ui/primitives/switch-field'
import { ErrorMessage, LoadingMessage } from '@open-mercato/ui/backend/detail'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { Notice, useInStoreApp } from '@vereino/ui'
import { PushMessage } from './PushMessage'
import { pushStateText } from '../lib/client-state'
import { usePushSettings } from './use-push-settings'

const ID = 'backend-profile-push'

export function PanelPushSettings() {
  const t = useT()
  const inStoreApp = useInStoreApp()
  const locale = useLocale()
  const { loadState, busy, message, reload, toggleDevice, save, test, remove } = usePushSettings()

  const frame = (body: React.ReactNode) => (
    <section
      aria-labelledby={`${ID}-title`}
      className="flex max-w-2xl flex-col gap-6"
      data-testid={ID}
      aria-busy={busy || loadState.status === 'loading'}
    >
      <div className="flex flex-col gap-1">
        <h1 id={`${ID}-title`} className="text-xl font-semibold">
          {t('web_push.panel.title')}
        </h1>
        <p className="text-muted-foreground text-sm">{t('web_push.panel.lead')}</p>
      </div>
      {body}
    </section>
  )

  if (loadState.status === 'loading') return frame(<LoadingMessage label={t('web_push.profile.loading')} />)
  // Only without `web_push.use`, which the page's own `requireFeatures` already refuses; kept as a guard with its own
  // text, not the device state "unavailable", which says push is off on the instance (#1171).
  if (loadState.status === 'hidden') {
    return frame(<Notice data-testid={`${ID}-no-access`}>{t('web_push.panel.noAccess')}</Notice>)
  }
  if (loadState.status === 'error') {
    return frame(
      <div data-testid={`${ID}-error`}>
        <ErrorMessage
          label={t('web_push.profile.loadError')}
          action={
            <Button type="button" variant="outline" onClick={() => void reload()}>
              {t('web_push.profile.retry')}
            </Button>
          }
        />
      </div>,
    )
  }
  const { config, state, devices, preferences, currentId } = loadState.data
  const dateFormat = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' })
  const switchable = state === 'on' || state === 'off'

  return frame(
    <>
      {switchable ? (
        <div className="flex flex-col gap-3 rounded-lg border p-4">
          <SwitchField
            id={`${ID}-device`}
            label={t('web_push.panel.thisBrowser')}
            description={state === 'on' ? t('web_push.profile.thisDeviceOn') : t('web_push.panel.thisBrowserOff')}
            checked={state === 'on'}
            disabled={busy}
            onCheckedChange={(checked) => void toggleDevice(checked)}
          />
          {state === 'on' && currentId ? (
            <Button
              type="button"
              variant="outline"
              className="self-start"
              disabled={busy}
              onClick={() => void test(currentId)}
              data-testid={`${ID}-test`}
            >
              {t('web_push.profile.test')}
            </Button>
          ) : null}
        </div>
      ) : (
        <Notice data-testid={`${ID}-state-${state}`}>{t(pushStateText(state, inStoreApp))}</Notice>
      )}
      <PushMessage message={message} testId={`${ID}-message`} />
      {preferences ? (
        <div className="flex flex-col gap-3 rounded-lg border p-4">
          <h2 className="text-base font-semibold">{t('web_push.profile.categoriesTitle')}</h2>
          {config.categories.map((category) => (
            <SwitchField
              key={category}
              id={`${ID}-category-${category}`}
              label={t(`web_push.categories.${category}`)}
              checked={preferences.categories[category]}
              disabled={busy}
              onCheckedChange={(checked) => void save({ categories: { [category]: checked } })}
            />
          ))}
          <SwitchField
            id={`${ID}-quiet`}
            label={t('web_push.profile.quietTitle')}
            description={t('web_push.profile.quietHint')}
            checked={preferences.quietEnabled}
            disabled={busy}
            onCheckedChange={(checked) => void save({ quietEnabled: checked })}
          />
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-sm" htmlFor={`${ID}-quiet-start`}>
              {t('web_push.profile.quietFrom')}
              <Input
                id={`${ID}-quiet-start`}
                type="time"
                className="w-32"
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
            <label className="flex items-center gap-2 text-sm" htmlFor={`${ID}-quiet-end`}>
              {t('web_push.profile.quietTo')}
              <Input
                id={`${ID}-quiet-end`}
                type="time"
                className="w-32"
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
        <div className="flex flex-col gap-3 rounded-lg border p-4">
          <h2 className="text-base font-semibold">{t('web_push.profile.devicesTitle')}</h2>
          {devices.length === 0 ? (
            <p className="text-muted-foreground text-sm" data-testid={`${ID}-no-devices`}>
              {t('web_push.profile.noDevices')}
            </p>
          ) : (
            <ul className="flex flex-col divide-y" data-testid={`${ID}-devices`}>
              {devices.map((device) => (
                <li key={device.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span className="text-sm">
                    {device.id === currentId ? `${t('web_push.profile.currentDevice')} · ` : ''}
                    {device.deviceLabel} · {dateFormat.format(new Date(device.createdAt))}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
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
    </>,
  )
}
