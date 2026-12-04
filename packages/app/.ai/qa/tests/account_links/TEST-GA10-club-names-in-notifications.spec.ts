import { expect, test, type APIRequestContext } from '@playwright/test'
import { readNotifications, type NotificationItem } from '../_fixtures/activities'
import {
  clubAtAddress,
  invitationFor,
  linkThroughApi,
  memberWithPassword,
  membershipsOf,
  tokenIn,
  type ClubAtAddress,
} from '../_fixtures/account-links'
import { testEmailFor } from '../_fixtures/club'
import { startClubDomainApp, type ClubDomainApp } from '../_fixtures/club-domain'
import { postThread, settledDeliveries } from '../_fixtures/communication'
import { updateClubSettings } from '../_fixtures/members'
import { uiTextIn } from '../_fixtures/ui-text'

// TEST-GA10 (guardian account spec phase 5, DD-GA12, REQ-GA08, AC-GA08; #1143): club B's administrator sends one
// message to G, a guardian whose B account is linked with club A, and to H, a guardian of B alone. G's in-app notice
// carries the club title key with B's short name, so in both languages its title starts with "<short name>: "; H's
// notice keeps the plain title key and no club variable (Q-GA06). A second app process runs with the club domain and
// `VEREINO_ACCOUNT_LINKS=1` for the link; the message goes through the shared app and its dispatch worker.
test.describe.configure({ mode: 'serial', timeout: 600_000 })

const ANNOUNCEMENT = 'communication.announcement'
const TITLE_KEY = 'communication.notifications.announcement.title'

type StoredNotice = NotificationItem & { titleKey?: string | null }

let app: ClubDomainApp
let clubA: ClubAtAddress
let clubB: ClubAtAddress
const cleanups: Array<() => Promise<void>> = []

test.beforeAll(async ({ request }) => {
  test.setTimeout(300_000)
  app = await startClubDomainApp({ VEREINO_ACCOUNT_LINKS: '1' })
  cleanups.push(() => app.stop())
  clubA = await clubAtAddress(request, app, 'ga10a')
  cleanups.push(() => clubA.club.cleanup())
  clubB = await clubAtAddress(request, app, 'ga10b')
  cleanups.push(() => clubB.club.cleanup())
})

test.afterAll(async () => {
  test.setTimeout(120_000)
  for (const cleanup of cleanups.reverse()) await cleanup()
})

/** The token user's one announcement notice (each user is new), once the dispatch has created it. */
async function noticeOf(request: APIRequestContext, token: string): Promise<StoredNotice> {
  let notice: StoredNotice | undefined
  await expect
    .poll(
      async () => {
        const items = (await readNotifications(request, token)) as StoredNotice[]
        notice = items.find((item) => item.type === ANNOUNCEMENT)
        return notice !== undefined
      },
      { timeout: 60_000, message: 'the announcement notice' },
    )
    .toBe(true)
  return notice as StoredNotice
}

test('TEST-GA10 a linked guardian’s notification titles start with the club’s short name; a single-club guardian’s do not', async ({
  request,
}) => {
  const shortName = `KS Orzeł ${clubB.slug.slice(-6)}`
  const settings = await updateClubSettings(request, clubB.club.adminToken, { shortName })
  expect(settings.status, JSON.stringify(settings.body)).toBe(200)

  // G: an account in A, linked with B's invitation; H: a guardian of B only.
  const email = testEmailFor('Anna')
  const guardian = await memberWithPassword(request, clubA, email, 'Anna')
  const invitation = await invitationFor(request, clubB, email, 'Anna')
  const aToken = (await tokenIn(request, email, guardian.password, clubA.tenantId)).token
  const linked = await linkThroughApi(request, clubA, clubB, invitation, aToken)
  expect(linked.status, JSON.stringify(linked.body)).toBe(200)
  expect((await membershipsOf([guardian.userId, invitation.userId])).length).toBe(2)
  const single = await memberWithPassword(request, clubB, testEmailFor('Hanna'), 'Hanna')

  // B's administrator writes to both.
  const posted = await postThread(request, clubB.club.adminToken, {
    audience: { kind: 'persons', ids: [invitation.personId, single.personId] },
    subject: 'Zbiórka w sobotę',
    body: 'Zbiórka o 9:00.',
  })
  expect(posted.status, JSON.stringify(posted.body)).toBe(201)
  const threadId = String(posted.body?.threadId)
  const delivered = await settledDeliveries(request, clubB.club.adminToken, threadId)
  expect(delivered.filter((item) => item.channel === 'in_app').map((item) => item.status)).toEqual(['sent', 'sent'])

  // G at B: the club title key and B's short name.
  const gToken = await tokenIn(request, email, guardian.password, clubB.tenantId)
  expect(gToken.status).toBe(200)
  const gNotice = await noticeOf(request, gToken.token)
  expect(gNotice.titleKey).toBe(`${TITLE_KEY}WithClub`)
  expect(gNotice.titleVariables).toMatchObject({ club: shortName })
  for (const locale of ['pl', 'en'] as const) {
    const title = uiTextIn(locale, String(gNotice.titleKey)).replace('{club}', String(gNotice.titleVariables?.club))
    expect(title).toBe(`${shortName}: ${uiTextIn(locale, TITLE_KEY)}`)
  }

  // H: the title as before, without the club.
  const hToken = await tokenIn(request, single.email, single.password, clubB.tenantId)
  expect(hToken.status).toBe(200)
  const hNotice = await noticeOf(request, hToken.token)
  expect(hNotice.titleKey).toBe(TITLE_KEY)
  expect(hNotice.titleVariables?.club).toBeUndefined()

  // G's own club A got nothing from B's message.
  expect((await readNotifications(request, aToken)).some((item) => item.type === ANNOUNCEMENT)).toBe(false)
})
