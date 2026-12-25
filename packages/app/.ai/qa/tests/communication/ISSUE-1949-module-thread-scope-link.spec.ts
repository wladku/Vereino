import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, test, type APIRequestContext } from '@playwright/test'
import { readNotifications } from '../_fixtures/activities'
import { familyFor } from '../_fixtures/attendance'
import { APP_ROOT, createClub } from '../_fixtures/club'
import { awaitEmails } from '../_fixtures/communication'

// ISSUE-1949 (follow-up of #1860, D-067 PC-8): a module thread scope provider may give the link of its threads with
// `threadHref(threadId, scopeId)`, because a participant reads such a thread on the module's own page, possibly without
// `communication.view`. In the probe process that registers the provider `qa_scope`, the coach starts a thread and
// Anna answers: the announcement to Anna and the reply to the coach carry the provider's link, in the e-mail and in-app.
// A provider whose link is another origin, or that throws, keeps today's link: the member thread in the e-mail and the
// notification type's own `/club/messages` in-app. The probe sends the notices itself (`drain`): its queue is private.
test.describe.configure({ timeout: 600_000 })

const PROBE = path.join(APP_ROOT, '.ai', 'qa', 'tests', 'communication', 'thread-scope-probe', 'probe.mjs')
const RESULT_MARKER = 'PROBE_RESULT '

type ProbeAnswer = { status: number; body: Record<string, unknown> | null }
type ProbeResult = { steps: ProbeAnswer[]; calls: { href?: number } }

function runProbe(input: Record<string, unknown>): ProbeResult {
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

/** The in-app link of the token user's notice of `type` for the message, polled until the worker delivered it. */
async function noticeLink(request: APIRequestContext, token: string, type: string, messageId: string) {
  let link: string | null | undefined
  await expect
    .poll(
      async () => {
        const notices = await readNotifications(request, token, `&type=${type}&sourceEntityId=${messageId}`)
        link = notices.at(0)?.linkHref ?? (notices.length > 0 ? null : undefined)
        return notices.length
      },
      { timeout: 60_000, message: `${type} notice of ${messageId}` },
    )
    .toBe(1)
  return link
}

test('ISSUE-1949 a module thread scope gives the link of its threads; an invalid or throwing one keeps the core link', async ({
  request,
}) => {
  test.setTimeout(600_000)
  const club = await createClub(request, 'issue-1949-scope-link')
  try {
    const family = await familyFor(request, club)
    const anna = family.guardian
    const coach = family.coach
    const provider = {
      posters: [coach.personId, anna.personId],
      readers: [],
      participants: [
        { personId: anna.personId, reasons: ['guardian'] },
        { personId: coach.personId, reasons: ['staff'] },
      ],
      sectionId: family.academy,
    }
    const start = (scopeId: string, subject: string) => ({
      token: coach.token,
      method: 'POST',
      path: '/api/communication/threads',
      body: { scope: { type: 'qa_scope', id: scopeId }, subject, body: 'Training moves to 18:00.' },
    })

    // --- A valid provider link: the announcement and the reply carry it ---
    const linked = randomUUID()
    const linkedSubject = `Scope link ${String(Date.now())}`
    const withLink = runProbe({
      drain: true,
      provider: { ...provider, threadHref: { returns: '/club/qa/{scope}/thread/{thread}' } },
      steps: [
        start(linked, linkedSubject),
        {
          token: anna.token,
          method: 'POST',
          path: '/api/communication/threads/{thread}/replies',
          body: { body: 'We will be there.' },
        },
      ],
    })
    const [created, replied] = withLink.steps
    expect(created.status, JSON.stringify(created.body)).toBe(201)
    expect(replied.status, JSON.stringify(replied.body)).toBe(201)
    expect(withLink.calls.href).toBe(2)
    const threadId = String(created.body?.threadId)
    const href = `/club/qa/${linked}/thread/${threadId}`

    const annaMail = (await awaitEmails(anna.email, linkedSubject)).at(0)
    expect(
      annaMail?.links.some((link) => link.endsWith(href)),
      JSON.stringify(annaMail?.links),
    ).toBe(true)
    expect(annaMail?.links.some((link) => link.includes('/club/messages/'))).toBe(false)
    expect(await noticeLink(request, anna.token, 'communication.announcement', String(created.body?.messageId))).toBe(
      href,
    )
    const coachMail = (await awaitEmails(coach.email, linkedSubject)).at(0)
    expect(
      coachMail?.links.some((link) => link.endsWith(href)),
      JSON.stringify(coachMail?.links),
    ).toBe(true)
    expect(await noticeLink(request, coach.token, 'communication.reply', String(replied.body?.messageId))).toBe(href)

    // --- Another origin, or a provider that throws: today's link ---
    for (const [name, threadHref] of [
      ['other-origin', { returns: '//evil.example/{thread}' }],
      ['throws', { throws: true }],
    ] as const) {
      const subject = `Scope link ${name} ${String(Date.now())}`
      const fallback = runProbe({
        drain: true,
        provider: { ...provider, threadHref },
        steps: [start(randomUUID(), subject)],
      })
      const [started] = fallback.steps
      expect(started.status, `${name} ${JSON.stringify(started.body)}`).toBe(201)
      expect(fallback.calls.href, name).toBe(1)
      const fallbackThread = String(started.body?.threadId)
      const mail = (await awaitEmails(anna.email, subject)).at(0)
      expect(
        mail?.links.some((link) => link.endsWith(`/club/messages/${fallbackThread}`)),
        `${name} ${JSON.stringify(mail?.links)}`,
      ).toBe(true)
      expect(
        mail?.links.some((link) => link.includes('evil.example')),
        name,
      ).toBe(false)
      expect(
        await noticeLink(request, anna.token, 'communication.announcement', String(started.body?.messageId)),
        name,
      ).toBe('/club/messages')
    }
  } finally {
    await club.cleanup()
  }
})
