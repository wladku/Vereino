import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, it } from 'node:test'
import { HEAVY_JOBS, heavyJobsFor, main, matchesPattern } from '../../../../scripts/ci-heavy-jobs.mjs'

const JOBS = ['image_smoke', 'vps_smoke', 'enterprise_overlay', 'perf']
const none = { image_smoke: false, vps_smoke: false, enterprise_overlay: false, perf: false }
const all = { image_smoke: true, vps_smoke: true, enterprise_overlay: true, perf: true }

describe('HEAVY_JOBS', () => {
  it('names the four heavy jobs of ci.yml', () => {
    assert.deepEqual(Object.keys(HEAVY_JOBS), JOBS)
  })
})

describe('matchesPattern', () => {
  it('matches a directory prefix, an exact path and a RegExp', () => {
    assert.equal(matchesPattern('deploy/vps/compose.yml', 'deploy/vps/'), true)
    assert.equal(matchesPattern('deploy/vpsx/compose.yml', 'deploy/vps/'), false)
    assert.equal(matchesPattern('Dockerfile', 'Dockerfile'), true)
    assert.equal(matchesPattern('docs/Dockerfile', 'Dockerfile'), false)
    assert.equal(matchesPattern('packages/ui/package.json', /^packages\/[^/]+\/package\.json$/), true)
    assert.equal(matchesPattern('packages/ui/src/package.json', /^packages\/[^/]+\/package\.json$/), false)
  })
})

describe('heavyJobsFor', () => {
  it('skips every heavy job for an app-only change', () => {
    assert.deepEqual(
      heavyJobsFor([
        'packages/app/src/modules/people/lib/invitations.ts',
        'packages/app/src/modules/people/i18n/pl.json',
        'packages/app/.ai/qa/tests/people/ISSUE-1329.spec.ts',
        'packages/core/src/money.ts',
      ]),
      none,
    )
  })

  it('skips every heavy job for documentation, even under a covered directory', () => {
    assert.deepEqual(heavyJobsFor(['SDLC.md', 'deploy/vps/README.md', '.ai/runs/x.md']), none)
  })

  it('runs every job for an empty diff, the CI definition, its classifiers and the dependencies', () => {
    assert.deepEqual(heavyJobsFor([]), all)
    assert.deepEqual(heavyJobsFor(['', '  ']), all)
    for (const file of [
      '.github/workflows/ci.yml',
      'scripts/ci-changes.mjs',
      'scripts/ci-heavy-jobs.mjs',
      'package.json',
      'yarn.lock',
      '.yarnrc.yml',
      '.nvmrc',
      'packages/app/package.json',
    ]) {
      assert.deepEqual(heavyJobsFor([file]), all, file)
    }
  })

  it('runs both smoke jobs for the runner image and its migrations', () => {
    for (const file of [
      'Dockerfile',
      '.dockerignore',
      'packages/app/src/bootstrap-common.ts',
      'packages/app/src/modules/people/migrations/Migration20261210.ts',
    ]) {
      const jobs = heavyJobsFor([file])
      assert.equal(jobs.image_smoke, true, file)
      assert.equal(jobs.vps_smoke, true, file)
    }
  })

  it('runs only image-smoke for the Railway start scripts', () => {
    assert.deepEqual(heavyJobsFor([' scripts/railway-start.sh ']), { ...none, image_smoke: true })
    assert.deepEqual(heavyJobsFor(['scripts/smoke.mjs']), { ...none, image_smoke: true })
  })

  it('runs only vps-smoke for the host stack and the TLS gate', () => {
    for (const file of [
      'deploy/vps/compose.yml',
      'deploy/vps/bin/vereino-deploy',
      'docker/vault/Dockerfile',
      'scripts/vps-smoke.sh',
      'packages/app/src/modules/club_core/api/tls-ask/route.ts',
      'packages/app/src/modules/club_core/lib/tls-ask.ts',
    ]) {
      assert.deepEqual(heavyJobsFor([file]), { ...none, vps_smoke: true }, file)
    }
  })

  it('runs enterprise-overlay for the overlay, its fixture, its test and the enterprise build code', () => {
    for (const file of [
      'packages/app/.ai/qa/fixtures/enterprise-overlay/package.json',
      'packages/app/.ai/qa/tests/foundation/ENT-TEST-03-enterprise-overlay.spec.ts',
      'packages/app/src/modules/foundation/services/enterprise-build.ts',
      'scripts/check-licenses.mjs',
      'packages/app/src/modules.ts',
    ]) {
      assert.equal(heavyJobsFor([file]).enterprise_overlay, true, file)
    }
    assert.deepEqual(heavyJobsFor(['scripts/enterprise-overlay.mjs']), {
      ...none,
      image_smoke: true,
      vps_smoke: true,
      enterprise_overlay: true,
    })
    for (const file of [
      'packages/app/scripts/vereino-cli-module-hooks.mjs',
      'packages/app/scripts/vereino-cli-db-overlay.mjs',
      'packages/app/scripts/mercato-cli.mjs',
    ]) {
      assert.deepEqual(heavyJobsFor([file]), { ...none, enterprise_overlay: true }, file)
    }
    assert.deepEqual(heavyJobsFor(['packages/app/scripts/vereino-ephemeral.mjs']), {
      ...none,
      enterprise_overlay: true,
      perf: true,
    })
  })

  it('runs perf for the app shell, the shared UI and the styles', () => {
    for (const file of [
      'packages/app/src/app/login/page.tsx',
      'packages/app/src/proxy.ts',
      'packages/app/src/components/ClientBootstrap.tsx',
      'packages/ui/src/index.ts',
      'packages/app/public/icon.png',
    ]) {
      assert.equal(heavyJobsFor([file]).perf, true, file)
    }
    assert.equal(heavyJobsFor(['packages/app/src/modules/people/index.ts']).perf, false)
  })

  it('takes the job table as an argument', () => {
    assert.deepEqual(heavyJobsFor(['a/b'], { x: ['a/'], y: ['b'] }), { x: true, y: false })
  })
})

describe('main', () => {
  const quiet = () => {}

  it('runs every job on a push without reading the diff', () => {
    const logged = []
    const result = main([], {
      event: 'push',
      run: () => {
        throw new Error('no diff on a push')
      },
      outputFile: '',
      log: (line) => logged.push(line),
    })
    assert.deepEqual(result, all)
    assert.equal(logged[0], 'push event: every heavy job runs')
    assert.equal(logged.at(-1), 'image_smoke=true\nvps_smoke=true\nenterprise_overlay=true\nperf=true')
  })

  it('runs every job when the event is unknown', () => {
    const logged = []
    assert.deepEqual(main([], { event: undefined, outputFile: '', log: (line) => logged.push(line) }), all)
    assert.equal(logged[0], 'unknown event: every heavy job runs')
  })

  it('appends one line per job to the output file for a pull request', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'ci-heavy-jobs-'))
    try {
      const outputFile = path.join(dir, 'output')
      const logged = []
      const calls = []
      const result = main(['b', 'h'], {
        event: 'pull_request',
        run: (command, args) => {
          calls.push([command, ...args])
          return 'deploy/vps/compose.yml\nSDLC.md\n'
        },
        outputFile,
        log: (line) => logged.push(line),
      })
      assert.deepEqual(result, { ...none, vps_smoke: true })
      assert.deepEqual(calls, [['git', 'diff', '--name-only', '--no-renames', 'b...h']])
      assert.equal(
        readFileSync(outputFile, 'utf8'),
        'image_smoke=false\nvps_smoke=true\nenterprise_overlay=false\nperf=false\n',
      )
      assert.match(logged[0], /image_smoke: skipped/)
      assert.equal(logged[1], '  vps_smoke: runs')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('defaults to EVENT_NAME, git and $GITHUB_OUTPUT', () => {
    const saved = { event: process.env.EVENT_NAME, output: process.env.GITHUB_OUTPUT }
    process.env.EVENT_NAME = 'pull_request'
    delete process.env.GITHUB_OUTPUT
    const savedLog = console.log
    const logged = []
    console.log = (line) => logged.push(line)
    try {
      // HEAD...HEAD is an empty diff in any checkout, which runs every job.
      assert.deepEqual(main(['HEAD', 'HEAD']), all)
      assert.equal(logged.at(-1), 'image_smoke=true\nvps_smoke=true\nenterprise_overlay=true\nperf=true')
    } finally {
      console.log = savedLog
      if (saved.event === undefined) delete process.env.EVENT_NAME
      else process.env.EVENT_NAME = saved.event
      if (saved.output !== undefined) process.env.GITHUB_OUTPUT = saved.output
    }
  })

  it('refuses a pull request without a base and a head', () => {
    assert.throws(() => main(['only-base'], { event: 'pull_request', run: quiet, log: quiet }), /usage/)
  })
})
