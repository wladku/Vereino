'use client'
// `/club/messages` — the member inbox (foundation III REQ-M10, *UI and Interaction Contracts*; club spec UI row
// `/club/messages`; README M-06): the member's own threads (`as=member`), newest activity first, each with its scope,
// the last author and the time of the newest message they may see, an unread marker and the "Case" mark. A guardian
// narrows the list to one ward's threads (`wardId`) with the header's ward switcher, the page's only ward filter
// (#1467). Anyone with `communication.post` posts a "New announcement" from here (E06-S20): the backend composer in a
// dialog, "To" limited to their own sections, groups and sessions; after posting a toast counts the recipients and the
// new thread opens. "Write to the coach" opens `/club/messages/new` when the household has a group with staff today
// (REQ-M12, DD-M18). States: loading, error with retry, empty. Phone-first. In the new look (new app style spec, phase
// 2, `guardian-messages`; #2163) each row starts with the last author's initials and marks an unread thread with a dot
// in `--destructive` carrying the word "Unread" for screen readers (no count per thread, LQ-14); the thread still opens
// on its own page (LQ-15). The old look keeps its tag: every change is a `refresh:` class or hidden outside `html.vr`.
import * as React from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ErrorMessage } from '@open-mercato/ui/backend/detail'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { Button } from '@open-mercato/ui/primitives/button'
import { Dialog, DialogDescription, DialogHeader, DialogTitle } from '@open-mercato/ui/primitives/dialog'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { personInitial } from '@vereino/core'
import { MemberSkeleton, StatusTag, memberWardFilter, useMemberContext, useClubVocabularyT } from '@vereino/ui'
import { DialogContent } from '@/components/ui/dialog'
import { composePreset, memberComposerKinds } from '../../lib/member-inbox'
import {
  CLUB_MESSAGE_NEW_HREF,
  clubThreadHref,
  formatDateTime,
  inboxQuery,
  scopeLabel,
  type ThreadList,
  type ThreadListItem,
  type Translate,
} from '../client-helpers'
import { ThreadComposer, type PostedThread } from '../ThreadComposer'
import { useCanPost } from '../useCanPost'
import { MessagesClubFrame, type MessagesProfile } from './MessagesClubFrame'
import { hasStaff, useDirectOptions } from './useDirectOptions'

class InboxLoadError extends Error {}

/** The prefix of every inbox query (all threads and each ward's), so one invalidation refreshes them all. */
export const INBOX_QUERY_KEY = ['communication-inbox'] as const

function useInbox(wardId: string | null) {
  return useQuery({
    queryKey: [...INBOX_QUERY_KEY, wardId ?? 'all'],
    queryFn: async () => {
      const call = await apiCall<ThreadList>(`/api/communication/threads?${inboxQuery(wardId)}`)
      if (!call.ok || !call.result) throw new InboxLoadError(String(call.status))
      return call.result
    },
  })
}

/** "Write to the coach", offered only when a household member takes part in a group with staff today. */
/** "Write to the coach" when the household has staff to write to: a button in the header, a link under an empty inbox. */
function WriteAction({ link = false }: { link?: boolean }) {
  const t = useClubVocabularyT(useT(), apiCall)
  const options = useDirectOptions()
  if (!options.data?.some(hasStaff)) return null
  if (link) {
    return (
      <Link
        href={CLUB_MESSAGE_NEW_HREF}
        className="text-primary inline-flex min-h-11 items-center text-sm underline"
        data-testid="club-messages-empty-write"
      >
        {t('communication.direct.action')}
      </Link>
    )
  }
  return (
    <Button asChild className="min-h-11 self-start">
      <Link href={CLUB_MESSAGE_NEW_HREF} data-testid="club-messages-write">
        {t('communication.direct.action')}
      </Link>
    </Button>
  )
}

/** The newest message's author ("Club" for a system one), else the thread's author. */
function lastAuthor(t: Translate, thread: ThreadListItem): string {
  const last = thread.lastMessage
  return last
    ? last.system
      ? t('communication.threads.lastMessageSystem')
      : (last.authorName ?? '')
    : (thread.authorName ?? '')
}

/** The row's initials in the new look: the first letters of the author's first two words ("Piotr Zieliński" → "PZ"). */
function authorInitials(author: string): string {
  return author
    .split(/\s+/)
    .filter((word) => word !== '')
    .slice(0, 2)
    .map((word) => personInitial(word))
    .join('')
}

/** "scope · last author · time". */
function threadMeta(t: Translate, thread: ThreadListItem, locale: string): string {
  return [scopeLabel(t, thread), lastAuthor(t, thread), formatDateTime(thread.lastMessageAt, locale)]
    .filter((part) => part !== '')
    .join(' · ')
}

/** "New announcement": the composer in a dialog; after posting, the recipients are counted and the thread opens. */
function NewAnnouncement() {
  const t = useClubVocabularyT(useT(), apiCall)
  const router = useRouter()
  const queryClient = useQueryClient()
  // `?compose=occurrence:<id>` (#272): "Message the group" on a session page opens the composer addressed to it.
  const compose = useSearchParams().get('compose')
  const preset = React.useMemo(() => composePreset(compose), [compose])
  const [open, setOpen] = React.useState(preset !== null)
  const onPosted = React.useCallback(
    (posted: PostedThread) => {
      flash(t('communication.club.compose.sent', { count: String(posted.recipientCount) }), 'success')
      setOpen(false)
      void queryClient.invalidateQueries({ queryKey: INBOX_QUERY_KEY })
      if (posted.threadId) router.push(clubThreadHref(posted.threadId))
    },
    [t, queryClient, router],
  )
  return (
    <>
      <Button
        type="button"
        className="min-h-11"
        onClick={() => {
          setOpen(true)
        }}
        data-testid="club-messages-new"
      >
        {t('communication.club.compose.action')}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent closeAriaLabel={t('communication.club.compose.close')} data-testid="club-messages-compose">
          <DialogHeader>
            <DialogTitle>{t('communication.threads.create.title')}</DialogTitle>
            <DialogDescription>{t('communication.club.compose.help')}</DialogDescription>
          </DialogHeader>
          {open ? (
            <ThreadComposer
              embedded
              selectKinds={memberComposerKinds}
              onPosted={onPosted}
              initialAudience={preset ?? undefined}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  )
}

function Inbox({ profile }: { profile: MessagesProfile }) {
  const t = useClubVocabularyT(useT(), apiCall)
  const locale = useLocale()
  const canPost = useCanPost()
  // The header's ward switcher is the page's only ward filter (#1467): one ward of several narrows the inbox to it.
  const [context] = useMemberContext(profile)
  const wardId = memberWardFilter(profile, context)
  const query = useInbox(wardId)
  const ward = profile.wards.find((entry) => entry.personId === wardId) ?? null
  let body: React.ReactNode
  if (!query.data && query.isFetching) {
    body = <MemberSkeleton shape="rows" label={t('communication.club.loading')} />
  } else if (!query.data) {
    body = (
      <ErrorMessage
        label={t('communication.club.errors.load')}
        action={
          <Button type="button" variant="outline" className="min-h-11" onClick={() => void query.refetch()}>
            {t('communication.actions.retry')}
          </Button>
        }
      />
    )
  } else if (query.data.items.length === 0) {
    body = (
      <div
        className="refresh:rounded-card refresh:border refresh:bg-card refresh:p-4 flex flex-col items-start gap-2"
        data-testid="club-messages-empty"
      >
        <p className="text-muted-foreground">
          {ward ? t('communication.club.wards.empty', { name: ward.firstName }) : t('communication.club.empty')}
        </p>
        <WriteAction link />
      </div>
    )
  } else {
    body = (
      <ul className="refresh:gap-3 flex flex-col gap-2" data-testid="club-messages">
        {query.data.items.map((thread) => {
          const initials = authorInitials(lastAuthor(t, thread))
          return (
            <li key={thread.id}>
              <Link
                href={clubThreadHref(thread.id)}
                className="bg-card hover:bg-accent focus-visible:focus-indicator refresh:flex-row refresh:items-start refresh:gap-3 refresh:rounded-card refresh:p-4 flex min-h-11 flex-col gap-1 rounded-lg border p-3 outline-none"
                data-testid="club-thread"
                data-unread={thread.unread ? 'true' : 'false'}
                data-case={thread.isCase ? 'true' : 'false'}
              >
                {initials ? (
                  <span
                    aria-hidden="true"
                    className="bg-muted text-foreground refresh:flex hidden size-10 shrink-0 items-center justify-center rounded-full text-sm font-bold"
                  >
                    {initials}
                  </span>
                ) : null}
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="flex flex-wrap items-center gap-2">
                    {thread.unread ? (
                      <span data-testid="club-thread-unread">
                        <span className="refresh:hidden">
                          <StatusTag status="info">{t('communication.club.unread')}</StatusTag>
                        </span>
                        <span className="refresh:inline-flex hidden items-center">
                          <span aria-hidden="true" className="bg-destructive block size-2.5 rounded-full" />
                          <span className="sr-only">{t('communication.club.unread')}</span>
                        </span>
                      </span>
                    ) : null}
                    {thread.isCase ? (
                      <span data-testid="club-thread-case">
                        <StatusTag status="neutral">{t('communication.cases.badge')}</StatusTag>
                      </span>
                    ) : null}
                    <span
                      className={thread.unread ? 'refresh:font-extrabold font-semibold break-words' : 'break-words'}
                    >
                      {thread.subject}
                    </span>
                  </span>
                  <span className="text-muted-foreground text-sm break-words" data-testid="club-thread-meta">
                    {threadMeta(t, thread, locale)}
                  </span>
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
    )
  }
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{t('communication.club.title')}</h1>
        <div className="flex flex-wrap gap-2">
          <WriteAction />
          {canPost ? <NewAnnouncement /> : null}
        </div>
      </div>
      {body}
    </>
  )
}

export function ClubMessagesPage() {
  return <MessagesClubFrame>{(profile) => <Inbox profile={profile} />}</MessagesClubFrame>
}
