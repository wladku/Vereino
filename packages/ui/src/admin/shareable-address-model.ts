// The behaviour of `ShareableAddress` (#1403): copy a full address to the clipboard, or hand it to the phone's share sheet
// (Web Share API) and copy instead where there is none or it fails. Pure apart from the navigator passed in, so the
// component stays a thin view.

/** What became of a copy or share. `cancelled`: the person closed the share sheet; nothing to say. */
export type AddressShareOutcome = 'copied' | 'shared' | 'cancelled' | 'failed'

/** The part of `navigator` the address controls use. */
export type AddressShareNavigator = {
  clipboard?: { writeText: (text: string) => Promise<void> }
  share?: (data: { url: string; title?: string }) => Promise<void>
}

/** Whether the device offers a share sheet (`navigator.share`). */
export function canShareAddress(nav: AddressShareNavigator | undefined): boolean {
  return typeof nav?.share === 'function'
}

/** Copies `url`; `failed` without a clipboard (an insecure origin) or when the browser refuses. */
export async function copyAddress(url: string, nav: AddressShareNavigator | undefined): Promise<'copied' | 'failed'> {
  if (typeof nav?.clipboard?.writeText !== 'function') return 'failed'
  try {
    await nav.clipboard.writeText(url)
    return 'copied'
  } catch {
    return 'failed'
  }
}

/** Opens the share sheet with `url`; copies instead without one, or when the sheet fails for another reason than a close. */
export async function shareAddress(
  url: string,
  title: string | undefined,
  nav: AddressShareNavigator | undefined,
): Promise<AddressShareOutcome> {
  if (nav && canShareAddress(nav)) {
    try {
      await (nav.share as NonNullable<AddressShareNavigator['share']>)(title ? { url, title } : { url })
      return 'shared'
    } catch (error: unknown) {
      if ((error as { name?: unknown } | null)?.name === 'AbortError') return 'cancelled'
    }
  }
  return copyAddress(url, nav)
}

/** `useSyncExternalStore` subscription: share support never changes while a page is open. */
export function subscribeShareSupport(): () => void {
  return () => undefined
}

/** The browser's answer for `useSyncExternalStore`. */
export function shareSupportSnapshot(): boolean {
  return canShareAddress(globalThis.navigator)
}

/** The server's answer: no share button in the server-rendered markup, so hydration matches. */
export function serverShareSupport(): boolean {
  return false
}

/**
 * The toast an outcome raises: "copied" for a copy (a share fallback included), the copy failure as an error, nothing for
 * a completed or closed share sheet (the phone already said so).
 */
export function addressShareNotice(
  outcome: AddressShareOutcome,
  labels: { copied: string; copyFailed: string },
): { message: string; kind: 'success' | 'error' } | null {
  if (outcome === 'copied') return { message: labels.copied, kind: 'success' }
  if (outcome === 'failed') return { message: labels.copyFailed, kind: 'error' }
  return null
}

/** The click handlers of `ShareableAddress`: copy or share, then `notify` the outcome's toast; `nav` defaults to the browser's. */
export function addressShareHandlers(input: {
  url: string | null
  title?: string
  labels: { copied: string; copyFailed: string }
  notify: (message: string, kind: 'success' | 'error') => void
  nav?: () => AddressShareNavigator | undefined
}): { copy: () => void; share: () => void } {
  const nav = input.nav ?? (() => globalThis.navigator)
  const report = (outcome: AddressShareOutcome): void => {
    const notice = addressShareNotice(outcome, input.labels)
    if (notice) input.notify(notice.message, notice.kind)
  }
  // Click handlers return nothing; the outcome is reported once the clipboard or the share sheet has answered.
  return {
    copy() {
      if (input.url) void copyAddress(input.url, nav()).then(report)
    },
    share() {
      if (input.url) void shareAddress(input.url, input.title, nav()).then(report)
    },
  }
}

/** The labels of `ShareableAddress` from the shared `foundation.address.*` catalog keys, with an optional caption. */
export function shareableAddressLabels(
  t: (key: string) => string,
  caption?: string,
): { caption?: string; copy: string; share: string; newTab: string; copied: string; copyFailed: string } {
  return {
    ...(caption ? { caption } : {}),
    copy: t('foundation.address.copy'),
    share: t('foundation.address.share'),
    newTab: t('foundation.address.newTab'),
    copied: t('foundation.address.copied'),
    copyFailed: t('foundation.address.copyFailed'),
  }
}
