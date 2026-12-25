import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  CONFLICT_LABEL,
  DEFAULT_AGING_HOURS,
  DEFAULT_SKIP_LABELS,
  FAILED_LABEL,
  QA_HOLD_MARKER,
  QA_HOLD_REASON,
  QA_INSTRUCTION_END,
  QA_INSTRUCTION_MISSING,
  QA_INSTRUCTION_MISSING_MARKER,
  QA_INSTRUCTION_START,
  RETARGET_REASONS,
  checksState,
  hasQaInstruction,
  isSameRepoHead,
  agedLine,
  linkedIssue,
  openHours,
  parseAgingHours,
  planBatch,
  planMergeTrain,
  planRetargets,
  qaHold,
  qaHoldComment,
  qaHoldCommentAction,
  sameRepoPulls,
  trainQueue,
} from '../../../../scripts/merge-train-plan.mjs'

const REQUIRED = ['gate', 'integration', 'browser-smoke']
const done = (name, conclusion, id = 1) => ({ name, status: 'completed', conclusion, id })

function pr(number, overrides = {}) {
  return { number, draft: false, labels: [], behindBy: 0, conflict: false, checks: 'pending', ...overrides }
}

describe('checksState', () => {
  it('is success when every required check passed, counting skipped and neutral', () => {
    const runs = [done('gate', 'success'), done('integration', 'skipped'), done('browser-smoke', 'neutral')]
    assert.equal(checksState(runs, REQUIRED), 'success')
  })

  it('is failure when a required check failed, even while another runs', () => {
    const runs = [
      done('gate', 'failure'),
      { name: 'integration', status: 'in_progress', conclusion: null, id: 2 },
      done('browser-smoke', 'success'),
    ]
    assert.equal(checksState(runs, REQUIRED), 'failure')
  })

  it('is cancelled, not failure, when a required check was cancelled and none failed (#2008)', () => {
    const runs = [done('gate', 'success'), done('integration', 'cancelled'), done('browser-smoke', 'success')]
    assert.equal(checksState(runs, REQUIRED), 'cancelled')
    assert.equal(checksState([...runs, done('gate', 'failure', 2)], REQUIRED), 'failure')
    assert.equal(checksState(runs.slice(0, 2), REQUIRED), 'pending')
    assert.equal(checksState([...runs, done('integration', 'success', 2)], REQUIRED), 'success')
  })

  it('is pending when a required check has not started or still runs', () => {
    assert.equal(checksState([done('gate', 'success')], REQUIRED), 'pending')
  })

  it('reads the newest run of a check, so a passed rerun replaces a failure', () => {
    const runs = [
      done('gate', 'success'),
      done('integration', 'success', 9),
      done('integration', 'failure', 3),
      done('browser-smoke', 'success'),
    ]
    assert.equal(checksState(runs, REQUIRED), 'success')
  })

  it('is success for a docs-only PR: required checks green, shards and smoke jobs skipped (#777)', () => {
    const runs = [
      done('changes', 'success', 1),
      done('gate', 'success', 2),
      ...[1, 2, 3, 4, 5, 6].map((shard) => done(`integration (shard ${shard}/6)`, 'skipped', 2 + shard)),
      done('integration', 'success', 9),
      done('browser-smoke', 'success', 10),
      done('image-smoke', 'skipped', 11),
      done('perf', 'skipped', 12),
    ]
    assert.equal(checksState(runs, REQUIRED), 'success')
    assert.equal(checksState(runs, [...REQUIRED, 'merge-train/verified']), 'pending')
  })

  it('ignores checks that are not required', () => {
    const runs = [done('gate', 'success'), done('integration', 'success'), done('browser-smoke', 'success')]
    assert.equal(checksState([...runs, done('perf', 'failure')], REQUIRED), 'success')
  })
})

describe('planMergeTrain', () => {
  it('never labels a PR merge-train-failed for a cancelled check, and clears the label it had (#2008)', () => {
    const plan = planMergeTrain([pr(4, { checks: 'cancelled' })])
    assert.deepEqual(plan, { type: 'idle', labels: [], held: [] })
    const cleared = planMergeTrain([pr(4, { checks: 'cancelled', labels: [FAILED_LABEL] })])
    assert.deepEqual(cleared.labels, [{ pr: 4, label: FAILED_LABEL, add: false }])
    const behind = planMergeTrain([pr(4, { checks: 'cancelled', behindBy: 1 })])
    assert.deepEqual(behind, { type: 'update', pr: 4, labels: [], held: [] })
  })

  it('merges an up-to-date green PR before anything else', () => {
    const plan = planMergeTrain([pr(1, { behindBy: 2 }), pr(2, { checks: 'success' })])
    assert.deepEqual(plan, { type: 'merge', pr: 2, labels: [], held: [] })
  })

  it('waits for the PR in flight instead of updating another', () => {
    const plan = planMergeTrain([pr(1, { behindBy: 1, checks: 'success' }), pr(3, { checks: 'pending' })])
    assert.deepEqual(plan, { type: 'wait', pr: 3, labels: [], held: [] })
  })

  it('updates the next PR in queue order when nothing is in flight', () => {
    const plan = planMergeTrain([
      pr(7, { behindBy: 1, labels: ['priority-medium'] }),
      pr(9, { behindBy: 1, labels: ['priority-high'] }),
      pr(5, { behindBy: 1 }),
      pr(8, { behindBy: 3, labels: ['priority-medium'] }),
    ])
    assert.equal(plan.type, 'update')
    assert.equal(plan.pr, 9)
    const order = planMergeTrain([pr(5, { behindBy: 1 }), pr(8, { behindBy: 1, labels: ['priority-medium'] })])
    assert.equal(order.pr, 8)
    const oldest = planMergeTrain([pr(8, { behindBy: 1 }), pr(5, { behindBy: 1 })])
    assert.equal(oldest.pr, 5)
  })

  it('updates a PR that failed on an old main only after the PRs that did not fail', () => {
    const plan = planMergeTrain([pr(1, { behindBy: 1, checks: 'failure' }), pr(2, { behindBy: 1, checks: 'success' })])
    assert.equal(plan.pr, 2)
    const retry = planMergeTrain([pr(1, { behindBy: 1, checks: 'failure' })])
    assert.deepEqual(retry, { type: 'update', pr: 1, labels: [], held: [] })
  })

  it('labels a PR that failed while up to date and skips it', () => {
    const plan = planMergeTrain([pr(1, { checks: 'failure' }), pr(2, { behindBy: 1 })])
    assert.deepEqual(plan, { type: 'update', pr: 2, labels: [{ pr: 1, label: FAILED_LABEL, add: true }], held: [] })
  })

  it('labels a conflicting PR and skips it, and clears the labels once the PR moves on', () => {
    const plan = planMergeTrain([
      pr(1, { conflict: true, behindBy: 1 }),
      pr(2, { checks: 'pending', labels: [FAILED_LABEL, CONFLICT_LABEL] }),
    ])
    assert.deepEqual(plan, {
      type: 'wait',
      pr: 2,
      labels: [
        { pr: 1, label: CONFLICT_LABEL, add: true },
        { pr: 2, label: CONFLICT_LABEL, add: false },
        { pr: 2, label: FAILED_LABEL, add: false },
      ],
      held: [],
    })
  })

  it('keeps drafts and PRs with a skip label out of the train', () => {
    const prs = [
      pr(1, { draft: true, checks: 'success' }),
      pr(2, { labels: ['in-progress'], checks: 'success' }),
      pr(3, { labels: ['do-not-merge'], behindBy: 1 }),
    ]
    assert.deepEqual(planMergeTrain(prs), { type: 'idle', labels: [], held: [] })
    assert.ok(DEFAULT_SKIP_LABELS.includes('in-progress'))
  })

  it('takes a custom skip list', () => {
    const plan = planMergeTrain([pr(2, { labels: ['in-progress'], checks: 'success' })], { skipLabels: ['hold'] })
    assert.equal(plan.type, 'merge')
  })

  it('is idle when only labelled failures and conflicts remain', () => {
    const plan = planMergeTrain([
      pr(1, { checks: 'failure', labels: [FAILED_LABEL] }),
      pr(2, { conflict: true, labels: [CONFLICT_LABEL] }),
    ])
    assert.deepEqual(plan, { type: 'idle', labels: [], held: [] })
  })
})

describe('MT-TEST-05: QA hold (MT-D02)', () => {
  it('holds a risk-high PR that needs QA until qa is set', () => {
    assert.equal(qaHold(['risk-high', 'needs-qa']), true)
    assert.equal(qaHold(['risk-high', 'needs-qa', 'qa']), false)
    assert.equal(qaHold(['risk-medium', 'needs-qa']), false)
    assert.equal(qaHold(['risk-high']), false)
  })

  it('skips a held PR with a logged reason and moves the next one', () => {
    const plan = planMergeTrain([
      pr(1, { labels: ['risk-high', 'needs-qa', 'priority-high'], checks: 'success' }),
      pr(2, { behindBy: 1 }),
    ])
    assert.deepEqual(plan, {
      type: 'update',
      pr: 2,
      labels: [],
      held: [{ pr: 1, reason: `${QA_HOLD_REASON}; ${QA_INSTRUCTION_MISSING}`, instruction: false }],
    })
  })

  it('queues the same PR once the owner sets qa', () => {
    const plan = planMergeTrain([pr(1, { labels: ['risk-high', 'needs-qa', 'qa'], checks: 'success' })])
    assert.deepEqual(plan, { type: 'merge', pr: 1, labels: [], held: [] })
  })

  it('queues a risk-medium PR that needs QA (negative case)', () => {
    const plan = planMergeTrain([pr(1, { labels: ['risk-medium', 'needs-qa'], checks: 'success' })])
    assert.deepEqual(plan, { type: 'merge', pr: 1, labels: [], held: [] })
  })

  it('leaves a skip label in charge: a held PR that also has a skip label is not listed as held', () => {
    const plan = planMergeTrain([pr(1, { labels: ['risk-high', 'needs-qa', 'blocked'] })])
    assert.deepEqual(plan, { type: 'idle', labels: [], held: [] })
  })

  it('comments on a held PR only the first time, and edits that comment when its text changes', () => {
    const wanted = `Merge train: held ${QA_HOLD_MARKER}`
    assert.deepEqual(qaHoldCommentAction([], wanted), { type: 'create' })
    assert.deepEqual(qaHoldCommentAction([{ id: 1, body: 'Merge train: other' }, { id: 2 }], wanted), {
      type: 'create',
    })
    assert.equal(qaHoldCommentAction([{ id: 1, body: wanted }], wanted), null)
    const stale = [
      { id: 7, body: `Merge train: old ${QA_HOLD_MARKER}` },
      { id: 8, body: wanted },
    ]
    assert.deepEqual(qaHoldCommentAction(stale, wanted), { type: 'update', id: 7 })
  })
})

const block = (inner) => `${QA_INSTRUCTION_START}\n${inner}\n${QA_INSTRUCTION_END}`

describe('QM-TEST-01: the QA instruction block (REQ-QM01)', () => {
  const instruction = block('## Jak przetestować (QA)\n**Co się zmienia:** eksport członków.')

  it('finds the block in a PR body', () => {
    assert.equal(hasQaInstruction(`## Summary\n\n${instruction}\n\nFixes #1`), true)
  })

  it('counts a missing body, a missing marker or an empty block as missing', () => {
    assert.equal(hasQaInstruction(null), false)
    assert.equal(hasQaInstruction(undefined), false)
    assert.equal(hasQaInstruction('## Summary'), false)
    assert.equal(hasQaInstruction(`${QA_INSTRUCTION_START}\nKroki: 1.`), false)
    assert.equal(hasQaInstruction(`Kroki: 1.\n${QA_INSTRUCTION_END}`), false)
    assert.equal(hasQaInstruction(block('  \n ')), false)
  })

  it('counts markers out of order as missing', () => {
    assert.equal(hasQaInstruction(`${QA_INSTRUCTION_END}\nKroki: 1.\n${QA_INSTRUCTION_START}`), false)
  })

  it('names the missing instruction in the hold reason, and only when it is missing', () => {
    const held = { labels: ['risk-high', 'needs-qa'], checks: 'success' }
    const plan = planMergeTrain([pr(1, { ...held, body: instruction }), pr(2, { ...held, body: 'no block' })])
    assert.deepEqual(plan.held, [
      { pr: 1, reason: QA_HOLD_REASON, instruction: true },
      { pr: 2, reason: `${QA_HOLD_REASON}; ${QA_INSTRUCTION_MISSING}`, instruction: false },
    ])
  })

  it('links the instruction in the hold comment, or names it missing with its marker', () => {
    const url = 'https://github.com/wladku/Vereino/pull/5'
    const present = qaHoldComment({ instruction: true, url })
    assert.ok(present.includes(`[PR description](${url})`) && present.includes('Jak przetestować (QA)'))
    assert.ok(present.endsWith(QA_HOLD_MARKER))
    assert.ok(!present.includes(QA_INSTRUCTION_MISSING) && !present.includes(QA_INSTRUCTION_MISSING_MARKER))
    const missing = qaHoldComment({ instruction: false, url })
    assert.ok(missing.includes(`**${QA_INSTRUCTION_MISSING}**`) && missing.includes(QA_INSTRUCTION_MISSING_MARKER))
    assert.ok(missing.includes(`[PR description](${url})`) && missing.endsWith(QA_HOLD_MARKER))
  })

  it('never sets qa: the plan holds a PR with an instruction and labels nothing (MT-D02 stays)', () => {
    const plan = planMergeTrain([pr(1, { labels: ['risk-high', 'needs-qa'], checks: 'success', body: instruction })])
    assert.deepEqual(plan, { type: 'idle', labels: [], held: [{ pr: 1, reason: QA_HOLD_REASON, instruction: true }] })
  })
})

describe('MT-TEST-05: labels mirrored onto the linked issue', () => {
  it('reads the issue from the head branch', () => {
    assert.equal(linkedIssue('feat/issue-123-x'), 123)
    assert.equal(linkedIssue('issue-7'), 7)
    assert.equal(linkedIssue('fix/issue-45'), 45)
    assert.equal(linkedIssue('feat/tissue-12-x'), null)
    assert.equal(linkedIssue('feat/issue-12x'), null)
    assert.equal(linkedIssue('chore/no-issue'), null)
    assert.equal(linkedIssue(undefined), null)
  })

  it('adds the conflict label to issue #123 for a conflicting PR on feat/issue-123-x', () => {
    const plan = planMergeTrain([pr(9, { branch: 'feat/issue-123-x', conflict: true, behindBy: 1 })])
    assert.deepEqual(plan.labels, [{ pr: 9, label: CONFLICT_LABEL, add: true, issue: 123 }])
  })

  it('removes the label from the issue together with the PR', () => {
    const plan = planMergeTrain([pr(9, { branch: 'feat/issue-123-x', labels: [CONFLICT_LABEL], checks: 'pending' })])
    assert.deepEqual(plan.labels, [{ pr: 9, label: CONFLICT_LABEL, add: false, issue: 123 }])
  })

  it('mirrors the failed label too', () => {
    const plan = planMergeTrain([pr(4, { branch: 'fix/issue-8-y', checks: 'failure' })])
    assert.deepEqual(plan.labels, [{ pr: 4, label: FAILED_LABEL, add: true, issue: 8 }])
  })

  it('labels no issue when the branch names none', () => {
    const plan = planMergeTrain([pr(9, { branch: 'feat/batch-train', conflict: true })])
    assert.deepEqual(plan.labels, [{ pr: 9, label: CONFLICT_LABEL, add: true }])
  })
})

// ST-TEST-01 of `.ai/specs/implemented/2026-11-24-cezar-stall-prevention.md` (REQ-ST01): the five scenarios of the Delta.
describe('ST-TEST-01: planRetargets', () => {
  const stacked = (number, base) => ({ number, base })
  const base = (number, head, state, merged = false, into = 'main') => ({ number, head, base: into, state, merged })

  it('retargets a PR whose base PR merged (scenario: base merged)', () => {
    assert.deepEqual(
      planRetargets([stacked(643, 'feat/issue-563-x')], [base(563, 'feat/issue-563-x', 'closed', true)]),
      [{ pr: 643, base: 'feat/issue-563-x', action: 'retarget', reason: 'base-merged', basePr: 563 }],
    )
  })

  it('blocks, and never retargets, a PR whose base PR was closed without merging (scenario: base closed)', () => {
    assert.deepEqual(planRetargets([stacked(686, 'feat/b')], [base(677, 'feat/b', 'closed')]), [
      { pr: 686, base: 'feat/b', action: 'block', reason: 'base-closed', basePr: 677 },
    ])
  })

  it('changes nothing while the base PR is open (scenario: base open)', () => {
    assert.deepEqual(planRetargets([stacked(2, 'feat/a')], [base(1, 'feat/a', 'open')]), [
      { pr: 2, base: 'feat/a', action: 'none', reason: 'base-open', basePr: 1 },
    ])
  })

  it('changes nothing when no PR has the base branch as head (scenario: no PR for the base)', () => {
    assert.deepEqual(planRetargets([stacked(2, 'release/x')], [base(1, 'feat/other', 'closed', true)]), [
      { pr: 2, base: 'release/x', action: 'none', reason: 'no-base-pr', basePr: null },
    ])
  })

  it('lets an open PR on the base branch win over a merged one, and a merged one over a closed one', () => {
    const history = [base(10, 'feat/a', 'closed'), base(11, 'feat/a', 'closed', true)]
    assert.equal(planRetargets([stacked(20, 'feat/a')], history)[0].action, 'retarget')
    assert.equal(planRetargets([stacked(20, 'feat/a')], history)[0].basePr, 11)
    const reopened = [...history, base(12, 'feat/a', 'open')]
    assert.deepEqual(planRetargets([stacked(20, 'feat/a')], reopened)[0], {
      pr: 20,
      base: 'feat/a',
      action: 'none',
      reason: 'base-open',
      basePr: 12,
    })
  })

  it('never takes a PR as its own base, and moves one level of a stack at a time (C on B on A)', () => {
    const prs = [stacked(3, 'feat/b'), stacked(2, 'feat/a')]
    const bases = [base(1, 'feat/a', 'closed', true), base(2, 'feat/b', 'open'), base(3, 'feat/c', 'open')]
    assert.deepEqual(
      planRetargets(prs, bases).map((step) => [step.pr, step.action]),
      [
        [3, 'none'],
        [2, 'retarget'],
      ],
    )
    assert.equal(planRetargets([stacked(5, 'feat/self')], [base(5, 'feat/self', 'open')])[0].reason, 'no-base-pr')
  })

  it('never retargets a PR whose base PR merged into another branch (three levels: C on B, B merged into A)', () => {
    const bases = [base(2, 'feat/b', 'closed', true, 'feat/a')]
    assert.deepEqual(planRetargets([stacked(3, 'feat/b')], bases), [
      { pr: 3, base: 'feat/b', action: 'none', reason: 'base-merged-elsewhere', basePr: 2 },
    ])
    assert.equal(planRetargets([stacked(3, 'feat/b')], bases, { target: 'feat/a' })[0].action, 'retarget')
    const later = [...bases, base(4, 'feat/b', 'closed', true)]
    assert.equal(planRetargets([stacked(3, 'feat/b')], later)[0].basePr, 4)
  })

  it('names every reason it gives', () => {
    assert.deepEqual(Object.keys(RETARGET_REASONS).sort(), [
      'base-closed',
      'base-merged',
      'base-merged-elsewhere',
      'base-open',
      'no-base-pr',
    ])
    assert.deepEqual(planRetargets([], []), [])
  })
})

describe('fork-headed pull requests (#823)', () => {
  const REPO = 'owner/vereino'
  const pull = (number, fullName) => ({
    number,
    head: { ref: `feat/x-${number}`, repo: fullName === undefined ? null : { full_name: fullName } },
  })

  it('counts only a head in this repository', () => {
    assert.equal(isSameRepoHead(pull(1, REPO), REPO), true)
    assert.equal(isSameRepoHead(pull(2, 'stranger/vereino'), REPO), false)
    assert.equal(isSameRepoHead(pull(3), REPO), false, 'a deleted fork has no head repository')
    assert.equal(isSameRepoHead({ number: 4 }, REPO), false)
    assert.equal(isSameRepoHead(null, REPO), false)
  })

  it('never matches without a repository name', () => {
    assert.equal(isSameRepoHead(pull(1, ''), ''), false)
    assert.equal(isSameRepoHead(pull(1, REPO), undefined), false)
  })

  it('selects the train candidates without forks, in their order', () => {
    const pulls = [pull(5, REPO), pull(6, 'stranger/vereino'), pull(7), pull(8, REPO), pull(9, 'OWNER/vereino')]
    assert.deepEqual(
      sameRepoPulls(pulls, REPO).map((entry) => entry.number),
      [5, 8],
    )
    assert.deepEqual(sameRepoPulls([], REPO), [])
  })
})

// #1422: a PR open longer than MERGE_TRAIN_AGING_HOURS ranks above priority-medium and below priority-high.
describe('queue aging', () => {
  const NOW = Date.parse('2026-12-10T12:00:00Z')
  const openedHoursAgo = (hours) => new Date(NOW - hours * 3_600_000).toISOString()
  const aged = (number, labels = [], hours = 52) =>
    pr(number, { behindBy: 1, labels, createdAt: openedHoursAgo(hours) })
  const fresh = (number, labels = []) => aged(number, labels, 2)
  const order = (prs, options = {}) =>
    trainQueue(prs, DEFAULT_SKIP_LABELS, { now: NOW, ...options }).queue.map((entry) => entry.number)

  it('puts an aged priority-low PR before a fresh priority-medium one, in both plans', () => {
    const prs = [fresh(20, ['priority-medium']), aged(10, ['priority-low'])]
    assert.deepEqual(order(prs), [10, 20])
    assert.equal(planMergeTrain(prs, { now: NOW }).pr, 10)
    const ready = prs.map((entry) => ({
      ...entry,
      checks: 'success',
      headSha: String(entry.number),
      fork: false,
      files: [],
    }))
    assert.deepEqual(
      planBatch(ready, { now: NOW, size: 2 }).batch.map((entry) => entry.number),
      [10, 20],
    )
  })

  it('keeps a fresh priority-high PR before an aged priority-low one', () => {
    const prs = [aged(10, ['priority-low']), fresh(30, ['priority-high'])]
    assert.deepEqual(order(prs), [30, 10])
    assert.equal(planMergeTrain(prs, { now: NOW }).pr, 30)
  })

  it('takes two aged PRs oldest first, whatever their priority', () => {
    assert.deepEqual(
      order([aged(12, ['priority-medium'], 30), aged(11, ['priority-low'], 60), fresh(13, ['priority-medium'])]),
      [11, 12, 13],
    )
  })

  it('ages a PR from the configured hours on, and never one without a readable createdAt', () => {
    const prs = [fresh(20, ['priority-medium']), aged(10, [], 5)]
    assert.deepEqual(order(prs), [20, 10])
    assert.deepEqual(order(prs, { agingHours: 4 }), [10, 20])
    assert.deepEqual(order([pr(9), pr(7, { createdAt: 'not a date' }), fresh(8, ['priority-medium'])]), [8, 7, 9])
  })

  it('lists the PRs aging moved up, but not an aged priority-high one', () => {
    const { aged: moved } = trainQueue([aged(10), aged(11, ['priority-high']), fresh(12)], DEFAULT_SKIP_LABELS, {
      now: NOW,
    })
    assert.deepEqual(moved, [{ pr: 10, hours: 52 }])
    assert.equal(agedLine(moved), 'aged above priority-medium: #10 aged (52 h)')
    assert.equal(agedLine([]), null)
  })

  it('defaults to the current time and 24 hours', () => {
    const old = pr(5, { createdAt: new Date(Date.now() - 25 * 3_600_000).toISOString() })
    assert.deepEqual(
      trainQueue([pr(6, { labels: ['priority-medium'] }), old], DEFAULT_SKIP_LABELS).queue.map((entry) => entry.number),
      [5, 6],
    )
  })

  it('counts whole hours open, or null without a createdAt', () => {
    assert.equal(openHours({ createdAt: openedHoursAgo(1.9) }, NOW), 1)
    assert.equal(openHours({}, NOW), null)
  })

  it('reads MERGE_TRAIN_AGING_HOURS as 1 to 720, else 24', () => {
    assert.equal(DEFAULT_AGING_HOURS, 24)
    assert.equal(parseAgingHours(undefined), 24)
    assert.equal(parseAgingHours(''), 24)
    assert.equal(parseAgingHours(' 6 '), 6)
    assert.equal(parseAgingHours('1'), 1)
    assert.equal(parseAgingHours('720'), 720)
    for (const invalid of ['0', '721', '2.5', 'abc', '-3']) assert.equal(parseAgingHours(invalid), 24)
  })
})
