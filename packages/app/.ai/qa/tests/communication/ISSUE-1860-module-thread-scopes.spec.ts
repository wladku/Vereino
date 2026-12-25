import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, test, type APIRequestContext } from '@playwright/test'
import { familyFor } from '../_fixtures/attendance'
import { APP_ROOT, call, createClub } from '../_fixtures/club'
import { editRoleFeatures } from '../_fixtures/data-export'

// ISSUE-1860 (D-067 PC-8): a module may register a thread scope type of its own with a provider that names the
// participants, decides who may read and post, and gives the section snapshot. Without a registration (the running app)
// the seam is inert and fails closed: a module scope's thread can neither be started nor listed, and the routes keep the
// `communication.*` feature checks for everything else with the platform guard's own 403. In a probe process that
// registers the provider `qa_scope` the real routes start, list, open, answer, read, edit and report on a module scope's
// thread for callers the provider allows — a member without any `communication.*` feature included — and refuse the
// others, the club administrator too. Back in the running app, whose modules register no such provider, the thread is
// refused to everyone and appears in no built-in list.
test.describe.configure({ timeout: 600_000 })

const PROBE = path.join(APP_ROOT, '.ai', 'qa', 'tests', 'communication', 'thread-scope-probe', 'probe.mjs')
const RESULT_MARKER = 'PROBE_RESULT '

type ProbeStep = { token: string; method: string; path: string; body?: Record<string, unknown>; lock?: boolean }
type ProbeAnswer = { status: number; body: Record<string, unknown> | null }
type ProbeResult = { steps: ProbeAnswer[]; calls: { access: number; participants: number; section: number } }

function runProbe(input: {
  provider: {
    readers: string[]
    posters: string[]
    participants: Array<{ personId: string; reasons: string[] }>
    sectionId: string
  }
  steps: ProbeStep[]
}): ProbeResult {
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
    return JSON.parse(result.slice(RESULT_MARKER.length)) as ProbeResult
  } finally {
    fs.rmSync(queueDir, { recursive: true, force: true })
  }
}

async function api(request: APIRequestContext, token: string, method: string, url: string, data?: unknown) {
  return call(request, method, url, token, data === undefined ? {} : { data })
}

test('ISSUE-1860 module thread scopes: inert and fail closed without a provider, provider access instead of features with one', async ({
  request,
}) => {
  test.setTimeout(600_000)
  const club = await createClub(request, 'issue-1860-scopes')
  try {
    const family = await familyFor(request, club)
    const anna = family.guardian
    const kuba = family.elder
    const piotr = family.other.guardian
    const coach = family.coach
    const scopeId = randomUUID()
    const subject = `Module scope ${String(Date.now())}`

    // --- Inert without a provider (the running app) ---
    const unregistered = await api(request, coach.token, 'POST', '/api/communication/threads', {
      scope: { type: 'qa_scope', id: scopeId },
      subject,
      body: 'Hello',
    })
    expect(unregistered.status, JSON.stringify(unregistered.body)).toBe(403)
    expect(unregistered.body?.code).toBe('scope_denied')
    const builtInType = await api(request, coach.token, 'POST', '/api/communication/threads', {
      scope: { type: 'group', id: family.zaki },
      subject,
      body: 'Hello',
    })
    expect(builtInType.status, JSON.stringify(builtInType.body)).toBe(400)
    const listWithoutId = await api(request, coach.token, 'GET', '/api/communication/threads?scopeType=qa_scope')
    expect(listWithoutId.status, JSON.stringify(listWithoutId.body)).toBe(400)
    const unregisteredList = await api(
      request,
      coach.token,
      'GET',
      `/api/communication/threads?scopeType=qa_scope&scopeId=${scopeId}`,
    )
    expect(unregisteredList.status, JSON.stringify(unregisteredList.body)).toBe(403)
    expect(unregisteredList.body?.code).toBe('scope_denied')

    // --- Members lose every `communication.*` feature: the built-in routes answer the platform guard's 403 ---
    await editRoleFeatures(request, club, 'vereino_member', (features) =>
      features.filter((feature) => !feature.startsWith('communication.')),
    )
    const builtInList = await api(request, anna.token, 'GET', '/api/communication/threads?as=member')
    expect(builtInList.status, JSON.stringify(builtInList.body)).toBe(403)
    expect(builtInList.body?.requiredFeatures).toEqual(['communication.view'])
    const builtInPost = await api(request, anna.token, 'POST', '/api/communication/threads', {
      audience: { kind: 'group', ids: [family.zaki] },
      subject,
      body: 'Hello',
    })
    expect(builtInPost.status, JSON.stringify(builtInPost.body)).toBe(403)
    expect(builtInPost.body?.requiredFeatures).toEqual(['communication.post'])
    for (const url of [`/api/communication/threads/${randomUUID()}`, '/api/communication/threads/not-a-uuid']) {
      const detail = await api(request, anna.token, 'GET', url)
      expect(detail.status, `${url} ${JSON.stringify(detail.body)}`).toBe(403)
      expect(detail.body?.requiredFeatures).toEqual(['communication.view'])
    }
    const reply = await api(request, anna.token, 'POST', `/api/communication/threads/${randomUUID()}/replies`, {
      body: 'x',
    })
    expect(reply.body?.requiredFeatures).toEqual(['communication.view'])
    const deliveries = await api(request, anna.token, 'GET', `/api/communication/threads/${randomUUID()}/deliveries`)
    expect(deliveries.body?.requiredFeatures).toEqual(['communication.post'])

    // --- With the provider `qa_scope` registered (the probe) ---
    const result = runProbe({
      provider: {
        // The coach and Anna may post, Kuba may read; Piotr and the administrator may do neither.
        posters: [coach.personId, anna.personId],
        readers: [kuba.personId],
        participants: [
          { personId: anna.personId, reasons: ['guardian'] },
          { personId: kuba.personId, reasons: ['participant'] },
          { personId: coach.personId, reasons: ['staff'] },
          { personId: 'not-a-person', reasons: ['participant'] },
        ],
        sectionId: family.academy,
      },
      steps: [
        // 0: the coach starts a thread in the scope.
        {
          token: coach.token,
          method: 'POST',
          path: '/api/communication/threads',
          body: { scope: { type: 'qa_scope', id: scopeId }, subject, body: 'Training moves to 18:00.' },
        },
        // 1: Anna, without any `communication.*` feature, lists the scope's threads.
        { token: anna.token, method: 'GET', path: `/api/communication/threads?scopeType=qa_scope&scopeId=${scopeId}` },
        // 2: and opens the thread.
        { token: anna.token, method: 'GET', path: '/api/communication/threads/{thread}' },
        // 3: she replies (a member's reply: to the staff only).
        {
          token: anna.token,
          method: 'POST',
          path: '/api/communication/threads/{thread}/replies',
          body: { body: 'We will be there.' },
        },
        // 4: she marks it read.
        { token: anna.token, method: 'POST', path: '/api/communication/threads/{thread}/read' },
        // 5: she reads the thread again for its version, 6: edits her reply with it.
        { token: anna.token, method: 'GET', path: '/api/communication/threads/{thread}' },
        {
          token: anna.token,
          method: 'PATCH',
          path: '/api/communication/threads/{thread}/messages/{message}',
          body: { body: 'We will be there at 18:00.' },
          lock: true,
        },
        // 7: Kuba may read but not post.
        { token: kuba.token, method: 'GET', path: '/api/communication/threads/{thread}' },
        {
          token: kuba.token,
          method: 'POST',
          path: '/api/communication/threads/{thread}/replies',
          body: { body: 'Me too.' },
        },
        // 9…11: Piotr may neither read, list nor reply.
        { token: piotr.token, method: 'GET', path: '/api/communication/threads/{thread}' },
        { token: piotr.token, method: 'GET', path: `/api/communication/threads?scopeType=qa_scope&scopeId=${scopeId}` },
        {
          token: piotr.token,
          method: 'POST',
          path: '/api/communication/threads/{thread}/replies',
          body: { body: 'Hello?' },
        },
        // 12: the administrator's grants do not open a module scope's thread.
        { token: club.adminToken, method: 'GET', path: '/api/communication/threads/{thread}' },
        // 13: the coach, the thread's author and staff, sees Anna's reply and the delivery status.
        { token: coach.token, method: 'GET', path: '/api/communication/threads/{thread}' },
        { token: coach.token, method: 'GET', path: '/api/communication/threads/{thread}/deliveries' },
        // 15: a caller who may not post cannot start a thread either.
        {
          token: kuba.token,
          method: 'POST',
          path: '/api/communication/threads',
          body: { scope: { type: 'qa_scope', id: scopeId }, subject, body: 'Mine' },
        },
      ],
    })
    const [
      created,
      listed,
      opened,
      replied,
      read,
      ,
      edited,
      kubaOpens,
      kubaReplies,
      piotrOpens,
      piotrLists,
      piotrReplies,
      adminOpens,
      coachOpens,
      coachDeliveries,
      kubaStarts,
    ] = result.steps
    expect(created.status, JSON.stringify(created.body)).toBe(201)
    expect(created.body).toMatchObject({ ok: true, actingRole: 'self' })
    expect(Number(created.body?.recipientCount)).toBeGreaterThan(0)
    const threadId = String(created.body?.threadId)

    expect(listed.status, JSON.stringify(listed.body)).toBe(200)
    expect(listed.body).toMatchObject({ total: 1 })
    expect((listed.body?.items as Array<Record<string, unknown>>)[0]).toMatchObject({
      id: threadId,
      scopeType: 'qa_scope',
      scopeId,
      subject,
      unread: true,
    })

    expect(opened.status, JSON.stringify(opened.body)).toBe(200)
    expect(opened.body).toMatchObject({ id: threadId, scopeType: 'qa_scope', staff: false, canMarkCase: false })
    expect(replied.status, JSON.stringify(replied.body)).toBe(201)
    expect(replied.body).toMatchObject({ actingRole: 'guardian' })
    expect(read.status, JSON.stringify(read.body)).toBe(200)
    expect(edited.status, JSON.stringify(edited.body)).toBe(200)

    expect(kubaOpens.status, JSON.stringify(kubaOpens.body)).toBe(200)
    // Anna's reply is for the staff and her household: Kuba, her ward, sees it.
    expect((kubaOpens.body?.messages as unknown[]).length).toBe(2)
    expect(kubaReplies.status, JSON.stringify(kubaReplies.body)).toBe(403)
    expect(kubaReplies.body?.code).toBe('scope_denied')
    for (const refused of [piotrOpens, piotrLists, piotrReplies, adminOpens, kubaStarts]) {
      expect(refused.status, JSON.stringify(refused.body)).toBe(403)
      expect(refused.body?.code).toBe('scope_denied')
    }

    expect(coachOpens.status, JSON.stringify(coachOpens.body)).toBe(200)
    expect(coachOpens.body).toMatchObject({ staff: true, canSeeDeliveries: true })
    const messages = coachOpens.body?.messages as Array<{ body: string; audience: string; editedAt: string | null }>
    expect(messages.map((message) => message.body)).toEqual(['Training moves to 18:00.', 'We will be there at 18:00.'])
    expect(messages[1]).toMatchObject({ audience: 'staff' })
    expect(messages[1].editedAt).not.toBeNull()
    expect(coachDeliveries.status, JSON.stringify(coachDeliveries.body)).toBe(200)
    expect(result.calls.access).toBeGreaterThan(0)
    expect(result.calls.participants).toBeGreaterThan(0)
    expect(result.calls.section).toBe(1)

    // --- Back in the running app: no provider, so the thread is refused to everyone and listed nowhere ---
    for (const token of [anna.token, coach.token, club.adminToken]) {
      const detail = await api(request, token, 'GET', `/api/communication/threads/${threadId}`)
      expect(detail.status, JSON.stringify(detail.body)).toBe(403)
      expect(detail.body?.code).toBe('scope_denied')
    }
    const adminList = await api(request, club.adminToken, 'GET', '/api/communication/threads?pageSize=100')
    expect(adminList.status, JSON.stringify(adminList.body)).toBe(200)
    expect((adminList.body?.items as Array<{ id: string }>).map((item) => item.id)).not.toContain(threadId)
    const coachUnread = await api(request, coach.token, 'GET', '/api/communication/threads/unread-count')
    expect(coachUnread.status).toBe(200)
    const coachInbox = await api(request, coach.token, 'GET', '/api/communication/threads?as=member&pageSize=100')
    expect((coachInbox.body?.items as Array<{ id: string }>).map((item) => item.id)).not.toContain(threadId)
  } finally {
    await club.cleanup()
  }
})
