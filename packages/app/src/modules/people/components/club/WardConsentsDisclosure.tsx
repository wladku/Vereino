'use client'
// A ward's consents on `/club/profile`, collapsed by default (#1946, phone review #1903: the page ran to about 5,900 px
// at 375 px for a guardian with two children). The toggle is one line — "Consents: {given} of {total} given" and, when a
// consent waits for the guardian, a warning tag "Needs an answer: {count}" — and a section with such a consent starts
// open. The toggle is a button with `aria-expanded` and `aria-controls`; the list stays in the DOM with `hidden` while
// collapsed. A link to the section (or into it), such as the profile's jump list (#1468), opens it: on load with the
// address's hash, on `hashchange`, and on a click on an in-page link that names it.
import * as React from 'react'
import { ChevronDown } from 'lucide-react'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { StatusTag, useClubVocabularyT } from '@vereino/ui'
import { summarizeWardConsents } from '../../lib/ward-consent-summary'
import { ConsentList } from './ConsentList'
import { WARD_CONSENT_KINDS, type ConsentTexts, type WardConsents } from './member-client'

/** The id of a ward's consent section on the profile, the target of links that open it. */
export function wardConsentsSectionId(wardPersonId: string): string {
  return `club-profile-ward-consents-${wardPersonId}`
}

/** True when the in-page target `hash` ("#id") is the element with `id` or lies inside it. */
function hashTargets(hash: string, id: string): boolean {
  if (!hash.startsWith('#') || hash.length < 2) return false
  const target = document.getElementById(decodeURIComponent(hash.slice(1)))
  const own = document.getElementById(id)
  return target !== null && own !== null && own.contains(target)
}

/** Opens the section `id` whenever a link points to it or into it (load hash, `hashchange`, in-page link click). */
function useOpenWhenLinked(id: string, open: () => void) {
  React.useEffect(() => {
    if (hashTargets(window.location.hash, id)) open()
    const onHashChange = () => {
      if (hashTargets(window.location.hash, id)) open()
    }
    const onClick = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest('a[href^="#"]') : null
      const href = link?.getAttribute('href')
      if (href && hashTargets(href, id)) open()
    }
    window.addEventListener('hashchange', onHashChange)
    document.addEventListener('click', onClick, true)
    return () => {
      window.removeEventListener('hashchange', onHashChange)
      document.removeEventListener('click', onClick, true)
    }
  }, [id, open])
}

export function WardConsentsDisclosure({
  wardPersonId,
  consents,
  timeZone,
  texts,
  imageOwner,
}: {
  wardPersonId: string
  consents: WardConsents
  timeZone: string
  texts?: ConsentTexts
  /** The guardian whose own grant of `image` counts (#1005). */
  imageOwner: string
}) {
  const t = useClubVocabularyT(useT(), apiCall)
  const summary = summarizeWardConsents(WARD_CONSENT_KINDS, consents, imageOwner)
  const [expanded, setExpanded] = React.useState(summary.needsAnswer > 0)
  const openSection = React.useCallback(() => {
    setExpanded(true)
  }, [])
  const sectionId = wardConsentsSectionId(wardPersonId)
  const listId = `${sectionId}-list`
  useOpenWhenLinked(sectionId, openSection)
  return (
    <div
      id={sectionId}
      className="flex scroll-mt-4 flex-col gap-2"
      data-testid="club-profile-ward-consents"
      data-expanded={expanded ? 'true' : 'false'}
    >
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={listId}
        className="focus-visible:ring-ring hover:bg-muted/50 -mx-2 flex min-h-11 items-center gap-2 rounded-md px-2 text-left text-sm focus-visible:ring-2 focus-visible:outline-none"
        data-testid="club-profile-ward-consents-toggle"
        onClick={() => {
          setExpanded((current) => !current)
        }}
      >
        <span className="flex flex-1 flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-medium" data-testid="club-profile-ward-consents-summary">
            {t('people.club.profile.wards.consentsSummary', {
              given: String(summary.given),
              total: String(summary.total),
            })}
          </span>
          {summary.needsAnswer > 0 ? (
            <span data-testid="club-profile-ward-consents-needs-answer">
              <StatusTag status="warning">
                {t('people.club.profile.wards.consentsNeedAnswer', { count: String(summary.needsAnswer) })}
              </StatusTag>
            </span>
          ) : null}
        </span>
        <ChevronDown
          className={`size-4 shrink-0 transition-transform motion-reduce:transition-none ${expanded ? 'rotate-180' : ''}`}
          aria-hidden
        />
      </button>
      <div id={listId} hidden={!expanded}>
        <ConsentList consents={consents} timeZone={timeZone} texts={texts} imageOwner={imageOwner} />
      </div>
    </div>
  )
}
