// `/privacy` — Vereino's own privacy policy (Google Play spec REQ-GP05, GP-AC-05; #1191): the store listing, the club
// finder and the sign-in page link it. It describes the app and Vereino's role (processor for the clubs, controller of
// its own operation data) and leads to each club's own notice through the club finder. Static and sessionless; the
// publisher's name and the operator's address come from configuration only (`VEREINO_STORE_PUBLISHER_NAME`,
// `VEREINO_OPERATOR_CONTACT_EMAIL`), never from the repository (D-055 §5). The wording waits for the lawyer (Q-GP11,
// Q-GP12) before the store release.
import Link from 'next/link'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import { DOCUMENT_LINK_CLASS, VereinoDocument } from '../../components/VereinoDocument'
import { ACCOUNT_DELETION_PATH, CLUB_FINDER_PATH, FINDER_CLUB_PLACEHOLDER, configuredText } from '../../lib/store-app'

const CLUB_NOTICE_HREF = `${CLUB_FINDER_PATH}?next=${encodeURIComponent(`/p/${FINDER_CLUB_PLACEHOLDER}/privacy`)}`

export default async function VereinoPrivacyPage() {
  const { t } = await resolveTranslations()
  const publisher =
    configuredText(process.env, 'VEREINO_STORE_PUBLISHER_NAME') ?? t('club_core.vereinoPrivacy.publisherFallback')
  const email = configuredText(process.env, 'VEREINO_OPERATOR_CONTACT_EMAIL')
  const paragraph = (key: string) => <p>{t(`club_core.vereinoPrivacy.${key}`, { publisher })}</p>
  return (
    <VereinoDocument
      testId="vereino-privacy"
      title={t('club_core.vereinoPrivacy.title')}
      homeLabel={t('club_core.finder.home')}
      intro={
        <>
          <p>{t('club_core.vereinoPrivacy.intro', { publisher })}</p>
        </>
      }
      sections={[
        { id: 'role', heading: t('club_core.vereinoPrivacy.role.heading'), body: paragraph('role.body') },
        {
          id: 'club',
          heading: t('club_core.vereinoPrivacy.club.heading'),
          body: (
            <>
              {paragraph('club.body')}
              <p>
                <Link href={CLUB_NOTICE_HREF} className={DOCUMENT_LINK_CLASS} data-testid="vereino-privacy-club-notice">
                  {t('club_core.vereinoPrivacy.club.link')}
                </Link>
              </p>
            </>
          ),
        },
        { id: 'data', heading: t('club_core.vereinoPrivacy.data.heading'), body: paragraph('data.body') },
        { id: 'device', heading: t('club_core.vereinoPrivacy.device.heading'), body: paragraph('device.body') },
        { id: 'sharing', heading: t('club_core.vereinoPrivacy.sharing.heading'), body: paragraph('sharing.body') },
        {
          id: 'retention',
          heading: t('club_core.vereinoPrivacy.retention.heading'),
          body: paragraph('retention.body'),
        },
        { id: 'children', heading: t('club_core.vereinoPrivacy.children.heading'), body: paragraph('children.body') },
        { id: 'rights', heading: t('club_core.vereinoPrivacy.rights.heading'), body: paragraph('rights.body') },
        {
          id: 'deletion',
          heading: t('club_core.vereinoPrivacy.deletion.heading'),
          body: (
            <>
              {paragraph('deletion.body')}
              <p>
                <Link
                  href={ACCOUNT_DELETION_PATH}
                  className={DOCUMENT_LINK_CLASS}
                  data-testid="vereino-privacy-deletion"
                >
                  {t('club_core.vereinoPrivacy.deletion.link')}
                </Link>
              </p>
            </>
          ),
        },
        {
          id: 'contact',
          heading: t('club_core.vereinoPrivacy.contact.heading'),
          body: email ? (
            <p data-testid="vereino-privacy-contact">
              {t('club_core.vereinoPrivacy.contact.body')}{' '}
              <a href={`mailto:${email}`} className={DOCUMENT_LINK_CLASS}>
                {email}
              </a>
            </p>
          ) : (
            paragraph('contact.club')
          ),
        },
      ]}
    />
  )
}
