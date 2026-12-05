// TEST-N11 of the navigation spec (#258): the member frames read the shell labels of `@vereino/ui` from their own
// catalog prefix, so the bar must read the same in every module. Every key of `MEMBER_SHELL_LABEL_KEYS` exists under
// each frame's prefix, in pl and en, with the same value (every frame since #1181, which found `enrolment` short of two).
import { describe, expect, it } from '@jest/globals'
import { MEMBER_SHELL_LABEL_KEYS } from '@vereino/ui'
import accountLinksEn from '../../modules/account_links/i18n/en.json'
import accountLinksPl from '../../modules/account_links/i18n/pl.json'
import activitiesEn from '../../modules/activities/i18n/en.json'
import activitiesPl from '../../modules/activities/i18n/pl.json'
import communicationEn from '../../modules/communication/i18n/en.json'
import communicationPl from '../../modules/communication/i18n/pl.json'
import dutiesEn from '../../modules/duties/i18n/en.json'
import dutiesPl from '../../modules/duties/i18n/pl.json'
import enrolmentEn from '../../modules/enrolment/i18n/en.json'
import enrolmentPl from '../../modules/enrolment/i18n/pl.json'
import facilitiesEn from '../../modules/facilities/i18n/en.json'
import facilitiesPl from '../../modules/facilities/i18n/pl.json'
import groupsEn from '../../modules/groups/i18n/en.json'
import groupsPl from '../../modules/groups/i18n/pl.json'
import openEventsEn from '../../modules/open_events/i18n/en.json'
import openEventsPl from '../../modules/open_events/i18n/pl.json'
import paymentsEn from '../../modules/payments/i18n/en.json'
import paymentsPl from '../../modules/payments/i18n/pl.json'
import peopleEn from '../../modules/people/i18n/en.json'
import peoplePl from '../../modules/people/i18n/pl.json'
import trainingEn from '../../modules/training/i18n/en.json'
import trainingPl from '../../modules/training/i18n/pl.json'

type Catalog = Record<string, string>

const FRAMES: { prefix: string; catalogs: Record<'pl' | 'en', Catalog> }[] = [
  { prefix: 'people.club.nav', catalogs: { pl: peoplePl, en: peopleEn } },
  { prefix: 'activities.club.nav', catalogs: { pl: activitiesPl, en: activitiesEn } },
  { prefix: 'communication.club.nav', catalogs: { pl: communicationPl, en: communicationEn } },
  { prefix: 'payments.club.nav', catalogs: { pl: paymentsPl, en: paymentsEn } },
  { prefix: 'facilities.places.nav', catalogs: { pl: facilitiesPl, en: facilitiesEn } },
  { prefix: 'account_links.club.nav', catalogs: { pl: accountLinksPl, en: accountLinksEn } },
  { prefix: 'duties.member.nav', catalogs: { pl: dutiesPl, en: dutiesEn } },
  { prefix: 'enrolment.club.nav', catalogs: { pl: enrolmentPl, en: enrolmentEn } },
  { prefix: 'groups.club.nav', catalogs: { pl: groupsPl, en: groupsEn } },
  { prefix: 'open_events.club.nav', catalogs: { pl: openEventsPl, en: openEventsEn } },
  { prefix: 'training.club.nav', catalogs: { pl: trainingPl, en: trainingEn } },
]

describe.each(['pl', 'en'] as const)('member nav labels in %s', (locale) => {
  it.each(MEMBER_SHELL_LABEL_KEYS.map((key) => [key]))('%s reads the same in every member frame catalog', (key) => {
    const catalogKey = key === 'nav' ? 'label' : key
    const values = FRAMES.map(({ prefix, catalogs }) => [prefix, catalogs[locale][`${prefix}.${catalogKey}`]])
    for (const [prefix, value] of values) expect([prefix, typeof value]).toEqual([prefix, 'string'])
    expect(new Set(values.map(([, value]) => value)).size).toBe(1)
  })
})
