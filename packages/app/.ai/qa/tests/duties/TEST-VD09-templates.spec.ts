import { expect, test } from '@playwright/test'
import { addDays } from '../_fixtures/activities'
import { createClub } from '../_fixtures/club'
import { create } from '../_fixtures/club-structure'
import {
  applyTemplate,
  createTemplate,
  dbRow,
  deleteTemplate,
  dutiesClubFor,
  dutiesView,
  listTemplates,
  updateSlot,
  updateTemplate,
  type TemplateItemInput,
} from '../_fixtures/duties'
import { createGroup } from '../_fixtures/groups'
import { createMatch } from '../_fixtures/lifts'

// TEST-VD09 (volunteer duty spec REQ-VD09, VD-AC-09; #1127): the section's coordinator prepares the template "Mecz
// domowy" (2× kiosk, 1× scorer's table, 2× pitch setup for the whole section), edits it with its version; a second
// template with the same name (case and spaces ignored) answers 409; a coach reads it from the session and applies it in
// one step: every duty becomes an independent open slot at its offset from the session's start, remembering the template;
// editing or deleting the template later, or one slot, changes no other slot. A template of another section applied to
// a session answers 404, so does a session the caller does not staff; a duty that does not fit the session answers 400
// naming it and creates nothing; a coach cannot write templates and a member cannot read them.
test.describe.configure({ timeout: 480_000 })

const MINUTE = 60_000

const HOME_MATCH: TemplateItemInput[] = [
  {
    name: 'Bufet',
    capacity: 2,
    startOffsetMinutes: -60,
    durationMinutes: 240,
    audience: 'group',
    notes: 'Kasa u trenera',
  },
  { name: 'Stolik sędziowski', capacity: 1, startOffsetMinutes: 0, durationMinutes: 120, audience: 'group' },
  { name: 'Rozstawienie', capacity: 2, startOffsetMinutes: -60, durationMinutes: 45, audience: 'section' },
]

test('TEST-VD09 a section template applies to a session in one step as independent slots', async ({ request }) => {
  const club = await createClub(request, 'test-vd09-templates')
  try {
    const duties = await dutiesClubFor(request, club)
    const { occurrence, coordinator, coach, section } = duties
    const start = new Date(duties.occurrenceStartAt).getTime()

    // The coordinator prepares the template; the same name again (any case and spacing) is refused.
    const created = await createTemplate(request, coordinator.token, {
      sectionId: section,
      name: 'Mecz domowy',
      items: HOME_MATCH,
    })
    expect(created.status, JSON.stringify(created.body)).toBe(201)
    const templateId = String(created.body?.id)
    const twin = await createTemplate(request, coordinator.token, {
      sectionId: section,
      name: '  mecz   DOMOWY ',
      items: HOME_MATCH.slice(0, 1),
    })
    expect(twin.status).toBe(409)
    expect(twin.body?.code).toBe('duties_template_name_taken')

    // Edit with the version; a stale version answers 409.
    const edited = await updateTemplate(request, coordinator.token, templateId, {
      items: HOME_MATCH,
      name: 'Mecz domowy',
      updatedAt: created.body?.updatedAt,
    })
    expect(edited.status, JSON.stringify(edited.body)).toBe(200)
    const stale = await updateTemplate(request, coordinator.token, templateId, {
      name: 'Mecz',
      updatedAt: created.body?.updatedAt,
    })
    expect(stale.status).toBe(409)

    // Who may write and read templates.
    const byCoach = await createTemplate(request, coach.token, {
      sectionId: section,
      name: 'Trening',
      items: HOME_MATCH,
    })
    expect(byCoach.status).toBe(403)
    expect((await listTemplates(request, duties.g1.token)).status).toBe(403)
    const coachList = await listTemplates(request, coach.token, `?occurrenceId=${occurrence}`)
    expect(coachList.status, JSON.stringify(coachList.body)).toBe(200)
    expect(coachList.body?.items.map((row) => [row.name, row.people, row.canEdit])).toEqual([['Mecz domowy', 5, false]])
    const mine = await listTemplates(request, coordinator.token)
    expect(mine.body?.sections.map((row) => row.id)).toEqual([section])
    expect(mine.body?.items[0]?.canEdit).toBe(true)

    // The coach of the session applies it in one step.
    const applied = await applyTemplate(request, coach.token, occurrence, templateId)
    expect(applied.status, JSON.stringify(applied.body)).toBe(201)
    const ids = applied.body?.ids ?? []
    expect(ids).toHaveLength(3)
    const view = await dutiesView(request, coach.token, occurrence)
    const slots = new Map((view.body?.slots ?? []).map((slot) => [slot.id, slot]))
    const placed = ids.map((id) => slots.get(id))
    expect(placed.map((slot) => [slot?.name, slot?.capacity, slot?.audience, slot?.status])).toEqual([
      ['Bufet', 2, 'group', 'open'],
      ['Stolik sędziowski', 1, 'group', 'open'],
      ['Rozstawienie', 2, 'section', 'open'],
    ])
    expect(placed.map((slot) => [Date.parse(String(slot?.startsAt)), Date.parse(String(slot?.endsAt))])).toEqual([
      [start - 60 * MINUTE, start + 180 * MINUTE],
      [start, start + 120 * MINUTE],
      [start - 60 * MINUTE, start - 15 * MINUTE],
    ])
    expect(placed[0]?.notes).toBe('Kasa u trenera')
    const row = await dbRow<{ template_id: string | null }>('select template_id from duties_slots where id = $1', [
      ids[0],
    ])
    expect(row?.template_id).toBe(templateId)

    // Independent copies: editing one slot, then the template, then deleting it changes no other slot.
    const kiosk = placed[0]
    const grown = await updateSlot(request, coach.token, String(kiosk?.id), {
      capacity: 4,
      updatedAt: kiosk?.updatedAt,
    })
    expect(grown.status, JSON.stringify(grown.body)).toBe(200)
    const current = (await listTemplates(request, coordinator.token)).body?.items[0]
    const changed = await updateTemplate(request, coordinator.token, templateId, {
      items: [{ ...HOME_MATCH[0], capacity: 7 } as TemplateItemInput],
      updatedAt: current?.updatedAt,
    })
    expect(changed.status, JSON.stringify(changed.body)).toBe(200)
    const removed = await deleteTemplate(request, coordinator.token, templateId, String(changed.body?.updatedAt))
    expect(removed.status, JSON.stringify(removed.body)).toBe(200)
    const after = await dutiesView(request, coach.token, occurrence)
    expect(
      ids.map((id) => {
        const slot = after.body?.slots.find((entry) => entry.id === id)
        return [slot?.name, slot?.capacity]
      }),
    ).toEqual([
      ['Bufet', 4],
      ['Stolik sędziowski', 1],
      ['Rozstawienie', 2],
    ])
    expect((await listTemplates(request, coordinator.token)).body?.items).toEqual([])

    // A template of another section on this session, and this section's template on another section's session: 404.
    const tennis = await create(request, club.adminToken, 'sections', { name: 'Tenis' })
    const juniors = await createGroup(request, club.adminToken, { sectionId: tennis, name: 'Juniorzy', kind: 'team' })
    const tennisMatch = await createMatch(request, club, {
      groupId: juniors,
      placeId: duties.place,
      // Another coach and the next day: the coach of Żaki already leads the match at that time.
      coachPersonId: duties.otherCoach.personId,
      day: addDays(duties.day, 1),
      name: 'Turniej tenisowy',
    })
    const tennisTemplate = await createTemplate(request, club.adminToken, {
      sectionId: tennis,
      name: 'Turniej',
      items: HOME_MATCH.slice(1, 2),
    })
    expect(tennisTemplate.status, JSON.stringify(tennisTemplate.body)).toBe(201)
    const foreign = await applyTemplate(request, club.adminToken, occurrence, String(tennisTemplate.body?.id))
    expect(foreign.status).toBe(404)
    expect(foreign.body?.code).toBe('duties_template_not_found')
    const football = await createTemplate(request, coordinator.token, {
      sectionId: section,
      name: 'Mecz domowy',
      items: HOME_MATCH,
    })
    expect(football.status, 'the deleted name is free again').toBe(201)
    const across = await applyTemplate(request, club.adminToken, tennisMatch.occurrence, String(football.body?.id))
    expect(across.status).toBe(404)
    expect(across.body?.code).toBe('duties_template_not_found')

    // The coach of another group does not staff the session; a duty that does not fit the session is named.
    const otherCoach = await applyTemplate(request, duties.otherCoach.token, occurrence, String(football.body?.id))
    expect(otherCoach.status).toBe(404)
    const tooLate = await createTemplate(request, coordinator.token, {
      sectionId: section,
      name: 'Sprzątanie',
      items: [
        { name: 'Zmywanie', capacity: 1, startOffsetMinutes: 0, durationMinutes: 60, audience: 'group' },
        { name: 'Sprzątanie szatni', capacity: 1, startOffsetMinutes: 720, durationMinutes: 720, audience: 'group' },
      ],
    })
    expect(tooLate.status, JSON.stringify(tooLate.body)).toBe(201)
    const before = (await dutiesView(request, coach.token, occurrence)).body?.slots.length
    const refused = await applyTemplate(request, coach.token, occurrence, String(tooLate.body?.id))
    expect(refused.status).toBe(400)
    expect(refused.body?.code).toBe('duties_template_window_invalid')
    expect(String(refused.body?.error)).toContain('Sprzątanie szatni')
    expect((await dutiesView(request, coach.token, occurrence)).body?.slots.length).toBe(before)
  } finally {
    await club.cleanup()
  }
})
