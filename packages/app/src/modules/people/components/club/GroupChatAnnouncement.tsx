'use client'
// "Copy text for the group chat" (#2052, gap analysis round 3 P33; owner decision of 2026-12-27): on the coordinator's
// bulk sheet (`/club/invitations`) and the coach's group page (`/club/groups/[id]`, through the `people` widget on
// `vereino:club:group:actions`). A dialog shows the text in a read-only field with **Copy**; the field stays
// selectable when the browser refuses the clipboard. The text names the club (from the member profile) and says to look
// for the club's invitation e-mail or to ask the coach for the code; it never carries a link, a code or personal data
// (D-044). No request of its own besides the member profile every `/club` page has already read.
import * as React from 'react'
import { Button } from '@open-mercato/ui/primitives/button'
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@open-mercato/ui/primitives/dialog'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { useClubVocabularyT } from '@vereino/ui'
import { DialogContent } from '@/components/ui/dialog'
import { groupChatAnnouncement } from '../../lib/group-chat-announcement'
import { useMemberProfile } from './member-client'

type CopyState = 'idle' | 'copied' | 'manual'

export function GroupChatAnnouncement({ className }: { className?: string }) {
  const t = useClubVocabularyT(useT(), apiCall)
  const profile = useMemberProfile()
  const [open, setOpen] = React.useState(false)
  const [state, setState] = React.useState<CopyState>('idle')
  const club = profile.data?.status === 'ok' ? profile.data.profile.club : null
  const name = club?.shortName ?? club?.name ?? null
  if (!name) return null
  const text = groupChatAnnouncement(t, name)

  const copy = async () => {
    // Without a clipboard (an insecure origin) or when the browser refuses, the reader copies the selectable field.
    if (typeof navigator.clipboard?.writeText !== 'function') {
      setState('manual')
      return
    }
    try {
      await navigator.clipboard.writeText(text)
      setState('copied')
    } catch {
      setState('manual')
    }
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        className={className ?? 'min-h-11 self-start'}
        data-testid="people-group-chat-open"
        onClick={() => {
          setState('idle')
          setOpen(true)
        }}
      >
        {t('people.groupChat.action')}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent closeAriaLabel={t('people.groupChat.close')} data-testid="people-group-chat-dialog">
          <DialogHeader>
            <DialogTitle>{t('people.groupChat.title')}</DialogTitle>
            <DialogDescription>{t('people.groupChat.description')}</DialogDescription>
          </DialogHeader>
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium">{t('people.groupChat.label')}</span>
            <textarea
              readOnly
              rows={5}
              value={text}
              className="border-input bg-background w-full rounded-md border p-2 text-base"
              data-testid="people-group-chat-text"
              onFocus={(event) => {
                event.currentTarget.select()
              }}
            />
          </label>
          <p className="text-sm" role="status" data-testid="people-group-chat-status">
            {state === 'copied'
              ? t('people.groupChat.copied')
              : state === 'manual'
                ? t('people.groupChat.manual')
                : null}
          </p>
          <DialogFooter className="flex-col-reverse gap-2 sm:flex-row">
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => {
                setOpen(false)
              }}
            >
              {t('people.groupChat.close')}
            </Button>
            <Button type="button" className="min-h-11" data-testid="people-group-chat-copy" onClick={() => void copy()}>
              {t('people.groupChat.copy')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
