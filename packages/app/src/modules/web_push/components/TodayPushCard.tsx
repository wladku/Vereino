'use client'
// The one-time push offer on Today (web push spec *UI* → Today card, J-WP01; REQ-WP01, #1124), on `people`'s spot
// `vereino:club:today:sections`. Shown only in the installed app, on a device with push, while the browser has not been
// asked yet, push is available, this browser has no subscription and no "Not now" of the last 30 days (this device's
// copy, then the server copy from another device). The device half is checked first and makes no call at all; then
// `web_push.use` through the feature check, so no refusal ever reaches Today (#483). "Turn on" asks the browser only
// after the tap; "Not now" hides the card for 30 days on this device and on the account.
import * as React from 'react'
import { Button } from '@open-mercato/ui/primitives/button'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { mayOfferForAccount, mayOfferOnDevice } from '../lib/client-state'
import {
  currentSubscription,
  fetchConfig,
  fetchPreferences,
  isStandalone,
  permissionState,
  pushFeatureGranted,
  readOfferDismissedAt,
  savePreferences,
  storeOfferDismissedAt,
  subscribeThisDevice,
  thisDeviceSupport,
  type Preferences,
} from './push-client'

type Offer = { publicKey: string; preferences: Preferences }

async function loadOffer(): Promise<Offer | null> {
  const now = new Date()
  const onDevice = mayOfferOnDevice({
    support: thisDeviceSupport(),
    standalone: isStandalone(),
    permission: permissionState(),
    localDismissedAt: readOfferDismissedAt(),
    now,
  })
  if (!onDevice || !(await pushFeatureGranted())) return null
  const config = await fetchConfig()
  if (!config?.available || !config.publicKey) return null
  const [subscription, preferences] = await Promise.all([currentSubscription().catch(() => null), fetchPreferences()])
  if (!preferences) return null
  const offer = mayOfferForAccount({
    available: config.available,
    subscribed: subscription !== null,
    serverDismissedAt: preferences.offerDismissedAt ?? null,
    now,
  })
  return offer ? { publicKey: config.publicKey, preferences } : null
}

export function TodayPushCard() {
  const t = useT()
  const [offer, setOffer] = React.useState<Offer | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [message, setMessage] = React.useState<string | null>(null)

  React.useEffect(() => {
    let active = true
    void loadOffer()
      .catch(() => null)
      .then((next) => {
        if (active) setOffer(next)
      })
    return () => {
      active = false
    }
  }, [])

  if (!offer) return null

  const enable = async () => {
    setBusy(true)
    setMessage(null)
    const outcome = await subscribeThisDevice(offer.publicKey).catch(() => 'failed' as const)
    setBusy(false)
    // J-WP01: allowed or blocked, the card has done its job (the profile explains a blocked permission); a failure keeps
    // it with the reason.
    if (outcome === 'failed') setMessage(t('web_push.today.failed'))
    else setOffer(null)
  }

  const later = () => {
    storeOfferDismissedAt(new Date().toISOString())
    // The server copy keeps another device of the account from asking again; a refusal (409) changes nothing here.
    void savePreferences({ updatedAt: offer.preferences.updatedAt, offerDismissed: true }).catch(() => undefined)
    setOffer(null)
  }

  return (
    <section
      aria-labelledby="club-today-push"
      className="bg-card col-span-full flex flex-col gap-3 rounded-lg border p-4"
      data-testid="club-today-push-offer"
      aria-busy={busy}
    >
      <h2 id="club-today-push" className="font-semibold">
        {t('web_push.today.title')}
      </h2>
      <p className="text-sm">{t('web_push.today.body')}</p>
      {message ? (
        <p role="alert" className="text-destructive text-sm" data-testid="club-today-push-message">
          {message}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          className="min-h-11"
          disabled={busy}
          onClick={() => void enable()}
          data-testid="club-today-push-enable"
        >
          {t('web_push.today.enable')}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          disabled={busy}
          onClick={later}
          data-testid="club-today-push-later"
        >
          {t('web_push.today.later')}
        </Button>
      </div>
    </section>
  )
}
