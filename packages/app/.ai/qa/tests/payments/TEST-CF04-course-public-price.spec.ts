import { expect, test, type Page } from '@playwright/test'
import { addDays } from '../_fixtures/activities'
import {
  expectNoPageOverflow,
  prepareForAccessibilityScan,
  scanBlockingViolations,
  switchColorScheme,
} from '../_fixtures/axe'
import { calendarDate, createClub, uniqueSuffix } from '../_fixtures/club'
import { create } from '../_fixtures/club-structure'
import { createGroup, getGroup, updateGroup } from '../_fixtures/groups'
import { createFee, periodFromNow } from '../_fixtures/payments'
import { publicGet, publish, putSectionPublic } from '../_fixtures/publication'
import { uiText } from '../_fixtures/ui-text'

// TEST-CF04 (course fees spec phase 1, REQ-CF05, AC-CF04; #1489): Dev Academy publishes its prices; the public group
// "Pływanie — początkujący" of Basen has a course fee of 450.00 zł for 15 sessions whose term starts next month. The
// section page's `prices` block carries the course with its sessions and term (a course is shown before its term
// starts), and the card reads "450 zł for 15 sessions, {term}" at 375 px in both locales and both colour schemes, with
// no blocking axe violation. A course whose term has ended is not shown. A second public group, "Pływanie — średni",
// sells its 600.00 zł course in 3 instalments: its card adds "or in 3 instalments" (REQ-CF05 phase 3 wording, #1640)
// and the block carries only the count, while the one-payment course keeps today's text.
test.describe.configure({ timeout: 240_000 })

type SectionBlocks = {
  prices?: {
    groups: {
      groupId: string
      fees: {
        amount: number
        period: string
        course?: { sessionCount: number; startsOn: string; endsOn: string; instalmentCount?: number }
      }[]
    }[]
  }
}

async function setGuestLocale(page: Page, locale: 'en' | 'pl') {
  const response = await page.request.post('/api/auth/locale', { data: { locale } })
  expect(response.ok()).toBe(true)
}

function termText(startsOn: string, endsOn: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).formatRange(new Date(`${startsOn}T00:00:00Z`), new Date(`${endsOn}T00:00:00Z`))
}

test('TEST-CF04 the public group page shows a course price with its sessions and term', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'test-cf04')
  try {
    const admin = club.adminToken
    const slug = `tcf04-${uniqueSuffix()}`
    const today = calendarDate()
    const termStart = `${periodFromNow(1)}-15`
    const termEnd = addDays(termStart, 98)
    const pool = await create(request, admin, 'sections', { name: 'Basen' })
    expect((await putSectionPublic(request, admin, pool, { isPublic: true, publicSlug: 'basen' })).status).toBe(200)
    const swim = await createGroup(request, admin, {
      sectionId: pool,
      name: 'Pływanie — początkujący',
      kind: 'class_group',
    })
    const before = await getGroup(request, admin, swim)
    const made = await updateGroup(
      request,
      admin,
      { id: swim, isPublic: true, publicDescription: 'Kurs pływania dla dzieci.' },
      String(before.body?.updatedAt),
    )
    expect(made.status, JSON.stringify(made.body)).toBe(200)
    const course = {
      groupId: swim,
      period: 'course',
      amount: 45000,
      dueDay: 1,
      sessionCount: 15,
    }
    await createFee(request, admin, { ...course, name: 'Pływanie — wiosna', validFrom: termStart, validTo: termEnd })
    // Last term's course has ended: not shown.
    await createFee(request, admin, {
      ...course,
      name: 'Pływanie — jesień',
      amount: 39900,
      validFrom: addDays(today, -120),
      validTo: addDays(today, -1),
    })
    const middle = await createGroup(request, admin, {
      sectionId: pool,
      name: 'Pływanie — średni',
      kind: 'class_group',
    })
    const middleBefore = await getGroup(request, admin, middle)
    const middleMade = await updateGroup(
      request,
      admin,
      { id: middle, isPublic: true, publicDescription: 'Kurs pływania dla średniozaawansowanych.' },
      String(middleBefore.body?.updatedAt),
    )
    expect(middleMade.status, JSON.stringify(middleMade.body)).toBe(200)
    await createFee(request, admin, {
      ...course,
      groupId: middle,
      name: 'Pływanie — średni, wiosna',
      amount: 60000,
      validFrom: termStart,
      validTo: termEnd,
      instalments: [
        { dueOn: addDays(termStart, -1), amount: 20000 },
        { dueOn: addDays(termStart, 27), amount: 20000 },
        { dueOn: addDays(termStart, 55), amount: 20000 },
      ],
    })
    await publish(request, admin, slug, ['description_schedule', 'prices'])

    const result = await publicGet(request, `/api/club_core/public/${slug}/sections/basen`)
    expect(result.status, JSON.stringify(result.body)).toBe(200)
    const blocks = (result.body as { blocks: SectionBlocks }).blocks
    const shownGroups = blocks.prices?.groups ?? []
    expect(shownGroups.find((group) => group.groupId === middle)).toEqual({
      groupId: middle,
      fees: [
        {
          amount: 60000,
          currency: 'PLN',
          period: 'course',
          siblingDiscountPercent: null,
          course: { sessionCount: 15, startsOn: termStart, endsOn: termEnd, instalmentCount: 3 },
        },
      ],
    })
    expect(shownGroups.filter((group) => group.groupId !== middle)).toEqual([
      {
        groupId: swim,
        fees: [
          {
            amount: 45000,
            currency: 'PLN',
            period: 'course',
            siblingDiscountPercent: null,
            course: { sessionCount: 15, startsOn: termStart, endsOn: termEnd },
          },
        ],
      },
    ])

    page.setDefaultTimeout(30_000)
    await prepareForAccessibilityScan(page)
    await page.setViewportSize({ width: 375, height: 812 })
    const fee = page.getByTestId(`public-group-${swim}`).getByTestId('public-group-fee')
    const split = page.getByTestId(`public-group-${middle}`).getByTestId('public-group-fee')
    for (const locale of ['pl', 'en'] as const) {
      await setGuestLocale(page, locale)
      await page.goto(`/p/${slug}/sections/basen`)
      await expect(fee).toContainText(uiText('club_core.public.classes.courseSessions.many', { params: { count: 15 } }))
      await expect(fee).toContainText(termText(termStart, termEnd, locale))
      await expect(fee).toContainText('450')
      await expect(fee).not.toContainText('399')
      await expect(fee).not.toContainText(uiText('club_core.public.classes.courseInstalments.few'))
      await expect(split).toContainText('600')
      await expect(split).toContainText(termText(termStart, termEnd, locale))
      await expect(split).toContainText(
        uiText('club_core.public.classes.courseInstalments.few', { params: { count: 3 } }),
      )
    }
    await expectNoPageOverflow(page, 375)
    for (const scheme of ['light', 'dark'] as const) {
      await switchColorScheme(page, scheme)
      expect(await scanBlockingViolations(page, testInfo, {}), `axe ${scheme}`).toEqual([])
    }
  } finally {
    await club.cleanup()
  }
})
