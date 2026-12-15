import { expect, test } from '@playwright/test'
import { getAuthToken } from '../_fixtures/auth'
import { cancelOccurrence, readNotifications, zoneInstant } from '../_fixtures/activities'
import { createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { coverClub, decideCover, oneOffTraining, openCover, readCover, settleCovers } from '../_fixtures/cover-requests'
import { getMe, putMe } from '../_fixtures/members'
import { uiTextIn } from '../_fixtures/ui-text'

// #1605 (QA follow-up of #1591, coach substitutions spec phase 1): an acceptance of a cover request that ended without
// a taker names the real reason — 409 `cover_request_withdrawn`, `cover_request_expired` or `cover_request_superseded`
// (a session cancelled, moved or given another coach), never "someone else was faster" — and the offer page shows that
// reason in Polish and English. When Marek withdraws a request Bartek has already accepted, Bartek gets one
// `activities.cover_withdrawn` notice; a request withdrawn while still open notifies nobody.
test.describe.configure({ timeout: 300_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

type Notice = { type?: string; linkHref?: string | null }
const withdrawnNotices = (items: readonly Notice[]) =>
  items.filter((item) => item.type === 'activities.cover_withdrawn')

test('ISSUE-1605 an ended cover request names its reason, and a withdrawal tells the colleague who accepted', async ({
  page,
  request,
}) => {
  const club = await createClub(request, 'issue-1605')
  try {
    const c = await coverClub(request, club)
    const at = (start: string, end: string, name: string) =>
      oneOffTraining(request, club, {
        groupId: c.zaki,
        placeId: c.pitch,
        name,
        date: c.tomorrow,
        coachPersonId: c.coach.personId,
        start,
        end,
      })

    // --- API: each ending answers its own 409 ---
    const early = await at('08:00', '09:00', 'Trening poranny')
    const expiring = await openCover(request, c.coach.token, early.id)
    // The job at 06:30 settles only the 08:00 session (deadline 06:00): the open request expires.
    expect(settleCovers(club, zoneInstant(c.tomorrow, '06:30'))).toMatchObject({ expired: 1, failed: 0 })
    const expired = await decideCover(request, c.piotr.token, expiring, 'accept')
    expect(expired.status, JSON.stringify(expired.body)).toBe(409)
    expect(expired.body).toMatchObject({ code: 'cover_request_expired' })

    const ten = await at('10:00', '11:00', 'Trening przedpołudniowy')
    const withdrawing = await openCover(request, c.coach.token, ten.id)
    const view = await readCover(request, c.coach.token, withdrawing)
    expect((await decideCover(request, c.coach.token, withdrawing, 'withdraw', view.body?.updatedAt)).status).toBe(200)
    const withdrawn = await decideCover(request, c.piotr.token, withdrawing, 'accept')
    expect(withdrawn.status, JSON.stringify(withdrawn.body)).toBe(409)
    expect(withdrawn.body).toMatchObject({ code: 'cover_request_withdrawn' })

    const noon = await at('12:00', '13:00', 'Trening południowy')
    const superseding = await openCover(request, c.coach.token, noon.id)
    const cancelled = await cancelOccurrence(
      request,
      c.academyCoordinator.token,
      noon.id,
      'Boisko zamknięte',
      noon.updatedAt,
    )
    expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200)
    const superseded = await decideCover(request, c.piotr.token, superseding, 'accept')
    expect(superseded.status, JSON.stringify(superseded.body)).toBe(409)
    expect(superseded.body).toMatchObject({ code: 'cover_request_superseded' })

    // Someone else was faster still answers `cover_request_taken`.
    const evening = await at('17:00', '18:00', 'Trening wieczorny')
    const accepted = await openCover(request, c.coach.token, evening.id)
    expect((await decideCover(request, c.bartek.token, accepted, 'accept')).status).toBe(200)
    const taken = await decideCover(request, c.piotr.token, accepted, 'accept')
    expect(taken.status, JSON.stringify(taken.body)).toBe(409)
    expect(taken.body).toMatchObject({ code: 'cover_request_taken' })

    // --- Marek withdraws the request Bartek accepted: Bartek is told, once ---
    const acceptedView = await readCover(request, c.coach.token, accepted)
    const pulled = await decideCover(request, c.coach.token, accepted, 'withdraw', acceptedView.body?.updatedAt)
    expect(pulled.status, JSON.stringify(pulled.body)).toBe(200)
    await expect
      .poll(async () => withdrawnNotices(await readNotifications(request, c.bartek.token)).length, { timeout: 30_000 })
      .toBe(1)
    const [notice] = withdrawnNotices(await readNotifications(request, c.bartek.token))
    expect(notice?.linkHref).toBe(`/club/cover-requests/${accepted}`)
    expect(withdrawnNotices(await readNotifications(request, c.coach.token))).toHaveLength(0)
    // The request withdrawn while open (10:00) notified none of its candidates.
    expect(withdrawnNotices(await readNotifications(request, c.piotr.token))).toHaveLength(0)

    // --- Browser (375 px): Piotr has the offer open when it is withdrawn (pl), then when it is cancelled (en) ---
    const password = await signInBrowser(page, request, club, c.piotr.userId, c.piotr.email)
    const piotrToken = await getAuthToken(request, c.piotr.email, password)
    const setLocale = async (locale: 'en' | 'pl') => {
      const me = await getMe(request, piotrToken)
      const set = await putMe(request, piotrToken, { preferredLocale: locale }, me.body?.person.updatedAt)
      expect(set.status, JSON.stringify(set.body)).toBe(200)
    }
    await page.setViewportSize({ width: 375, height: 812 })
    page.setDefaultTimeout(30_000)

    await setLocale('pl')
    const fourteen = await at('14:00', '15:00', 'Trening popołudniowy')
    const plOffer = await openCover(request, c.coach.token, fourteen.id)
    await page.goto(`/club/cover-requests/${plOffer}`)
    await expect(page.getByTestId('club-cover-accept')).toHaveText(uiTextIn('pl', 'activities.cover.accept.action'))
    const plView = await readCover(request, c.coach.token, plOffer)
    expect((await decideCover(request, c.coach.token, plOffer, 'withdraw', plView.body?.updatedAt)).status).toBe(200)
    await page.getByTestId('club-cover-accept').click()
    await expect(page.getByTestId('club-cover-ended')).toHaveText(
      uiTextIn('pl', 'activities.errors.cover_request_withdrawn'),
    )
    await expect(page.getByTestId('club-cover-taken')).toHaveCount(0)

    await setLocale('en')
    const nineteen = await at('19:00', '20:00', 'Trening późny')
    const enOffer = await openCover(request, c.coach.token, nineteen.id)
    await page.goto(`/club/cover-requests/${enOffer}`)
    await expect(page.getByTestId('club-cover-accept')).toHaveText(uiTextIn('en', 'activities.cover.accept.action'))
    const enCancelled = await cancelOccurrence(
      request,
      c.academyCoordinator.token,
      nineteen.id,
      'Boisko zamknięte',
      nineteen.updatedAt,
    )
    expect(enCancelled.status, JSON.stringify(enCancelled.body)).toBe(200)
    await page.getByTestId('club-cover-accept').click()
    await expect(page.getByTestId('club-cover-ended')).toHaveText(
      uiTextIn('en', 'activities.errors.cover_request_superseded'),
    )
  } finally {
    await club.cleanup()
  }
})
