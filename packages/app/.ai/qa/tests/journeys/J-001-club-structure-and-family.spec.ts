import { expect, test, type Locator, type Page } from '@playwright/test'
import { getAuthToken } from '../_fixtures/auth'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
import {
  OPTIMISTIC_LOCK_HEADER,
  birthDateTurning,
  call,
  createClub,
  createPerson,
  createStaff,
  expectRoles,
  getPerson,
  uniqueSuffix,
} from '../_fixtures/club'
import { list, signInBrowser, signOutBrowser, switchBrowserUser } from '../_fixtures/club-structure'
import {
  acceptInvitation,
  capturedEmails,
  checkOwnPayments,
  getMe,
  passwordSetupUrlOf,
  signInThroughForm,
  type CapturedEmail,
} from '../_fixtures/members'
import { guardianships, persons } from '../_fixtures/people'
import { getSettings, publicGet, type PublicSectionPage } from '../_fixtures/publication'
import { uiText } from '../_fixtures/ui-text'

// J-001 (club spec *User Journeys*, phase 1) end to end on one fresh tenant, driven through the pages the way the club
// administrator, the guardian and the ward use them — the phase 1 exit gate of epic #21. The API is used only for the
// setup J-001 does not describe (the two coordinators' person records, Marek's sign-in), for the step that happens
// outside the browser (the invitation e-mail, read from the test mailbox) and to check what was stored. The exit gate
// rides on the same tenant: axe in light and dark mode at 375 px on one page each of `/backend/club/*`,
// `/backend/people/*`, `/club` and `/p/[clubSlug]`, the "Access denied" page for a user without the feature, and the
// public section page with exactly the blocks the publication settings enable. Where the installed product differs
// from J-001's wording, the installed behaviour accepted with stories #25–#29 is asserted (see the comments).
test.describe.configure({ timeout: 600_000 })

const SECTIONS = ['Akademia piłkarska', 'Basen', 'Zumba', 'Szachy', 'Cheerleader'] as const
const FAMILY_NAME = 'Nowak'
const NO_COORDINATOR = uiText('club_core.sections.noCoordinator', { exact: true })
const ACCESS_DENIED = uiText('auth.accessDenied.title')
const CONFLICT = /modified by someone else|zmodyfikowany przez/
const POOL_PUBLIC = {
  description: 'Nauka pływania dla dzieci od 6 lat, w grupach według umiejętności.',
  conditions: 'Strój kąpielowy, czepek, podpisana deklaracja.',
  contactName: 'Koordynator basenu',
  contactEmail: 'basen@example.org',
  contactPhone: '+48 600 100 200',
}

type StoredSettings = { shortName: string | null; ownAccountMinAge: number; publicSlug: string | null }
type StoredPlace = {
  id: string
  name: string | null
  kind: string | null
  parentPlaceId: string | null
  ownerInstitutionId: string | null
  isExternal: boolean
}
type StoredInstitution = { id: string; name: string | null; type: string | null }

/** The text input of a `CrudForm` field (its labels are not bound to the inputs; lesson `integration-fixture-…`). */
function crudInput(scope: Page | Locator, field: string): Locator {
  return scope.locator(`[data-crud-field-id="${field}"] input`)
}

async function checkCrudBox(scope: Page | Locator, field: string): Promise<void> {
  const box = scope
    .locator(
      `[data-crud-field-id="${field}"] button[role="checkbox"], [data-crud-field-id="${field}"] input[type="checkbox"]`,
    )
    .first()
  await box.click()
  await expect(box).toBeChecked()
}

async function chooseCrudOption(page: Page, field: string, option: RegExp): Promise<void> {
  // A field of the empty-picker pattern (people life-cycle spec REQ-L14) is a native select: pick by its label.
  const native = page.locator(`[data-crud-field-id="${field}"] select`)
  if ((await native.count()) > 0) {
    await expect(async () => {
      const labels = await native.locator('option').allTextContents()
      const label = labels.find((text) => option.test(text))
      expect(label).toBeDefined()
      await native.selectOption({ label: String(label) }, { timeout: 2_000 })
    }).toPass({ timeout: 30_000 })
    return
  }
  await page.locator(`[data-crud-field-id="${field}"] [role="combobox"]`).click()
  await page.getByRole('option', { name: option }).click()
}

/** Picks a person in a `LookupSelect` (searched by last name) inside `scope`; `search` is that picker's placeholder. */
async function lookupPerson(scope: Locator, search: RegExp, lastName: string, fullName: string): Promise<void> {
  await scope.getByPlaceholder(search).fill(lastName)
  await scope.getByRole('option', { name: new RegExp(fullName) }).click()
  // Open Mercato 0.10 collapses the list into one summary row once the host adopts the pick, so the chosen option
  // leaves the DOM right after the click: its `aria-selected` lasts one render. The summary is the lasting proof.
  await expect(scope.getByTestId('lookup-select-selected')).toContainText(fullName)
}

async function createPersonThroughForm(
  page: Page,
  person: { firstName: string; lastName: string; birthDate: string },
): Promise<string> {
  await page.goto('/backend/people/persons/create')
  await crudInput(page, 'firstName').fill(person.firstName)
  await crudInput(page, 'lastName').fill(person.lastName)
  // The date of birth is a native date input (typed, not picked), so it takes the ISO value directly.
  await crudInput(page, 'birthDate').fill(person.birthDate)
  await page
    .getByRole('button', { name: uiText('people.common.create', { exact: true }) })
    .first()
    .click()
  // A created person opens on the guardianship tab, where F-01 continues (#84).
  await expect(page).toHaveURL(/\/backend\/people\/persons\/[0-9a-f-]{36}\?tab=guardianship$/)
  await expect(page.getByRole('heading', { level: 1, name: `${person.firstName} ${person.lastName}` })).toBeVisible()
  await expect(page.getByRole('tab', { name: /Guardianship|Opieka/ })).toHaveAttribute('aria-selected', 'true')
  return new URL(page.url()).pathname.split('/').pop() as string
}

async function openAccountTab(page: Page, personId: string): Promise<void> {
  await page.goto(`/backend/people/persons/${personId}`)
  await page.getByRole('tab', { name: uiText('people.account.title', { exact: true }) }).click()
}

test('J-001 club structure and a family on a fresh tenant: settings, sections with coordinators, places, institution, family, accounts, guardian sign-in, errors; phase 1 exit gate', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'j-001')
  try {
    page.setDefaultTimeout(30_000)
    const slug = `dev-academy-${uniqueSuffix()}`

    // Setup J-001 does not describe: the two coordinators' person records (Marek with an account for step 5).
    const marek = await createStaff(request, club, {
      firstName: 'Marek',
      lastName: 'Lis',
      birthDate: birthDateTurning(41),
    })
    const ewaId = await createPerson(request, club.adminToken, {
      firstName: 'Ewa',
      lastName: 'Wrona',
      birthDate: birthDateTurning(35),
    })
    // The last-name search behind the person pickers runs on search tokens that are built after the write.
    for (const [lastName, id] of [
      ['Lis', marek.personId],
      ['Wrona', ewaId],
    ] as const) {
      await expect
        .poll(async () => (await persons(request, club.adminToken, `&lastName=${lastName}`)).items.map((p) => p.id))
        .toEqual([id])
    }

    const adminPassword = await signInBrowser(page, request, club, club.adminUserId, club.tenant.email)
    club.adminToken = await getAuthToken(request, club.tenant.email, adminPassword)

    const sectionIds = new Map<string, string>()

    await test.step('step 1: settings, publication, five sections with coordinators, places and the municipality', async () => {
      // `/backend/club/settings`: the short name and the account age threshold 13 (default 16).
      await page.goto('/backend/club/settings')
      await crudInput(page, 'shortName').fill('Dev Academy')
      await crudInput(page, 'ownAccountMinAge').fill('13')
      await page
        .getByRole('button', { name: uiText('club_core.settings.save', { exact: true }) })
        .first()
        .click()
      await expect(page.getByText(uiText('club_core.settings.flash.saved')).first()).toBeVisible()
      await expect
        .poll(async () => {
          const stored = await call<StoredSettings>(request, 'GET', '/api/club_core/settings', club.adminToken)
          return { shortName: stored.body?.shortName, ownAccountMinAge: stored.body?.ownAccountMinAge }
        })
        .toEqual({ shortName: 'Dev Academy', ownAccountMinAge: 13 })

      // The public slug lives on `/backend/club/publication` (#29), not on the settings page J-001 names. The page is
      // published with the "description" and "contact" blocks and without "terms", for the exit gate below.
      await page.goto('/backend/club/publication')
      const publication = page.locator('form')
      await crudInput(publication, 'publicSlug').fill(slug)
      for (const field of ['enabled', 'block_description_schedule', 'block_contact']) {
        await checkCrudBox(publication, field)
      }
      await page
        .getByRole('button', { name: uiText('club_core.publication.save') })
        .first()
        .click()
      await expect
        .poll(async () => (await getSettings(request, club.adminToken)).publication)
        .toEqual({
          enabled: true,
          blocks: {
            description_schedule: true,
            conditions: false,
            prices: false,
            coaches: false,
            materials: false,
            contact: true,
            places_calendar: false,
            online_requests: false,
            events: false,
          },
        })
      expect((await getSettings(request, club.adminToken)).publicSlug).toBe(slug)

      // `/backend/club/sections`: Dev Academy's five sections (Q-005).
      for (const name of SECTIONS) {
        await page.goto('/backend/club/sections/create')
        await crudInput(page, 'name').fill(name)
        await page
          .getByRole('button', { name: uiText('club_core.common.create', { exact: true }) })
          .first()
          .click()
        await expect(page).toHaveURL(/\/backend\/club\/sections$/)
        await expect(page.getByRole('row').filter({ hasText: name })).toBeVisible()
      }
      const created = await list(request, club.adminToken, 'sections')
      expect(created.items.map((item) => item.name).sort()).toEqual([...SECTIONS].sort())
      for (const item of created.items) sectionIds.set(String(item.name), item.id)

      // On the section record: Marek coordinates the academy, Ewa the swimming pool.
      for (const [section, lastName, fullName] of [
        ['Akademia piłkarska', 'Lis', 'Marek Lis'],
        ['Basen', 'Wrona', 'Ewa Wrona'],
      ] as const) {
        await page.goto(`/backend/club/sections/${String(sectionIds.get(section))}/edit?tab=coordinators`)
        const panel = page.getByRole('region', { name: uiText('club_core.coordinators.title', { exact: true }) })
        await expect(panel.getByText(NO_COORDINATOR)).toBeVisible()
        await lookupPerson(panel, uiText('club_core.coordinators.fields.person.search'), lastName, fullName)
        await panel.getByRole('button', { name: uiText('club_core.coordinators.actions.assign') }).click()
        await expect(page.getByText(uiText('club_core.coordinators.flash.assigned')).first()).toBeVisible()
        await expect(panel.getByRole('listitem').filter({ hasText: fullName })).toBeVisible()
        await expect(panel.getByText(NO_COORDINATOR)).toHaveCount(0)
      }

      // The list flags the three sections without a coordinator with a warning; the API stores the same.
      await page.goto('/backend/club/sections')
      for (const name of SECTIONS) {
        const row = page.getByRole('row').filter({ hasText: name })
        await expect(row).toHaveCount(1)
        if (name === 'Akademia piłkarska') await expect(row).toContainText('Marek Lis')
        if (name === 'Basen') await expect(row).toContainText('Ewa Wrona')
        if (name === 'Akademia piłkarska' || name === 'Basen')
          await expect(row.getByText(NO_COORDINATOR)).toHaveCount(0)
        else await expect(row.getByText(NO_COORDINATOR)).toBeVisible()
      }
      const flagged = await list(request, club.adminToken, 'sections')
      expect(Object.fromEntries(flagged.items.map((item) => [item.name, item._people?.coordinatorMissing]))).toEqual({
        'Akademia piłkarska': false,
        Basen: false,
        Zumba: true,
        Szachy: true,
        Cheerleader: true,
      })
      expect(
        flagged.items
          .find((item) => item.name === 'Akademia piłkarska')
          ?._people?.coordinators.map((coordinator) => coordinator.personId),
      ).toEqual([marek.personId])
      expect(flagged.items.find((item) => item.name === 'Basen')?._people?.coordinators.map((c) => c.personId)).toEqual(
        [ewaId],
      )
      await expectRoles(request, club, marek.userId, ['vereino_coordinator', 'vereino_member'])

      // `/backend/club/institutions`: the municipality. Created before the places, because the owner is chosen on
      // the place form (the institution has no "owned places" field).
      await page.goto('/backend/club/institutions/create')
      await crudInput(page, 'name').fill('Gmina Testowo')
      await chooseCrudOption(page, 'type', uiText('club_core.institutions.type.municipality', { exact: true }))
      await page
        .getByRole('button', { name: uiText('club_core.common.create', { exact: true }) })
        .first()
        .click()
      await expect(page).toHaveURL(/\/backend\/club\/institutions$/)
      await expect(page.getByRole('row').filter({ hasText: 'Gmina Testowo' })).toBeVisible()

      // `/backend/club/places`: the complex "Orlik" owned by the municipality, its three children, a hall and an
      // outdoor pool (`is_external`).
      const places: {
        name: string
        kind: RegExp
        parent?: string
        owner?: string
        external?: boolean
      }[] = [
        { name: 'Orlik', kind: uiText('club_core.places.kind.complex', { exact: true }), owner: 'Gmina Testowo' },
        {
          name: 'Boisko piłkarskie',
          kind: uiText('club_core.places.kind.pitch', { exact: true }),
          parent: 'Orlik',
        },
        {
          name: 'Boisko wielofunkcyjne',
          kind: uiText('club_core.places.kind.multi_pitch', { exact: true }),
          parent: 'Orlik',
        },
        {
          name: 'Zaplecze szatniowe',
          kind: uiText('club_core.places.kind.locker_room', { exact: true }),
          parent: 'Orlik',
        },
        { name: 'Hala sportowa', kind: uiText('club_core.places.kind.hall', { exact: true }) },
        { name: 'Basen odkryty', kind: uiText('club_core.places.kind.pool', { exact: true }), external: true },
      ]
      for (const place of places) {
        await page.goto('/backend/club/places/create')
        await crudInput(page, 'name').fill(place.name)
        await chooseCrudOption(page, 'kind', place.kind)
        if (place.parent) await chooseCrudOption(page, 'parentPlaceId', new RegExp(`^${place.parent}$`))
        if (place.owner) await chooseCrudOption(page, 'ownerInstitutionId', new RegExp(`^${place.owner}$`))
        if (place.external) await checkCrudBox(page, 'isExternal')
        await page
          .getByRole('button', { name: uiText('club_core.common.create', { exact: true }) })
          .first()
          .click()
        await expect(page).toHaveURL(/\/backend\/club\/places$/)
        await expect(page.getByRole('row').filter({ hasText: place.name }).first()).toBeVisible()
      }
      const institutions = await call<{ items?: StoredInstitution[] }>(
        request,
        'GET',
        '/api/club_core/institutions?pageSize=100',
        club.adminToken,
      )
      expect(institutions.body?.items?.map((item) => [item.name, item.type])).toEqual([
        ['Gmina Testowo', 'municipality'],
      ])
      const municipalityId = String(institutions.body?.items?.[0]?.id)
      const storedPlaces = await call<{ items?: StoredPlace[] }>(
        request,
        'GET',
        '/api/club_core/places?pageSize=100',
        club.adminToken,
      )
      const byName = new Map((storedPlaces.body?.items ?? []).map((item) => [item.name, item]))
      const orlikId = byName.get('Orlik')?.id
      expect(
        Object.fromEntries(
          [...byName.values()].map((item) => [
            item.name,
            {
              kind: item.kind,
              underOrlik: item.parentPlaceId !== null && item.parentPlaceId === orlikId,
              topLevel: item.parentPlaceId === null,
              ownedByMunicipality: item.ownerInstitutionId === municipalityId,
              isExternal: item.isExternal,
            },
          ]),
        ),
      ).toEqual({
        Orlik: {
          kind: 'complex',
          underOrlik: false,
          topLevel: true,
          ownedByMunicipality: true,
          isExternal: false,
        },
        'Boisko piłkarskie': {
          kind: 'pitch',
          underOrlik: true,
          topLevel: false,
          ownedByMunicipality: false,
          isExternal: false,
        },
        'Boisko wielofunkcyjne': {
          kind: 'multi_pitch',
          underOrlik: true,
          topLevel: false,
          ownedByMunicipality: false,
          isExternal: false,
        },
        'Zaplecze szatniowe': {
          kind: 'locker_room',
          underOrlik: true,
          topLevel: false,
          ownedByMunicipality: false,
          isExternal: false,
        },
        'Hala sportowa': {
          kind: 'hall',
          underOrlik: false,
          topLevel: true,
          ownedByMunicipality: false,
          isExternal: false,
        },
        'Basen odkryty': {
          kind: 'pool',
          underOrlik: false,
          topLevel: true,
          ownedByMunicipality: false,
          isExternal: true,
        },
      })

      // For the exit gate: the swimming pool's public page with a description, terms and a contact (#29 panel).
      await page.goto(`/backend/club/sections/${String(sectionIds.get('Basen'))}/edit?tab=public`)
      const publicPanel = page.getByTestId('section-public-panel')
      await checkCrudBox(publicPanel, 'isPublic')
      await crudInput(publicPanel, 'publicSlug').fill('basen')
      await publicPanel.locator('[data-crud-field-id="publicDescription"] textarea').fill(POOL_PUBLIC.description)
      await publicPanel.locator('[data-crud-field-id="publicConditions"] textarea').fill(POOL_PUBLIC.conditions)
      await crudInput(publicPanel, 'publicContactName').fill(POOL_PUBLIC.contactName)
      await crudInput(publicPanel, 'publicContactEmail').fill(POOL_PUBLIC.contactEmail)
      await crudInput(publicPanel, 'publicContactPhone').fill(POOL_PUBLIC.contactPhone)
      await publicPanel
        .getByRole('button', { name: uiText('club_core.sections.public.save') })
        .first()
        .click()
      await expect(page.getByTestId('section-public-link')).toBeVisible()
    })

    const family = {
      kasia: { firstName: 'Kasia', lastName: FAMILY_NAME, birthDate: birthDateTurning(38, -30), id: '' },
      jas: { firstName: 'Jaś', lastName: FAMILY_NAME, birthDate: birthDateTurning(9, -30), id: '' },
      ola: { firstName: 'Ola', lastName: FAMILY_NAME, birthDate: birthDateTurning(14, -30), id: '' },
    }

    await test.step('step 2: Kasia, Jaś (9) and Ola (14) created; guardianship with primary payer and consents', async () => {
      for (const person of Object.values(family)) person.id = await createPersonThroughForm(page, person)
      for (const person of Object.values(family)) {
        expect((await getPerson(request, club.adminToken, person.id)).body).toMatchObject({
          firstName: person.firstName,
          lastName: person.lastName,
          birthDate: person.birthDate,
        })
      }
      await expect
        .poll(async () => (await persons(request, club.adminToken, `&lastName=${FAMILY_NAME}`)).items.length)
        .toBe(3)

      // On Kasia's record, in the "Guardianship and consents" tab: the two children, primary payer, consents.
      await page.goto(`/backend/people/persons/${family.kasia.id}`)
      await page.getByRole('tab', { name: /Guardianship|Opieka/ }).click()
      await page.getByRole('button', { name: uiText('people.guardianships.add.ward', { exact: true }) }).click()
      const link = page.getByRole('form', { name: uiText('people.guardianships.add.wardTitle') })
      for (const [ward, consents] of [
        [
          family.jas,
          [uiText('people.guardianships.consents.regulations'), uiText('people.guardianships.consents.trips')],
        ],
        [family.ola, [uiText('people.guardianships.consents.regulations')]],
      ] as const) {
        await lookupPerson(
          link,
          uiText('people.guardianships.fields.person.search'),
          FAMILY_NAME,
          `${ward.firstName} ${ward.lastName}`,
        )
        for (const name of [uiText('people.guardianships.primaryPayer'), ...consents]) {
          const box = link.getByRole('checkbox', { name })
          await box.click()
          await expect(box).toBeChecked()
        }
        await link.getByRole('button', { name: uiText('people.guardianships.actions.add') }).click()
        await expect(page.getByText(/guardianship has been added|Opieka została dodana/).first()).toBeVisible()
        await expect(page.getByRole('link', { name: `${ward.firstName} ${ward.lastName}` })).toBeVisible()
      }

      const stored = await guardianships(request, club.adminToken, `personId=${family.kasia.id}`)
      expect(stored.status).toBe(200)
      const byWard = new Map(stored.items.map((item) => [item.wardPersonId, item]))
      expect(stored.items).toHaveLength(2)
      // Staff never give the image consent (#871): the add form offers regulations and trips only.
      for (const [ward, trips] of [
        [family.jas, true],
        [family.ola, false],
      ] as const) {
        expect(byWard.get(ward.id)).toMatchObject({
          guardianPersonId: family.kasia.id,
          relation: 'parent',
          isPrimaryPayer: true,
          validTo: null,
          consents: {
            regulations: { granted: true },
            image: { granted: false },
            trips: { granted: trips },
          },
        })
      }
    })

    const kasiaEmail = `kasia-${uniqueSuffix()}@example.org`
    const olaEmail = `ola-${uniqueSuffix()}@example.org`
    let kasiaUserId = ''
    let olaUserId = ''

    await test.step('step 3: "Create account" for Kasia (member and payer, invitation), disabled for Jaś (13), Ola without payer', async () => {
      const createAccountThroughTab = async (personId: string, email: string): Promise<string> => {
        await openAccountTab(page, personId)
        await page.getByLabel(uiText('people.account.fields.email')).fill(email)
        await page.getByRole('button', { name: uiText('people.account.actions.create') }).click()
        await expect(
          page.getByText(/account has been created and the invitation sent|Konto zostało utworzone/).first(),
        ).toBeVisible()
        await expect(page.getByText(uiText('people.account.state.invited', { exact: true }))).toBeVisible()
        const userId = (await getPerson(request, club.adminToken, personId)).body?.userId
        expect(typeof userId).toBe('string')
        club.extraUserIds.push(String(userId))
        return String(userId)
      }

      kasiaUserId = await createAccountThroughTab(family.kasia.id, kasiaEmail)
      await expectRoles(request, club, kasiaUserId, ['vereino_member', 'vereino_payer'])
      await expect.poll(() => capturedEmails(kasiaEmail).length).toBeGreaterThan(0)
      // The club's invitation with Kasia's 7-day personal invitation link (#2049).
      expect(capturedEmails(kasiaEmail)[0]?.links.some((href) => href.includes('/club/i/'))).toBe(true)

      // Jaś (9) is below the club's threshold of 13: the button is disabled with the explanation.
      await openAccountTab(page, family.jas.id)
      await expect(
        page.getByText(/Below the account age threshold \(13\)|Poniżej progu wieku dla konta \(13\)/),
      ).toBeVisible()
      await expect(page.getByRole('button', { name: uiText('people.account.actions.create') })).toBeDisabled()
      expect((await getPerson(request, club.adminToken, family.jas.id)).body).toMatchObject({ hasAccount: false })

      // Ola (14) gets an account with the member role only: no payer, so no payments.
      olaUserId = await createAccountThroughTab(family.ola.id, olaEmail)
      await expectRoles(request, club, olaUserId, ['vereino_member'])
    })

    await test.step('step 4: Kasia sets a password, signs in, lands on /club and sees both children with their consents', async () => {
      await signOutBrowser(page)
      // The personal invitation link leads to the platform's password-setup page (#2049).
      const resetLink = await passwordSetupUrlOf(request, capturedEmails(kasiaEmail).at(-1) as CapturedEmail)
      const password = `Vereino-${uniqueSuffix()}-Aa1!`
      await page.goto(new URL(String(resetLink)).pathname)
      const resetForm = page.locator('form[data-auth-ready="1"]')
      await resetForm.locator('input[name="password"]').fill(password)
      await resetForm.locator('input[name="confirmPassword"]').fill(password)
      await resetForm.locator('button[type="submit"]').click()
      await page.waitForURL((url) => !url.pathname.startsWith('/reset'))

      await signInThroughForm(page, kasiaEmail, password)
      await expect(page).toHaveURL(/\/club$/)
      await expect(
        page.getByRole('heading', { level: 1, name: uiText('people.club.today.title', { params: { name: 'Kasia' } }) }),
      ).toBeVisible()
      const wards = page.getByTestId('club-ward')
      await expect(wards).toHaveCount(2)
      await expect(wards.filter({ hasText: 'Jaś Nowak' })).toContainText(/Consents: 2 of 3|Zgody: 2 z 3/)
      await expect(wards.filter({ hasText: 'Ola Nowak' })).toContainText(/Consents: 1 of 3|Zgody: 1 z 3/)

      const token = await getAuthToken(request, kasiaEmail, password)
      const me = await getMe(request, token)
      expect(me.status, JSON.stringify(me.body)).toBe(200)
      expect(me.body?.person.id).toBe(family.kasia.id)
      // Kasia is an adult payer: with the `payments` module enabled (#108) her `vereino_payer` role (step 3) holds
      // `payments.view_own`, so her own payments are visible.
      expect(me.body?.paymentsVisible).toBe(true)
      expect(
        me.body?.wards.map((ward) => [
          ward.firstName,
          ward.guardianship.isPrimaryPayer,
          ward.guardianship.consents.regulations.granted,
          ward.guardianship.consents.trips.granted,
        ]),
      ).toEqual([
        ['Jaś', true, true, true],
        ['Ola', true, true, false],
      ])

      // Jaś's profile with his consents.
      await wards.filter({ hasText: 'Jaś Nowak' }).click()
      await expect(page).toHaveURL(new RegExp(`/club/wards/${family.jas.id}$`))
      await expect(page.getByText(uiText('people.club.ward.primaryPayer'))).toBeVisible()
      await expect(page.getByRole('switch', { name: /Image|Wizerunek/ })).not.toBeChecked()
      await expect(page.getByRole('switch', { name: uiText('people.guardianships.consents.trips') })).toBeChecked()
    })

    await test.step('exit gate: /club in light and dark mode at 375 px', async () => {
      await prepareForAccessibilityScan(page)
      await page.setViewportSize({ width: 375, height: 812 })
      await page.goto('/club')
      const violations = await scanInColorSchemes(
        page,
        testInfo,
        '/club',
        () => expect(page.getByTestId('club-ward')).toHaveCount(2),
        { platformBaseline: true },
      )
      await expectNoPageOverflow(page)
      expect(violations).toEqual({})
      await page.setViewportSize({ width: 1280, height: 720 })
      await page.emulateMedia({ colorScheme: 'light' })
    })

    await test.step('step 4: Ola signs in and sees no payments', async () => {
      const password = await acceptInvitation(request, olaEmail)
      await signOutBrowser(page)
      await signInThroughForm(page, olaEmail, password)
      await expect(page).toHaveURL(/\/club$/)
      await expect(
        page.getByRole('heading', { level: 1, name: uiText('people.club.today.title', { params: { name: 'Ola' } }) }),
      ).toBeVisible()
      await expect(page.getByTestId('club-tile-profile')).toBeVisible()
      await expect(page.getByTestId('club-wards')).toHaveCount(0)
      await expect(page.getByText(uiText('people.club.tiles.payments.title'))).toHaveCount(0)
      // `/club/payments` exists since #110; without the payer feature a minor gets no payments screen and no charge.
      await page.goto('/club/payments')
      await expect(page.getByTestId('club-charge')).toHaveCount(0)
      await expect(page.getByTestId('club-payments-pay')).toHaveCount(0)
      const me = await getMe(request, await getAuthToken(request, olaEmail, password))
      expect(me.body?.person.id).toBe(family.ola.id)
      expect(me.body?.wards).toEqual([])
      expect(me.body?.paymentsVisible).toBe(false)
      // The R10 gate the phase 4 payments routes call refuses her for her age, before any feature is checked.
      expect(checkOwnPayments(club, olaUserId)).toEqual({ allowed: false, status: 403, code: 'payments_minor' })
    })

    await test.step('step 5: an e-mail already in use answers 409; a stale person record answers 409 with the conflict notice', async () => {
      const password = await switchBrowserUser(page, request, club, club.adminUserId, club.tenant.email)
      club.adminToken = await getAuthToken(request, club.tenant.email, password)

      // Ewa's account with Kasia's address: 409 `email_taken`, shown to the administrator; no account is created.
      await openAccountTab(page, ewaId)
      await page.getByLabel(uiText('people.account.fields.email')).fill(kasiaEmail)
      const [answer] = await Promise.all([
        page.waitForResponse(
          (response) =>
            response.url().endsWith(`/api/people/persons/${ewaId}/account`) && response.request().method() === 'POST',
        ),
        page.getByRole('button', { name: uiText('people.account.actions.create') }).click(),
      ])
      expect(answer.status()).toBe(409)
      expect(((await answer.json()) as { code?: string }).code).toBe('email_taken')
      await expect(
        page.getByText(/already used by another account|jest już używany przez inne konto/).first(),
      ).toBeVisible()
      expect((await getPerson(request, club.adminToken, ewaId)).body).toMatchObject({ hasAccount: false })

      // Kasia's record changes elsewhere while the form is open: saving shows the shared conflict notice.
      await page.goto(`/backend/people/persons/${family.kasia.id}`)
      await expect(crudInput(page, 'firstName')).toHaveValue('Kasia')
      const before = (await getPerson(request, club.adminToken, family.kasia.id)).body as { updatedAt?: string }
      const elsewhere = await call(request, 'PUT', '/api/people/persons', club.adminToken, {
        data: { id: family.kasia.id, phone: '+48 500 100 200' },
        headers: { [OPTIMISTIC_LOCK_HEADER]: String(before.updatedAt) },
      })
      expect(elsewhere.status, JSON.stringify(elsewhere.body)).toBe(200)
      const [save] = await Promise.all([
        page.waitForResponse(
          (response) => response.url().includes('/api/people/persons') && response.request().method() === 'PUT',
        ),
        (async () => {
          await crudInput(page, 'firstName').fill('Katarzyna')
          await page
            .getByRole('button', { name: uiText('people.common.save', { exact: true }) })
            .first()
            .click()
        })(),
      ])
      expect(save.status()).toBe(409)
      await expect(page.getByText(CONFLICT).first()).toBeVisible()
      expect((await getPerson(request, club.adminToken, family.kasia.id)).body).toMatchObject({
        firstName: 'Kasia',
        phone: '+48 500 100 200',
      })
    })

    await test.step('exit gate: /backend/club/sections and /backend/people/persons/[id] in light and dark mode at 375 px', async () => {
      await prepareForAccessibilityScan(page)
      await page.setViewportSize({ width: 375, height: 812 })
      const violations: Record<string, unknown> = {}
      await page.goto('/backend/club/sections')
      Object.assign(
        violations,
        await scanInColorSchemes(
          page,
          testInfo,
          '/backend/club/sections',
          () => expect(page.getByRole('row').filter({ hasText: 'Cheerleader' })).toBeVisible(),
          { platformBaseline: true },
        ),
      )
      await expectNoPageOverflow(page)
      await page.setViewportSize({ width: 375, height: 812 })
      await page.goto(`/backend/people/persons/${family.kasia.id}`)
      Object.assign(
        violations,
        await scanInColorSchemes(
          page,
          testInfo,
          '/backend/people/persons/[id]',
          () => expect(page.getByRole('heading', { level: 1, name: 'Kasia Nowak' })).toBeVisible(),
          { platformBaseline: true },
        ),
      )
      await expectNoPageOverflow(page)
      expect(violations).toEqual({})
      await page.setViewportSize({ width: 1280, height: 720 })
      await page.emulateMedia({ colorScheme: 'light' })
    })

    await test.step('step 5 and exit gate: a user without people.manage sees "Access denied"', async () => {
      // Marek (coordinator) reads the people list (`people.view`) but may not add a person (`people.manage`).
      const password = await switchBrowserUser(page, request, club, marek.userId, marek.email)
      await page.goto('/backend/people/persons')
      await expect(
        page.getByRole('heading', { level: 1, name: uiText('people.persons.title', { exact: true }) }),
      ).toBeVisible()
      await expect(page.getByText(ACCESS_DENIED)).toHaveCount(0)
      await page.goto('/backend/people/persons/create')
      await expect(page.getByText(ACCESS_DENIED).first()).toBeVisible()
      await expect(page.locator('[data-crud-field-id="firstName"]')).toHaveCount(0)
      const marekToken = await getAuthToken(request, marek.email, password)
      const refused = await call(request, 'POST', '/api/people/persons', marekToken, {
        data: { firstName: 'Nieuprawniony', lastName: FAMILY_NAME },
      })
      expect(refused.status).toBe(403)
      expect((await persons(request, club.adminToken, `&lastName=${FAMILY_NAME}`)).items).toHaveLength(3)
    })

    await test.step('exit gate: /p/[clubSlug] in light and dark mode at 375 px; the section page shows only the enabled blocks', async () => {
      await signOutBrowser(page)
      await prepareForAccessibilityScan(page)
      await page.setViewportSize({ width: 375, height: 812 })
      const violations: Record<string, unknown> = {}

      await page.goto(`/p/${slug}`)
      await expect(page.getByTestId('public-club-name')).toHaveText('Dev Academy')
      await expect(page.getByTestId('public-section-basen')).toBeVisible()
      Object.assign(
        violations,
        await scanInColorSchemes(page, testInfo, '/p/[clubSlug]', () =>
          expect(page.getByTestId('public-club-name')).toBeVisible(),
        ),
      )
      await expectNoPageOverflow(page)
      await page.setViewportSize({ width: 375, height: 812 })

      // The section has a description, terms and a contact; the club publishes "description" and "contact" only.
      await page.goto(`/p/${slug}/sections/basen`)
      await expect(page.getByTestId('public-section-name')).toHaveText('Basen')
      await expect(page.getByTestId('public-block-description')).toContainText(POOL_PUBLIC.description)
      await expect(page.getByTestId('public-block-contact')).toContainText(POOL_PUBLIC.contactEmail)
      await expect(page.getByTestId('public-block-conditions')).toHaveCount(0)
      await expect(page.getByText(POOL_PUBLIC.conditions)).toHaveCount(0)
      await expect(page.getByTestId('public-block-materials')).toHaveCount(0)
      Object.assign(
        violations,
        await scanInColorSchemes(page, testInfo, '/p/[clubSlug]/sections/[sectionSlug]', () =>
          expect(page.getByTestId('public-section-name')).toBeVisible(),
        ),
      )
      await expectNoPageOverflow(page)
      expect(violations).toEqual({})

      const sectionPage = await publicGet(request, `/api/club_core/public/${slug}/sections/basen`)
      expect(sectionPage.status).toBe(200)
      const blocks = (sectionPage.body as unknown as PublicSectionPage).blocks
      expect(Object.keys(blocks).sort()).toEqual(['contact', 'description'])
      expect(blocks.description).toEqual({ text: POOL_PUBLIC.description })
      expect(JSON.stringify(sectionPage.body)).not.toContain(POOL_PUBLIC.conditions)
    })
  } finally {
    await club.cleanup()
  }
})
