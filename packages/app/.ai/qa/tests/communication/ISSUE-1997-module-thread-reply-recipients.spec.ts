import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, test } from '@playwright/test'
import { familyFor } from '../_fixtures/attendance'
import { APP_ROOT, createClub } from '../_fixtures/club'

// ISSUE-1997 (follow-up of #1860, D-067): a reply in a thread of a module scope reaches only the stored participants
// who may read the thread at the moment of sending — those the provider names today, with today's reasons, and those
// it does not name but still lets read — on no channel anyone else. Each probe process registers the provider
// `qa_scope` with the answers of that moment: a participant the provider drops and refuses gets no delivery and is left
// out of the recipient count; one it narrows from staff to member no longer gets a member's reply to the staff; one it
// names again is reached again (the row stayed); one it admits only through `access` is reached; and a provider that
// answers something invalid, or throws, reaches nobody on the strength of a stored row alone.
test.describe.configure({ timeout: 900_000 })

const PROBE = path.join(APP_ROOT, '.ai', 'qa', 'tests', 'communication', 'thread-scope-probe', 'probe.mjs')
const RESULT_MARKER = 'PROBE_RESULT '

type ProbeStep = { token: string; method: string; path: string; body?: Record<string, unknown> }
type ProbeAnswer = { status: number; body: Record<string, unknown> | null }
type ProbeProvider = {
  readers: string[]
  posters: string[]
  participants: unknown
  sectionId: string
  throwParticipants?: boolean
  accessThrows?: string[]
}

function runProbe(input: { provider: ProbeProvider; steps: ProbeStep[] }): ProbeAnswer[] {
  const queueDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vereino-probe-queue-'))
  try {
    const run = spawnSync(process.execPath, [PROBE, JSON.stringify(input)], {
      cwd: APP_ROOT,
      env: { ...process.env, QUEUE_BASE_DIR: queueDir },
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      timeout: 300_000,
    })
    // The marked result line, not the last one: an app log line (JSON too) may be flushed after it (#1949).
    const result = run.stdout
      .split(/\r?\n/)
      .filter((line) => line.startsWith(RESULT_MARKER))
      .pop()
    if (run.status !== 0 || !result) {
      throw new Error(
        `[internal] the thread scope probe exited ${String(run.status)}: ${run.stderr}\n${run.stdout.slice(-4000)}`,
      )
    }
    return (JSON.parse(result.slice(RESULT_MARKER.length)) as { steps: ProbeAnswer[] }).steps
  } finally {
    fs.rmSync(queueDir, { recursive: true, force: true })
  }
}

/** The persons a message's deliveries name, on any channel. */
function deliveredTo(answer: ProbeAnswer): string[] {
  expect(answer.status, JSON.stringify(answer.body)).toBe(200)
  const items = answer.body?.items as Array<{ personId: string | null }>
  return [...new Set(items.map((item) => item.personId).filter((id): id is string => id !== null))].sort()
}

const sorted = (ids: string[]) => [...ids].sort()

test('ISSUE-1997 a reply in a module scope thread reaches only the participants who may read it now', async ({
  request,
}) => {
  test.setTimeout(900_000)
  const club = await createClub(request, 'issue-1997-recipients')
  try {
    const family = await familyFor(request, club)
    const coach = family.coach
    const anna = family.guardian
    const kuba = family.elder
    const piotr = family.other.guardian
    const instructor = family.instructor
    const coordinator = family.academyCoordinator
    const scopeId = randomUUID()
    const subject = `Module scope ${String(Date.now())}`
    const sectionId = family.academy
    const replyAs = (token: string, body: string): ProbeStep => ({
      token,
      method: 'POST',
      path: '/api/communication/threads/{thread}/replies',
      body: { body },
    })
    const deliveries: ProbeStep = {
      token: coach.token,
      method: 'GET',
      path: '/api/communication/threads/{thread}/deliveries?messageId={message}&pageSize=100',
    }

    // --- 1: the coach starts the thread; everyone the provider names is stored and reached ---
    const [created, firstDeliveries] = runProbe({
      provider: {
        posters: [coach.personId],
        readers: [],
        participants: [
          { personId: coach.personId, reasons: ['staff'] },
          { personId: anna.personId, reasons: ['guardian'] },
          { personId: kuba.personId, reasons: ['participant'] },
          { personId: piotr.personId, reasons: ['guardian'] },
          { personId: instructor.personId, reasons: ['coach'] },
          { personId: coordinator.personId, reasons: ['staff'] },
        ],
        sectionId,
      },
      steps: [
        {
          token: coach.token,
          method: 'POST',
          path: '/api/communication/threads',
          body: { scope: { type: 'qa_scope', id: scopeId }, subject, body: 'Training moves to 18:00.' },
        },
        deliveries,
      ],
    })
    expect(created.status, JSON.stringify(created.body)).toBe(201)
    const threadId = String(created.body?.threadId)
    expect(deliveredTo(firstDeliveries)).toEqual(
      sorted([anna.personId, kuba.personId, piotr.personId, instructor.personId, coordinator.personId]),
    )
    const onThread = (step: ProbeStep): ProbeStep => ({ ...step, path: step.path.replace('{thread}', threadId) })

    // --- 2: Piotr dropped and refused, Kuba admitted only by `access`, the instructor narrowed to a member ---
    const [coachReply, coachReplyDeliveries, annaReply, annaReplyDeliveries, coachOpens, piotrOpens] = runProbe({
      provider: {
        posters: [coach.personId, anna.personId],
        readers: [kuba.personId],
        participants: [
          { personId: coach.personId, reasons: ['staff'] },
          { personId: anna.personId, reasons: ['guardian'] },
          { personId: instructor.personId, reasons: ['participant'] },
          { personId: coordinator.personId, reasons: ['staff'] },
        ],
        sectionId,
      },
      steps: [
        onThread(replyAs(coach.token, 'Bring water.')),
        onThread(deliveries),
        onThread(replyAs(anna.token, 'We will be there.')),
        onThread(deliveries),
        onThread({ token: coach.token, method: 'GET', path: '/api/communication/threads/{thread}' }),
        onThread({ token: piotr.token, method: 'GET', path: '/api/communication/threads/{thread}' }),
      ],
    })
    expect(coachReply.status, JSON.stringify(coachReply.body)).toBe(201)
    // The staff's reply reaches everyone who may read now: not Piotr, but Kuba through `access`.
    expect(deliveredTo(coachReplyDeliveries)).toEqual(
      sorted([anna.personId, kuba.personId, instructor.personId, coordinator.personId]),
    )
    expect(annaReply.status, JSON.stringify(annaReply.body)).toBe(201)
    expect(annaReply.body).toMatchObject({ actingRole: 'guardian' })
    // A member's reply reaches today's staff only: the thread's author and the coordinator, not the instructor whom
    // the provider now names as a participant, though their stored row still says `coach`.
    expect(deliveredTo(annaReplyDeliveries)).toEqual(sorted([coach.personId, coordinator.personId]))
    expect(coachOpens.status, JSON.stringify(coachOpens.body)).toBe(200)
    const counts = (coachOpens.body?.messages as Array<{ body: string; recipientCount: number }>).map((message) => [
      message.body,
      message.recipientCount,
    ])
    expect(counts).toEqual([
      ['Training moves to 18:00.', 5],
      ['Bring water.', 4],
      ['We will be there.', 2],
    ])
    expect(piotrOpens.status, JSON.stringify(piotrOpens.body)).toBe(403)

    // --- 3: Piotr named again is reached again; `access` throwing for Kuba admits nobody ---
    const [restoredReply, restoredDeliveries] = runProbe({
      provider: {
        posters: [coach.personId],
        readers: [kuba.personId],
        accessThrows: [kuba.personId],
        participants: [
          { personId: coach.personId, reasons: ['staff'] },
          { personId: anna.personId, reasons: ['guardian'] },
          { personId: piotr.personId, reasons: ['guardian'] },
        ],
        sectionId,
      },
      steps: [onThread(replyAs(coach.token, 'See you all.')), onThread(deliveries)],
    })
    expect(restoredReply.status, JSON.stringify(restoredReply.body)).toBe(201)
    expect(deliveredTo(restoredDeliveries)).toEqual(sorted([anna.personId, piotr.personId]))

    // --- 4: an invalid participants answer names nobody: only those `access` still lets read are reached ---
    const [invalidReply, invalidDeliveries] = runProbe({
      provider: { posters: [coach.personId], readers: [anna.personId], participants: 'not-a-list', sectionId },
      steps: [onThread(replyAs(coach.token, 'Only readers.')), onThread(deliveries)],
    })
    expect(invalidReply.status, JSON.stringify(invalidReply.body)).toBe(201)
    expect(deliveredTo(invalidDeliveries)).toEqual([anna.personId])

    // --- 5: a provider whose participants throw: the reply fails and reaches nobody ---
    const [failedReply, afterFailure] = runProbe({
      provider: {
        posters: [coach.personId],
        readers: [],
        participants: [],
        throwParticipants: true,
        sectionId,
      },
      steps: [
        onThread(replyAs(coach.token, 'Never sent.')),
        onThread({ token: coach.token, method: 'GET', path: '/api/communication/threads/{thread}' }),
      ],
    })
    expect(failedReply.status, JSON.stringify(failedReply.body)).toBeGreaterThanOrEqual(500)
    expect(afterFailure.status, JSON.stringify(afterFailure.body)).toBe(200)
    const bodies = (afterFailure.body?.messages as Array<{ body: string }>).map((message) => message.body)
    expect(bodies).not.toContain('Never sent.')
    expect(bodies).toHaveLength(5)
  } finally {
    await club.cleanup()
  }
})
