// `ShareableAddress` (#1403): an address staff open or send to parents (the club page, a section page, a facility
// calendar), always in full with its origin — never a bare `/p/…` path. The address is a link that opens in a new tab,
// with **Copy** and, where the phone offers a share sheet, **Share** (thumb-sized, D-029); a long address wraps at 375 px.
// While the address does not work yet (page off, not saved) it shows greyed out with the reason and no actions. Every
// string comes translated; `notify` raises the toast (the panel's `flash`).
import * as React from 'react'
import { Copy, ExternalLink, Share2 } from 'lucide-react'
import { Button } from '@open-mercato/ui/primitives/button'
import {
  addressShareHandlers,
  serverShareSupport,
  shareSupportSnapshot,
  subscribeShareSupport,
} from '#src/admin/shareable-address-model'

export type ShareableAddressLabels = {
  /** The caption above the address ("Address of the club page"); omitted for none. */
  caption?: string
  copy: string
  share: string
  /** Read after the link by a screen reader ("opens in a new tab"). */
  newTab: string
  copied: string
  copyFailed: string
}

export type ShareableAddressViewProps = {
  /** The full address, `https://…`; null when it cannot be built yet (no slug). */
  url: string | null
  /** False while the address does not work yet: it shows greyed out with `reason`, without a link or actions. */
  available: boolean
  /** Why the address does not work yet, or what is missing when `url` is null. */
  reason?: string | null
  labels: Pick<ShareableAddressLabels, 'caption' | 'copy' | 'share' | 'newTab'>
  canShare: boolean
  onCopy: () => void
  onShare: () => void
  /** `data-testid` of the block; the link, the greyed address, the reason and the buttons append `-link`, `-pending`, `-reason`, `-copy`, `-share`. */
  testId: string
}

export function ShareableAddressView(props: ShareableAddressViewProps) {
  const { labels, testId, url } = props
  const live = props.available && url !== null
  const reasonId = `${testId}-reason`
  return (
    <div className="flex min-w-0 flex-col gap-2 text-sm" data-testid={testId}>
      {labels.caption ? <p className="text-muted-foreground">{labels.caption}</p> : null}
      {live ? (
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="text-primary inline-flex min-h-11 max-w-full items-center gap-1 font-medium break-all underline underline-offset-4"
          data-testid={`${testId}-link`}
        >
          <span className="min-w-0">{url}</span>
          <ExternalLink className="size-4 shrink-0" aria-hidden="true" />
          <span className="sr-only">{labels.newTab}</span>
        </a>
      ) : url ? (
        <span
          aria-disabled="true"
          aria-describedby={props.reason ? reasonId : undefined}
          className="text-muted-foreground cursor-not-allowed break-all"
          data-testid={`${testId}-pending`}
        >
          {url}
        </span>
      ) : null}
      {!live && props.reason ? (
        <p id={reasonId} className="text-muted-foreground" data-testid={reasonId}>
          {props.reason}
        </p>
      ) : null}
      {live ? (
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-11 min-w-11"
            onClick={props.onCopy}
            data-testid={`${testId}-copy`}
          >
            <Copy className="size-4" aria-hidden="true" />
            {labels.copy}
          </Button>
          {props.canShare ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-11 min-w-11"
              onClick={props.onShare}
              data-testid={`${testId}-share`}
            >
              <Share2 className="size-4" aria-hidden="true" />
              {labels.share}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

export type ShareableAddressProps = Omit<ShareableAddressViewProps, 'labels' | 'canShare' | 'onCopy' | 'onShare'> & {
  labels: ShareableAddressLabels
  /** The title handed to the share sheet with the address (the club's or section's name). */
  title?: string
  notify: (message: string, kind: 'success' | 'error') => void
}

export function ShareableAddress({ title, notify, ...props }: ShareableAddressProps) {
  const canShare = React.useSyncExternalStore(subscribeShareSupport, shareSupportSnapshot, serverShareSupport)
  const handlers = addressShareHandlers({ url: props.url, title, labels: props.labels, notify })
  return <ShareableAddressView {...props} canShare={canShare} onCopy={handlers.copy} onShare={handlers.share} />
}
