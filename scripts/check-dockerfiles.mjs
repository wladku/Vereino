#!/usr/bin/env node
// Dockerfile guard for the deployed images (engineering standards S14.8, ENG-08; issue #463).
//
//   node scripts/check-dockerfiles.mjs [--root <repo-root>] [--write]
//
// For every Dockerfile in DOCKERFILES it fails when
//   - a `FROM` names an image that is not pinned by digest (`image:tag@sha256:<64 hex>`; Renovate's `docker:pinDigests`
//     keeps the tag and moves the digest), unless it names an earlier build stage or `scratch`;
//   - the final stage (the image that is deployed) runs as root: no `USER` in that stage (the base images default to
//     root), or a last `USER` of `root` or uid `0`; the one exception is a file in ROOT_FINAL_STAGES, whose
//     entrypoint starts as root and drops to the listed user (the copy-mode rule below then checks that stage for that
//     user);
//   - an `ARG` is named like a secret (`…TOKEN…`, `…SECRET…`, `…PASSWORD…`, `…PASSWD…`, `…API_KEY…`, `…PRIVATE_KEY…`):
//     a build argument stays in the image history, the build cache and the provenance record (#1056);
//   - a `RUN --mount` is of any type but `cache`: Railway builds this Dockerfile and rejects every other mount type
//     ("other mount types are not supported"), so a secret never enters the build at all; private sources come in
//     as a named build context fetched outside Docker (enterprise package spec DD-E12);
//   - a `COPY` or `ADD` without `--chmod=` or `--chown=` lands in a stage that runs as a non-root user (its last `USER`)
//     and no later `RUN chmod`/`chown` as root covers its destination (`-R` on the destination or a directory above it,
//     or the destination itself): copied files keep the checkout's mode, `0600`/`0700` under umask 077 (cezar
//     worktrees), and the image's user cannot read them; CI checkouts (umask 022) never show it (#1184, lesson
//     `testcontainers-copy-keeps-checkout-file-mode`; four occurrences up to #1110).
// For every self-contained build root in BUILD_ROOTS (a directory Railway builds as its Root Directory, #1328) it also
// fails when
//   - a `COPY`/`ADD` source of its Dockerfile is not a file or directory inside that directory (Railway uploads only
//     that directory, so a file from elsewhere is missing from the build);
//   - a mirrored copy differs from its source in the repository (or is missing). `--write` rewrites every copy from its
//     source first: `node scripts/check-dockerfiles.mjs --write` after changing a mirrored script.
// Exits 0 when every file passes, 1 listing each problem.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * The Dockerfiles of the images Vereino deploys (the app, the backup job and the key store that
 * `.github/workflows/deploy.yml` builds), relative to the repository root.
 */
export const DOCKERFILES = ['Dockerfile', 'docker/backup/Dockerfile', 'docker/vault/Dockerfile']

/**
 * Dockerfiles whose final stage may run as root, with the user its entrypoint drops to. The key store starts as root
 * so its entry script can chown the volume Railway mounts as root, then the upstream `docker-entrypoint.sh` of
 * hashicorp/vault runs the server as `vault` (#1264). Since Vault 2.0 the base image sets `USER vault`, so the file says
 * `USER root` itself. Every other file keeps the non-root rule.
 * @type {Readonly<Record<string, string>>}
 */
export const ROOT_FINAL_STAGES = Object.freeze({ 'docker/vault/Dockerfile': 'vault' })

/**
 * Self-contained build roots: the Dockerfile, the directory that is its build context (`docker build <dir>`; Railway:
 * Root Directory `<dir>`), and the repository files it needs, mirrored byte for byte at the same relative path inside
 * that directory. On Railway a Dockerfile path other than the root `Dockerfile` builds the app image instead (#1326,
 * #1328), so the backup job image is built from its own directory.
 * @type {Readonly<Record<string, { dir: string, mirrors: readonly string[] }>>}
 */
export const BUILD_ROOTS = Object.freeze({
  'docker/backup/Dockerfile': Object.freeze({
    dir: 'docker/backup',
    mirrors: Object.freeze([
      'scripts/backup-common.mjs',
      'scripts/backup-dump.mjs',
      'scripts/backup-restore.mjs',
      'scripts/vps-host-check.mjs',
      'packages/app/scripts/vereino-ops-signal.mjs',
    ]),
  }),
  // The key store (#1326) copies only files of its own directory, so it mirrors nothing.
  'docker/vault/Dockerfile': Object.freeze({ dir: 'docker/vault', mirrors: Object.freeze([]) }),
})

const DIGEST_PATTERN =/@sha256:[0-9a-f]{64}$/

const SECRET_NAME_PATTERN = /TOKEN|SECRET|PASSWORD|PASSWD|API_?KEY|PRIVATE_?KEY/i

/**
 * @param {string} args the arguments of a `RUN` instruction
 * @returns {string[]} the type of each `--mount` flag before the command (`bind` when the flag names no type, as BuildKit)
 */
export function runMountTypes(args) {
  const types = []
  for (const token of args.trim().split(/\s+/)) {
    if (!token.startsWith('--')) break
    if (!token.startsWith('--mount=')) continue
    const fields = token.slice('--mount='.length).split(',')
    const typeField = fields.find((field) => field.toLowerCase().startsWith('type='))
    types.push(typeField ? typeField.slice('type='.length).toLowerCase() : 'bind')
  }
  return types
}

/**
 * @param {string} args the arguments of an `ARG` instruction (`NAME`, `NAME=default`, or several of them)
 * @returns {string[]} the argument names that look like secrets
 */
export function secretArgNames(args) {
  return args
    .split(/\s+/)
    .map((part) => part.split('=')[0])
    .filter((name) => SECRET_NAME_PATTERN.test(name))
}

/**
 * @param {string} args the arguments of a `COPY` or `ADD` instruction (shell or JSON form)
 * @returns {{ hasMode: boolean, destination: string }} whether a `--chmod=` or `--chown=` flag sets the mode or owner,
 *   and the destination as written (the last argument)
 */
export function copyTarget(args) {
  const tokens = args.trim().split(/\s+/)
  const flagCount = tokens.findIndex((token) => !token.startsWith('--'))
  const flags = flagCount < 0 ? tokens : tokens.slice(0, flagCount)
  const hasMode = flags.some((flag) => flag.startsWith('--chmod=') || flag.startsWith('--chown='))
  const rest = flagCount < 0 ? '' : tokens.slice(flagCount).join(' ')
  const parts = rest.startsWith('[') ? JSON.parse(rest) : rest.split(' ')
  return { hasMode, destination: String(parts[parts.length - 1]) }
}

/**
 * @param {string} args the arguments of a `COPY` or `ADD` instruction (shell or JSON form)
 * @returns {string[]} the sources it reads from the build context, without quotes or a trailing `/`; none for a copy
 *   from a stage or image (`--from=`) and no URL of an `ADD`
 */
export function contextSources(args) {
  const tokens = args.trim().split(/\s+/)
  const flagCount = tokens.findIndex((token) => !token.startsWith('--'))
  const flags = flagCount < 0 ? tokens : tokens.slice(0, flagCount)
  if (flagCount < 0 || flags.some((flag) => flag.startsWith('--from='))) return []
  const rest = tokens.slice(flagCount).join(' ')
  const parts = rest.startsWith('[') ? JSON.parse(rest) : rest.split(' ')
  return parts
    .slice(0, -1)
    .map((part) => String(part).replace(/^["']|["']$/g, '').replace(/\/+$/, ''))
    .filter((source) => !/^[a-z]+:\/\//i.test(source))
}

/**
 * @param {string} rootDir the repository root
 * @param {Readonly<Record<string, { dir: string, mirrors: readonly string[] }>>} [buildRoots]
 * @returns {string[]} the problems found: a context source outside the build root, a missing or stale mirror
 */
export function checkBuildRoots(rootDir, buildRoots = BUILD_ROOTS) {
  const errors = []
  for (const [file, { dir, mirrors }] of Object.entries(buildRoots)) {
    const fullPath = path.join(rootDir, file)
    if (!fs.existsSync(fullPath)) {
      errors.push(`${file}: file not found`)
      continue
    }
    for (const { line, instruction, args } of parseInstructions(fs.readFileSync(fullPath, 'utf8'))) {
      if (instruction !== 'COPY' && instruction !== 'ADD') continue
      for (const source of contextSources(args)) {
        const resolved = path.posix.normalize(source)
        if (resolved.startsWith('../') || resolved === '..' || !fs.existsSync(path.join(rootDir, dir, resolved))) {
          errors.push(`${file}:${String(line)}: ${instruction} source "${source}" is not inside the build root ${dir}/ (Railway uploads only that directory)`)
        }
      }
    }
    for (const mirror of mirrors) {
      const copy = `${dir}/${mirror}`
      const sourcePath = path.join(rootDir, mirror)
      const copyPath = path.join(rootDir, copy)
      if (!fs.existsSync(sourcePath)) {
        errors.push(`${mirror}: file not found (mirrored into ${dir}/)`)
      } else if (!fs.existsSync(copyPath) || !fs.readFileSync(copyPath).equals(fs.readFileSync(sourcePath))) {
        errors.push(`${copy}: differs from ${mirror}; run node scripts/check-dockerfiles.mjs --write`)
      }
    }
  }
  return errors
}

/**
 * Rewrites every mirrored copy of a build root from its source (a missing source is left to the check to report).
 * @param {string} rootDir the repository root
 * @param {Readonly<Record<string, { dir: string, mirrors: readonly string[] }>>} [buildRoots]
 * @returns {string[]} the copies that changed
 */
export function writeBuildRootMirrors(rootDir, buildRoots = BUILD_ROOTS) {
  const written = []
  for (const { dir, mirrors } of Object.values(buildRoots)) {
    for (const mirror of mirrors) {
      const sourcePath = path.join(rootDir, mirror)
      if (!fs.existsSync(sourcePath)) continue
      const copy = `${dir}/${mirror}`
      const copyPath = path.join(rootDir, copy)
      const content = fs.readFileSync(sourcePath)
      if (fs.existsSync(copyPath) && fs.readFileSync(copyPath).equals(content)) continue
      fs.mkdirSync(path.dirname(copyPath), { recursive: true })
      fs.writeFileSync(copyPath, content)
      written.push(copy)
    }
  }
  return written
}

/**
 * @param {string} workdir the absolute working directory of the stage
 * @param {string} target an absolute or relative path, optionally quoted
 * @returns {string} the absolute, normalised path without a trailing slash
 */
export function resolveImagePath(workdir, target) {
  return path.posix.resolve(workdir, target.replace(/^["']|["']$/g, ''))
}

/**
 * @param {string} args the arguments of a `RUN` instruction
 * @param {string} workdir the absolute working directory of the stage
 * @returns {{ path: string, recursive: boolean }[]} the paths each `chmod` or `chown` command in it changes; a path
 *   built from a variable is skipped, because the guard cannot resolve it
 */
export function permissionFixes(args, workdir) {
  const fixes = []
  for (const segment of args.split(/&&|\|\||;|\|/)) {
    const tokens = segment.trim().split(/\s+/)
    const commandIndex = tokens.findIndex((token) => token === 'chmod' || token === 'chown')
    if (commandIndex < 0) continue
    const operands = tokens.slice(commandIndex + 1)
    const recursive = operands.some((token) => token === '--recursive' || /^-[A-Za-z]*R/.test(token))
    const targets = operands.filter((token) => !token.startsWith('-')).slice(1)
    for (const target of targets) {
      if (!target.includes('$')) fixes.push({ path: resolveImagePath(workdir, target), recursive })
    }
  }
  return fixes
}

/**
 * @param {string} destination the absolute destination of a copy
 * @param {{ path: string, recursive: boolean }} fix a path a `chmod` or `chown` changed
 * @returns {boolean} whether the fix sets the mode or owner of the destination
 */
export function fixCovers(destination, fix) {
  if (destination === fix.path) return true
  return fix.recursive && (fix.path === '/' || destination.startsWith(`${fix.path}/`))
}

/**
 * Joins `\` continuation lines, drops comments and blank lines.
 * @param {string} source
 * @returns {{ line: number, instruction: string, args: string }[]}
 */
export function parseInstructions(source) {
  const instructions = []
  const lines = source.split(/\r?\n/)
  let buffer = ''
  let startLine = 0
  lines.forEach((raw, index) => {
    const trimmed = raw.trim()
    if (buffer === '' && (trimmed === '' || trimmed.startsWith('#'))) return
    if (buffer !== '' && trimmed.startsWith('#')) return
    if (buffer === '') startLine = index + 1
    if (trimmed.endsWith('\\')) {
      buffer += `${trimmed.slice(0, -1)} `
      return
    }
    const full = `${buffer}${trimmed}`.trim()
    buffer = ''
    if (full === '') return
    const match = /^(\S+)\s*(.*)$/.exec(full)
    instructions.push({ line: startLine, instruction: match[1].toUpperCase(), args: match[2] })
  })
  return instructions
}

/**
 * @param {string} args the arguments of a `FROM` instruction
 * @returns {{ image: string, stage: string | null }}
 */
export function parseFrom(args) {
  const parts = args.split(/\s+/).filter((part) => !part.startsWith('--'))
  const asIndex = parts.findIndex((part) => part.toUpperCase() === 'AS')
  return { image: parts[0] ?? '', stage: asIndex >= 0 ? (parts[asIndex + 1] ?? '').toLowerCase() : null }
}

/** @param {string} user the argument of a `USER` instruction */
export function isRootUser(user) {
  const name = user.trim().split(':')[0]
  return name === '' || name === 'root' || name === '0'
}

/**
 * @param {string} file a label for messages (the relative path)
 * @param {string} source the Dockerfile text
 * @returns {string[]} the problems found
 */
export function checkDockerfile(file, source) {
  const errors = []
  const stages = new Set()
  let finalStageUser = null
  let finalStageLine = 0
  let workdir = '/'
  /** @type {{ line: number, instruction: string, destination: string }[]} */
  let unmodedCopies = []
  const reportUnmodedCopies = () => {
    if (finalStageUser === null || isRootUser(finalStageUser)) return
    for (const copy of unmodedCopies) {
      errors.push(
        `${file}:${String(copy.line)}: ${copy.instruction} to "${copy.destination}" keeps the checkout's file mode, but the stage runs as USER ${finalStageUser.trim()}; add --chmod=/--chown= or a RUN chmod -R a+rX on it before USER`,
      )
    }
  }
  for (const { line, instruction, args } of parseInstructions(source)) {
    if (instruction === 'FROM') {
      reportUnmodedCopies()
      workdir = '/'
      unmodedCopies = []
      const { image, stage } = parseFrom(args)
      const isStageOrScratch = image.toLowerCase() === 'scratch' || stages.has(image.toLowerCase())
      if (!isStageOrScratch && !DIGEST_PATTERN.test(image)) {
        errors.push(`${file}:${String(line)}: base image "${image}" is not pinned by digest (use <image>:<tag>@sha256:<digest>)`)
      }
      if (stage) stages.add(stage)
      finalStageUser = null
      finalStageLine = line
    } else if (instruction === 'USER') {
      finalStageUser = args
    } else if (instruction === 'WORKDIR') {
      workdir = resolveImagePath(workdir, args.trim())
    } else if (instruction === 'COPY' || instruction === 'ADD') {
      const { hasMode, destination } = copyTarget(args)
      if (!hasMode) unmodedCopies.push({ line, instruction, destination: resolveImagePath(workdir, destination) })
    } else if (instruction === 'ARG') {
      for (const name of secretArgNames(args)) {
        errors.push(`${file}:${String(line)}: build argument "${name}" looks like a secret; keep secrets out of the build and pass fetched sources with --build-context instead`)
      }
    } else if (instruction === 'RUN') {
      for (const type of runMountTypes(args)) {
        if (type !== 'cache') {
          errors.push(`${file}:${String(line)}: RUN --mount=type=${type} is not supported by Railway; only type=cache is allowed`)
        }
      }
      if (finalStageUser === null || isRootUser(finalStageUser)) {
        const fixes = permissionFixes(args, workdir)
        unmodedCopies = unmodedCopies.filter((copy) => !fixes.some((fix) => fixCovers(copy.destination, fix)))
      }
    }
  }
  const dropsTo = Object.hasOwn(ROOT_FINAL_STAGES, file) ? ROOT_FINAL_STAGES[file] : null
  if (finalStageLine !== 0 && dropsTo !== null && (finalStageUser === null || isRootUser(finalStageUser))) {
    finalStageUser = dropsTo
  }
  reportUnmodedCopies()
  if (finalStageLine === 0) {
    errors.push(`${file}: no FROM instruction`)
  } else if (finalStageUser === null) {
    errors.push(`${file}:${String(finalStageLine)}: the final stage sets no USER, so the image runs as root`)
  } else if (isRootUser(finalStageUser)) {
    errors.push(`${file}: the final stage runs as root (USER ${finalStageUser.trim()})`)
  }
  return errors
}

/**
 * @param {string} rootDir
 * @param {string[]} [files]
 * @returns {string[]}
 */
export function checkRepository(rootDir, files = DOCKERFILES) {
  return files.flatMap((file) => {
    const fullPath = path.join(rootDir, file)
    if (!fs.existsSync(fullPath)) return [`${file}: file not found`]
    return checkDockerfile(file, fs.readFileSync(fullPath, 'utf8'))
  })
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
  if (argv.includes('--write')) {
    for (const copy of writeBuildRootMirrors(rootDir)) log(`dockerfiles:check: wrote ${copy}`)
  }
  const errors = [...checkRepository(rootDir), ...checkBuildRoots(rootDir)]
  if (errors.length === 0) {
    log(`dockerfiles:check: ${String(DOCKERFILES.length)} Dockerfile(s) pinned by digest, final stages non-root, no secret build arguments, only cache mounts, copied files moded for the non-root user; ${String(Object.keys(BUILD_ROOTS).length)} build root(s) self-contained with current mirrors`)
    return 0
  }
  for (const message of errors) error(message)
  error(`dockerfiles:check: ${String(errors.length)} problem(s)`)
  return 1
}

/* node:coverage ignore next 3 */
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = runCli()
}
