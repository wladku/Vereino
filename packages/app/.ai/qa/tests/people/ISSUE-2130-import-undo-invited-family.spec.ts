import { expect, test, type APIRequestContext } from '@playwright/test'
import { getAuthToken } from '../_fixtures/auth'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
import { OPTIMISTIC_LOCK_HEADER, birthDateTurning, call, createAccount, createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { PESEL_NEW_CHILD, csvFile, familiesCsv, getImport, importAction, previewImport } from '../_fixtures/imports'
import { uiText } from '../_fixtures/ui-text'

// ISSUE-2130 (gap analysis round 5, P56): an invited guardian holds an account, which refuses the undo of a committed
// import (#2102). The committed import warns before the families are invited, and the refusal of a person with an
// account that is only invited gives the next step. The undo rule itself is unchanged. axe in light and dark at 375 px.
// Only the fictional example club's families.
test.describe.configure({ timeout: 300_000 })

async function updatedAt(request: APIRequestContext, token: string, path: string): Promise<string> {
  const result = await call<{ updatedAt?: string }>(request, 'GET', path, token)
  expect(result.status, JSON.stringify(result.body)).toBe(200)
  return result.body?.updatedAt as string
}

test('ISSUE-2130 committed import warns that inviting the families closes the undo; an invited guardian is refused with the next step', async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(300_000)
  const club = await createClub(request, 'issue-2130')
  try {
    page.setDefaultTimeout(30_000)
    const password = await signInBrowser(page, request, club, club.adminUserId, club.tenant.email)
    const token = await getAuthToken(request, club.tenant.email, password)
    const preview = await previewImport(
      request,
      token,
      csvFile(
        familiesCsv([
          ['Ola', 'Nowa', '2016-05-01', PESEL_NEW_CHILD, 'Anna', 'Nowa', 'anna.nowa.2130@example.org', null, null],
        ]),
      ),
    )
    const committed = await importAction(
      request,
      token,
      preview.id,
      'commit',
      (await getImport(request, token, preview.id)).body?.updatedAt ?? null,
    )
    expect(committed.status, JSON.stringify(committed.body)).toBe(200)

    await prepareForAccessibilityScan(page)
    await page.setViewportSize({ width: 375, height: 812 })
    const ready = () => expect(page.getByTestId('people-import-status')).toBeVisible()
    await page.goto(`/backend/people/imports/${preview.id}`)
    await ready()
    // The committed line warns before the families are invited.
    await expect(page.getByTestId('people-import-invite-closes-undo')).toHaveText(
      uiText('people.imports.record.inviteClosesUndo'),
    )

    // Anna is invited (an account that has not signed in yet): the undo is refused with the next step.
    const anna = (
      await call<{ items?: { id: string; firstName: string }[] }>(
        request,
        'GET',
        '/api/people/persons?pageSize=100&lastName=Nowa',
        token,
      )
    ).body?.items?.find((item) => item.firstName === 'Anna')?.id as string
    expect(anna).toBeTruthy()
    const edited = await call(request, 'PUT', '/api/people/persons', token, {
      data: { id: anna, birthDate: birthDateTurning(38) },
      headers: { [OPTIMISTIC_LOCK_HEADER]: await updatedAt(request, token, `/api/people/persons/${anna}`) },
    })
    expect(edited.status, JSON.stringify(edited.body)).toBe(200)
    const invited = await createAccount(request, token, anna, 'anna.nowa.2130@example.org')
    expect(invited.status, JSON.stringify(invited.body)).toBe(201)

    await page.reload()
    await ready()
    await page.getByTestId('people-import-undo').click()
    await page
      .getByRole('alertdialog')
      .getByRole('button', { name: uiText('people.imports.actions.undo') })
      .click()
    await expect(page.getByTestId('people-import-undo-blocked')).toBeVisible()
    const reason = page.getByTestId('people-import-undo-reason')
    await expect(reason).toHaveCount(1)
    await expect(reason).toContainText(uiText('people.imports.undo.reason.account'))
    await expect(page.getByTestId('people-import-undo-reason-person')).toHaveAttribute(
      'href',
      `/backend/people/persons/${anna}`,
    )
    await expect(page.getByTestId('people-import-status')).toContainText(uiText('people.imports.status.committed'))
    await page.screenshot({ path: testInfo.outputPath('invited-undo-blocked.png'), fullPage: true })
    const violations = await scanInColorSchemes(page, testInfo, 'invited-blocked', ready, { platformBaseline: true })
    await expectNoPageOverflow(page)
    expect(violations).toEqual({})
  } finally {
    await club.cleanup()
  }
})
