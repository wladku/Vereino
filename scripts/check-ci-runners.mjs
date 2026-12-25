#!/usr/bin/env node
// Runner guard for the GitHub workflows (#834, `docs/ops/ci-runners.md`).
//
//   node scripts/check-ci-runners.mjs [--root <repo-root>]
//
// The factory server's self-hosted runners (label `vereino-ci`) may run only trusted code: a `push` (only people with
// write access push to this repository) or a `pull_request` whose head branch is in this repository. A fork PR or a
// `pull_request_target`/`workflow_run` workflow must never reach them. So for every workflow in `.github/workflows/`:
//   - every `runs-on` is `ubuntu-latest`, or, in SELF_HOSTED_WORKFLOW only and only on a job of SELF_HOSTED_JOBS,
//     exactly SELF_HOSTED_RUNS_ON: an allow-list of the trusted events behind the repository variable `CI_SELF_HOSTED`,
//     with every dependency-bot branch or actor (`renovate/*`, `dependabot/*`, `renovate[bot]`, `dependabot[bot]`)
//     left on GitHub-hosted runners, and every merge-train batch (`merge-train/**` push) too, so a batch never queues
//     behind PR shards on the server's slots (#2008), narrowed to the matrix shards up to `CI_SELF_HOSTED_SHARDS` (default SELF_HOSTED_SHARDS_DEFAULT), so every CI
//     run splits its shards between the server and GitHub (#1385);
//   - every job of SELF_HOSTED_JOBS uses SELF_HOSTED_RUNS_ON, so the set of jobs that move stays the documented one;
//   - no other line names `self-hosted` or `vereino-ci` (a matrix, an `env` or a second expression could route a job
//     there behind this guard's back).
// And for the runner setup SETUP_SCRIPT, which can build several runner instances (one per repository) on one machine,
// every line of SETUP_ISOLATION is still there: the home and work directories of an instance's user stay closed to the
// other instances, each slot sees no other home and no other user's runtime directory under /run/user (only its own,
// which holds its rootless Docker socket), and the audits that warn about an open home or a shared subordinate ID range
// still run; and no line binds /run/user as a whole into a slot (SETUP_FORBIDDEN).
// This check runs inside `yarn verify` of the same pull request it checks, so it catches honest mistakes only; it is not
// a security boundary. The boundaries are outside the PR: the repository's fork-approval setting and the runner-side
// job-started hook, the per-job slot reset and the job-completed Docker clean-up after a bot-branch job (#1238) that
// SETUP_ISOLATION keeps in the setup script (docs/ops/ci-runners.md).
// Exits 0 when every workflow and the setup script pass, 1 listing each problem.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const WORKFLOWS_DIR = '.github/workflows'
export const HOSTED_RUNS_ON = 'ubuntu-latest'
export const SELF_HOSTED_WORKFLOW = '.github/workflows/ci.yml'
export const SELF_HOSTED_JOBS = ['integration-shard']
/** How many integration shards run on the server while the repository variable `CI_SELF_HOSTED_SHARDS` is unset. */
export const SELF_HOSTED_SHARDS_DEFAULT = 4
export const SELF_HOSTED_RUNS_ON = `\${{ vars.CI_SELF_HOSTED == 'true' && (github.event_name == 'push' || (github.event_name == 'pull_request' && github.event.pull_request.head.repo.full_name == github.repository)) && !startsWith(github.ref, 'refs/heads/merge-train/') && !startsWith(github.head_ref, 'renovate/') && !startsWith(github.head_ref, 'dependabot/') && !contains(fromJSON('["renovate[bot]","dependabot[bot]"]'), github.actor) && !contains(fromJSON('["renovate[bot]","dependabot[bot]"]'), github.triggering_actor) && matrix.shard <= fromJSON(vars.CI_SELF_HOSTED_SHARDS || '${String(SELF_HOSTED_SHARDS_DEFAULT)}') && fromJSON('["self-hosted","vereino-ci"]') || 'ubuntu-latest' }}`

export const SETUP_SCRIPT = 'scripts/ci-runner-setup.sh'
/** The lines of SETUP_SCRIPT that keep runner instances apart, each with what it guarantees. */
export const SETUP_ISOLATION = [
  { line: 'chmod 0750 "$home"', why: "the instance user's home (and its runners' work directories) is closed to others" },
  { line: 'install -d -m 0700 -o "$CI_USER" -g "$CI_USER" "$RUN_DIR"', why: 'the JIT configurations are readable by their instance only' },
  { line: 'chmod 0700 "$(dirname "$TOKEN_FILE")"', why: 'the GitHub token directory is root only' },
  { line: 'ProtectHome=tmpfs', why: 'a slot sees no other home' },
  { line: 'BindPaths=$home', why: "a slot sees its own instance's home only" },
  {
    line: 'BindPaths=/run/user/$uid\n',
    why: "a slot reaches its own user's rootless Docker socket, which ProtectHome=tmpfs hides with the rest of /run/user (#1336)",
  },
  { line: '[ "$uid" -ge 1000 ] || [[ "$home" == "$HOMES_DIR"/* ]] || continue', why: 'the home audit covers the other instances' },
  { line: '  audit_homes\n  audit_subids\n', why: 'install and status audit homes and subordinate ID ranges' },
  { line: 'start="${SUBID_START:-$(next_subid_start /etc/subuid /etc/subgid)}"', why: 'every instance gets its own subordinate IDs' },
  { line: 'ExecStartPre=+$LIBEXEC_DIR/reset-slot %i', why: 'every job starts from a fresh slot, Node and HOME' },
  { line: 'Environment=ACTIONS_RUNNER_HOOK_JOB_STARTED=$LIBEXEC_DIR/job-started.sh', why: 'the runner refuses jobs from forks and untrusted events' },
  { line: '[ "\\$head" = "$REPO" ] || deny', why: 'a pull request must come from the repository itself' },
  { line: 'Environment=ACTIONS_RUNNER_HOOK_JOB_COMPLETED=$LIBEXEC_DIR/job-completed.sh', why: 'the Docker state of a bot-branch job is removed when it ends' },
  { line: 'case "\\${GITHUB_HEAD_REF:-}" in renovate/*|dependabot/*) bot=yes ;; esac', why: 'the job-completed hook recognises the dependency-bot branches' },
  { line: 'docker builder prune --all --force', why: 'no build cache layer of a bot-branch job reaches a later build' },
  { line: 'Environment=CI_RUNNER_SLOT=%i', why: "a job's containers carry its slot, so the slots' jobs tell them apart (#1593)" },
  {
    line: `info="\\$(docker inspect --format '{{.Created}} {{index .Config.Labels "ci-runner.slot"}}' "\\$id")"`,
    why: "a bot-branch job's clean-up removes its own containers only, never those of a job still running (#1593)",
  },
]

/** Lines SETUP_SCRIPT must not have, each with what it would break. */
export const SETUP_FORBIDDEN = [
  {
    pattern: /^Bind(ReadOnly)?Paths=-?\/run\/user\/?(\s|$)/m,
    why: "binding /run/user as a whole shows a slot every user's runtime directory; bind /run/user/$uid only",
  },
]

const SELF_HOSTED_MARKER = /self-hosted|vereino-ci/

/**
 * The `runs-on` lines of a workflow with the job each belongs to (the last two-space key under `jobs:`; null when the
 * line is not inside a job). A `runs-on` that is not a job's direct key (wrong indent) is still returned, so it is
 * checked like any other.
 * @param {string} source
 * @returns {{ job: string | null, line: number, value: string }[]}
 */
export function parseRunsOn(source) {
  const entries = []
  let inJobs = false
  let job = null
  source.split(/\r?\n/).forEach((raw, index) => {
    const runsOn = /^(\s*)runs-on:\s*(.*?)\s*$/.exec(raw)
    if (runsOn) {
      if (runsOn[1] === '') inJobs = false
      entries.push({ job: inJobs ? job : null, line: index + 1, value: runsOn[2] })
      return
    }
    if (/^\S/.test(raw) && !raw.startsWith('#')) {
      inJobs = /^jobs:\s*$/.test(raw)
      job = null
      return
    }
    const jobMatch = /^ {2}([A-Za-z0-9_-]+):\s*$/.exec(raw)
    if (inJobs && jobMatch) job = jobMatch[1]
  })
  return entries
}

/**
 * @param {string} file the workflow path relative to the repository root
 * @param {string} source the workflow text
 * @returns {string[]} the problems found
 */
export function checkWorkflow(file, source) {
  const errors = []
  const selfHostedAllowed = file === SELF_HOSTED_WORKFLOW
  const entries = parseRunsOn(source)
  const runsOnLines = new Set(entries.map((entry) => entry.line))
  for (const { job, line, value } of entries) {
    if (value === HOSTED_RUNS_ON) continue
    const selfHostedJob = selfHostedAllowed && job !== null && SELF_HOSTED_JOBS.includes(job)
    if (selfHostedJob && value === SELF_HOSTED_RUNS_ON) continue
    const where = `${file}:${String(line)}${job ? ` (job ${job})` : ''}`
    errors.push(
      selfHostedJob
        ? `${where}: runs-on must be ${HOSTED_RUNS_ON} or the self-hosted expression of scripts/check-ci-runners.mjs`
        : selfHostedAllowed
          ? `${where}: runs-on must be ${HOSTED_RUNS_ON} (only ${SELF_HOSTED_JOBS.join(', ')} may use self-hosted runners)`
          : `${where}: runs-on must be ${HOSTED_RUNS_ON} (only ${SELF_HOSTED_WORKFLOW} may use self-hosted runners)`,
    )
  }
  source.split(/\r?\n/).forEach((raw, index) => {
    const code = raw.trimStart().startsWith('#') ? '' : raw
    if (SELF_HOSTED_MARKER.test(code) && !runsOnLines.has(index + 1)) {
      errors.push(`${file}:${String(index + 1)}: names a self-hosted runner outside runs-on`)
    }
  })
  if (selfHostedAllowed) {
    for (const name of SELF_HOSTED_JOBS) {
      const entry = entries.find((candidate) => candidate.job === name)
      if (!entry) errors.push(`${file}: job ${name} has no runs-on`)
      else if (entry.value !== SELF_HOSTED_RUNS_ON) {
        errors.push(`${file}:${String(entry.line)} (job ${name}): must use the self-hosted expression`)
      }
    }
  }
  return errors
}

/**
 * @param {string} source the text of SETUP_SCRIPT
 * @returns {string[]} the problems found
 */
export function checkSetupScript(source) {
  const missing = SETUP_ISOLATION.filter(({ line }) => !source.includes(line)).map(
    ({ line, why }) => `${SETUP_SCRIPT}: missing \`${line.trim().replace(/\n\s*/g, '; ')}\` (${why})`,
  )
  const forbidden = SETUP_FORBIDDEN.flatMap(({ pattern, why }) => {
    const match = pattern.exec(source)
    return match ? [`${SETUP_SCRIPT}: \`${match[0].trim()}\` is not allowed (${why})`] : []
  })
  return [...missing, ...forbidden]
}

/**
 * @param {string} rootDir
 * @returns {{ files: number, errors: string[] }}
 */
export function checkRepository(rootDir) {
  const dir = path.join(rootDir, WORKFLOWS_DIR)
  if (!fs.existsSync(dir)) return { files: 0, errors: [`${WORKFLOWS_DIR}: directory not found`] }
  const files = fs
    .readdirSync(dir)
    .filter((name) => /\.ya?ml$/.test(name))
    .sort()
    .map((name) => `${WORKFLOWS_DIR}/${name}`)
  const errors = files.flatMap((file) => checkWorkflow(file, fs.readFileSync(path.join(rootDir, file), 'utf8')))
  if (!files.includes(SELF_HOSTED_WORKFLOW)) errors.push(`${SELF_HOSTED_WORKFLOW}: file not found`)
  const setup = path.join(rootDir, SETUP_SCRIPT)
  if (fs.existsSync(setup)) errors.push(...checkSetupScript(fs.readFileSync(setup, 'utf8')))
  else errors.push(`${SETUP_SCRIPT}: file not found`)
  return { files: files.length, errors }
}

/**
 * @param {{ argv?: string[], cwd?: string, log?: (line: string) => void, error?: (line: string) => void }} [options]
 * @returns {number}
 */
export function runCli({
  argv = process.argv.slice(2),
  cwd = process.cwd(),
  log = (line) => console.log(line),
  error = (line) => console.error(line),
} = {}) {
  const rootIndex = argv.indexOf('--root')
  const rootDir = rootIndex >= 0 && argv[rootIndex + 1] ? path.resolve(argv[rootIndex + 1]) : cwd
  const { files, errors } = checkRepository(rootDir)
  if (errors.length === 0) {
    log(`ci-runners:check: ${String(files)} workflow(s); self-hosted runners only for trusted events in ci.yml; runner instances isolated`)
    return 0
  }
  for (const message of errors) error(message)
  error(`ci-runners:check: ${String(errors.length)} problem(s)`)
  return 1
}

/* node:coverage ignore next 3 */
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = runCli()
}
