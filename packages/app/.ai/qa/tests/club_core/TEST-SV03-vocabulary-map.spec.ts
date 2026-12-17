import { expect, test } from '@playwright/test'
import { createClub } from '../_fixtures/club'
import { createSection } from '../_fixtures/disciplines'
import { VOCABULARY_ROUTE, mixedClub, readVocabulary, vocabularyOf } from '../_fixtures/vocabulary'

// TEST-SV03 (section vocabulary spec REQ-SV02…SV04, REQ-SV10, DD-SV03; #1680): one club with a football section, a
// swimming section and a hidden "other" section; a coach in the football and the swimming group; an adult participant
// of the swimming group. `GET /api/club_core/vocabulary` answers each section's words, the club's (`classes`, as the
// sections differ) and the person's; the participant's map lists only the swimming section (no section is public);
// the administrator (club_core.view) gets every live section; a second club's user reads only its own map; no session
// answers 401.
test.describe.configure({ timeout: 300_000 })

test('TEST-SV03 the vocabulary map of a mixed club per caller, and of another club', async ({
  request,
  playwright,
  baseURL,
}) => {
  test.setTimeout(300_000)
  const club = await createClub(request, 'test-sv03')
  const other = await createClub(request, 'test-sv03-b')
  try {
    const family = await mixedClub(request, club)

    // The administrator holds club_core.view: every live section, each with its discipline's words.
    const admin = await vocabularyOf(request, club.adminToken)
    expect(admin.club).toBe('classes')
    expect(new Map(admin.sections.map((row) => [row.sectionId, row.vocabulary]))).toEqual(
      new Map([
        [family.academy, 'sport'],
        [family.pool, 'instruction'],
        [family.robotics, 'classes'],
      ]),
    )

    // The coach of Żaki (football) and the pool group (swimming): the sections differ, so the club's words.
    const coach = await vocabularyOf(request, family.instructor.token)
    expect(coach.club).toBe('classes')
    expect(coach.person.coach).toBe('classes')
    const coachSections = new Map(coach.sections.map((row) => [row.sectionId, row.vocabulary]))
    expect(coachSections.get(family.academy)).toBe('sport')
    expect(coachSections.get(family.pool)).toBe('instruction')

    // The football-only coach speaks football.
    expect((await vocabularyOf(request, family.coach.token)).person.coach).toBe('sport')

    // The swimmer: only the swimming section, never the hidden one; swimming words as a participant.
    const swimmer = await vocabularyOf(request, family.swimmer.token)
    expect(swimmer).toEqual({
      club: 'classes',
      sections: [{ sectionId: family.pool, vocabulary: 'instruction' }],
      person: { coach: 'classes', participant: 'instruction' },
    })

    // A guardian sees the sections of the wards' groups: Hania is in Żaki and the pool group.
    const guardian = await vocabularyOf(request, family.guardian.token)
    expect(guardian.sections.map((row) => row.sectionId).sort()).toEqual([family.academy, family.pool].sort())

    // Another club (REQ-SV10): its own section only, never club A's ids.
    const swimmingB = await createSection(request, other.adminToken, { name: 'Basen B', discipline: 'swimming' })
    const clubB = await vocabularyOf(request, other.adminToken)
    expect(clubB).toEqual({
      club: 'instruction',
      sections: [{ sectionId: swimmingB, vocabulary: 'instruction' }],
      person: { coach: 'instruction', participant: 'instruction' },
    })
    const leaked = JSON.stringify(clubB)
    for (const id of [family.academy, family.pool, family.robotics]) expect(leaked).not.toContain(id)

    // No session: 401. A fresh context, because the shared one keeps the cookies of the sign-ins above.
    const anonymous = await playwright.request.newContext({ baseURL })
    try {
      expect((await anonymous.get(VOCABULARY_ROUTE)).status()).toBe(401)
      expect((await readVocabulary(anonymous, 'not-a-token')).status).toBe(401)
    } finally {
      await anonymous.dispose()
    }
  } finally {
    await other.cleanup()
    await club.cleanup()
  }
})
