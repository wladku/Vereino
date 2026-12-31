import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { SVG_TOKEN_RULE, scanPublicSvgs } from './vereino-svg-tokens.mjs'

export const UI_POLICY_PATTERN_SOURCES = Object.freeze({
  palette: String.raw`(?:^|\s)(?:[a-z-]+:)*(?:text|bg|border|ring)-(?:red|green|emerald|blue|amber|orange|yellow|rose|lime|cyan|teal|indigo|violet|purple|pink)-\d{2,3}(?:\/\d+)?\b`,
  arbitrary: String.raw`(?:^|\s)\S*\[[^\]]+\]`,
  darkMode: String.raw`(?:^|\s)dark:`,
})

export const DS_RULES = Object.freeze([
  {
    id: 'hardcoded-palette',
    description: 'Use semantic or status design tokens instead of palette shades.',
    pattern: UI_POLICY_PATTERN_SOURCES.palette,
    stringPolicy: true,
  },
  {
    id: 'arbitrary-tailwind',
    description: 'Use the design-system scale instead of arbitrary Tailwind values.',
    pattern: UI_POLICY_PATTERN_SOURCES.arbitrary,
    stringPolicy: true,
  },
  {
    id: 'manual-dark-override',
    description: 'Semantic and status tokens already provide their dark-mode values.',
    pattern: UI_POLICY_PATTERN_SOURCES.darkMode,
    stringPolicy: true,
  },
  {
    id: 'colour-named-status-token',
    description: 'Status tokens name a meaning (success, warning, error, info, neutral); the colour-named --status-pink-* is not in docs/ux-concept/tokens.md.',
    pattern: String.raw`\bstatus-pink-`,
    stringPolicy: true,
  },
  {
    // New app style (DD-VS05, #2162): yellow means only "waits for your decision or action", so its tokens stay in the
    // components that carry that meaning.
    id: 'awaiting-token-outside-decision',
    description: 'The --awaiting-* and --status-warning-* tokens belong only to DecisionCard, StatusTag and the Alert wrapper (Notice) of @vereino/ui.',
    pattern: String.raw`(?:(?:^|[\s:!])(?:bg|text|border|ring|fill|stroke|outline|divide|accent|decoration|shadow|from|via|to)-(?:awaiting|status-warning)(?![\w-]*_)|--(?:awaiting|status-warning)-)`,
    stringPolicy: true,
    allowedFiles: ['ui/src/member/decision-card.tsx', 'ui/src/status/status-tag.tsx', 'ui/src/status/notice.tsx'],
  },
  {
    id: 'inline-style',
    description: 'Use shared components and design tokens instead of inline style props.',
    pattern: String.raw`\bstyle\s*=`,
  },
  {
    id: 'alert-without-style',
    description: 'Give <Alert> an explicit style; an information notice is the Notice component from @vereino/ui (light info style, #492).',
    pattern: String.raw`<Alert\b`,
  },
  {
    id: 'raw-backend-table',
    description: 'Use the shared DataTable family in backend pages.',
    pattern: String.raw`<(?:table|thead|tbody|tfoot|tr|th|td)\b`,
    backendOnly: true,
  },
])

function collectSourceFiles(root) {
  const sourceRoot = path.join(root, 'src')
  if (!fs.existsSync(sourceRoot)) return []
  const files = []
  const visit = (directory) => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name === '.mercato') continue
      const absolutePath = path.join(directory, entry.name)
      if (entry.isDirectory()) visit(absolutePath)
      else if (
        entry.isFile()
        && /\.(?:ts|tsx)$/.test(entry.name)
        && !/\.(?:test|spec)\.(?:ts|tsx)$/.test(entry.name)
        && !absolutePath.split(path.sep).some((segment) => segment === '__tests__' || segment === '__integration__')
      ) files.push(absolutePath)
    }
  }
  visit(sourceRoot)
  return files.sort()
}

function lineAndColumn(source, offset) {
  const lines = source.slice(0, offset).split('\n')
  return { line: lines.length, column: lines.at(-1).length + 1 }
}

function collectSyntaxFacts(source) {
  const candidates = []
  const inlineStyleOffsets = []
  const rawTableTags = []
  const syntaxMask = [...source]
  let index = 0
  while (index < source.length) {
    if (source.startsWith('//', index)) {
      const end = source.indexOf('\n', index + 2)
      const stop = end === -1 ? source.length : end
      for (let cursor = index; cursor < stop; cursor += 1) syntaxMask[cursor] = ' '
      index = stop
      continue
    }
    if (source.startsWith('/*', index)) {
      const end = source.indexOf('*/', index + 2)
      const stop = end === -1 ? source.length : end + 2
      for (let cursor = index; cursor < stop; cursor += 1) {
        if (syntaxMask[cursor] !== '\n') syntaxMask[cursor] = ' '
      }
      index = stop
      continue
    }
    const quote = source[index]
    if (quote !== "'" && quote !== '"' && quote !== '`') {
      index += 1
      continue
    }
    const start = index
    index += 1
    let value = ''
    while (index < source.length) {
      if (source[index] === '\\') {
        value += source.slice(index, index + 2)
        syntaxMask[index] = ' '
        if (index + 1 < syntaxMask.length) syntaxMask[index + 1] = ' '
        index += 2
        continue
      }
      if (source[index] === quote) break
      value += source[index]
      if (syntaxMask[index] !== '\n') syntaxMask[index] = ' '
      index += 1
    }
    syntaxMask[start] = ' '
    if (index < source.length) syntaxMask[index] = ' '
    const literalValue = quote === '`' ? value.replace(/\$\{[\s\S]*?\}/g, (expression) => ' '.repeat(expression.length)) : value
    candidates.push({ value: literalValue, offset: start + 1 })
    index += 1
  }
  const syntax = syntaxMask.join('')
  for (const match of syntax.matchAll(/<[A-Za-z][^>]*>/g)) {
    const openingTag = match[0]
    const tag = /^<([A-Za-z][\w.-]*)/.exec(openingTag)?.[1]?.toLowerCase()
    if (tag && ['table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td'].includes(tag)) {
      rawTableTags.push({ tag, offset: match.index })
    }
    for (const styleMatch of openingTag.matchAll(/\bstyle\s*=/g)) {
      inlineStyleOffsets.push(match.index + styleMatch.index)
    }
  }
  // Vereino local patch (#492): `<Alert>` defaults to the heavy `light` look, so every Alert names its `style`. That
  // `style` is the Alert's look, not an inline CSS style, so it is no `inline-style` finding.
  const alertTags = findOpeningTags(syntax, 'Alert')
  const insideAlertTag = (offset) => alertTags.some((tag) => offset >= tag.offset && offset < tag.offset + tag.text.length)
  const alertsWithoutStyle = alertTags.filter((tag) => !/\sstyle\s*=/.test(tag.text)).map((tag) => tag.offset)
  return {
    candidates,
    inlineStyleOffsets: inlineStyleOffsets.filter((offset) => !insideAlertTag(offset)),
    rawTableTags,
    alertsWithoutStyle,
  }
}

// The JSX opening tags `<name …>` in source whose strings and comments are blanked: a `>` inside `{…}` (an arrow
// function, a comparison) does not close the tag.
export function findOpeningTags(syntax, name) {
  const tags = []
  for (const match of syntax.matchAll(new RegExp(`<${name}(?![\\w.-])`, 'g'))) {
    let depth = 0
    let cursor = match.index + match[0].length
    while (cursor < syntax.length && !(syntax[cursor] === '>' && depth === 0)) {
      if (syntax[cursor] === '{') depth += 1
      else if (syntax[cursor] === '}') depth -= 1
      cursor += 1
    }
    tags.push({ offset: match.index, text: syntax.slice(match.index, cursor + 1) })
  }
  return tags
}

function readIgnoreFile(root) {
  const ignorePath = path.join(root, '.ds-check-ignore')
  if (!fs.existsSync(ignorePath)) return { entries: [], errors: [] }
  try {
    const parsed = JSON.parse(fs.readFileSync(ignorePath, 'utf8'))
    if (!Array.isArray(parsed.entries)) {
      return { entries: [], errors: ['.ds-check-ignore must contain an entries array.'] }
    }
    const errors = []
    const entries = parsed.entries.map((entry, index) => {
      if (!entry || typeof entry.file !== 'string' || typeof entry.rule !== 'string' || typeof entry.match !== 'string' || entry.match.length === 0) {
        errors.push(`.ds-check-ignore entry ${index + 1} requires non-empty file, rule, and match strings.`)
      }
      if (typeof entry?.reason !== 'string' || entry.reason.trim().length === 0) {
        errors.push(`.ds-check-ignore entry ${index + 1} requires a non-empty reason.`)
      }
      return { ...entry, matched: false }
    })
    return { entries, errors }
  } catch (error) {
    return { entries: [], errors: [`.ds-check-ignore is invalid JSON: ${error.message}`] }
  }
}

function matchesIgnore(entry, finding) {
  return entry.file === finding.file
    && entry.rule === finding.rule
    && finding.match.includes(entry.match)
    && (typeof entry.line !== 'number' || entry.line === finding.line)
}

function isPolicyMatch(rule, match) {
  if (rule.id !== 'arbitrary-tailwind') return true
  const token = match.trim()
  // A Tailwind class token never contains whitespace and no arbitrary variant starts
  // with `[..`, so array spreads (`[...rows]`) and index signatures (`[key: string]`)
  // that the string scanner picks up from plain TypeScript are not policy matches.
  return /^(?:[a-z@][\w@/-]*:)*-?[a-z][\w/-]*-\[[^\]\s]+\]$/.test(token)
    || /^\[(?:[&@*]|\.(?!\.)|[a-z-]+:)[^\]\s]+\]/.test(token)
}

/** Whether a finding's file is one of the rule's allowed files (matched as a path suffix, so the scan root is free). */
export function isAllowedFile(rule, relativePath) {
  return (rule.allowedFiles ?? []).some((allowed) => relativePath === allowed || relativePath.endsWith(`/${allowed}`))
}

// New app style (DD-VS05, Q-VS03; #2162): the warning kind of `StatusTag` and `Alert` is the decision yellow, so it means
// only "waits for your decision or action". The warning-use inventory (`docs/ux-concept/warning-inventory.md`) keeps
// those signals and moved every other use to neutral or info; `.ds-warning-inventory.json` is its allow-list: per file,
// how many warning kinds (a string literal that is exactly `warning`) it may hold and which signal they show.
export const WARNING_KIND_RULE = Object.freeze({
  id: 'warning-kind-outside-inventory',
  description: 'A warning kind is yellow, "waits for your decision or action" (DD-VS05): use neutral, late or info, or add the signal to .ds-warning-inventory.json and docs/ux-concept/warning-inventory.md.',
  // The components that define the kind, and the notification types: a notification's `severity` is stored data the
  // platform's notification panel paints, not a Vereino status kind.
  allowedFiles: ['ui/src/member/decision-card.tsx', 'ui/src/status/status-tag.tsx', 'ui/src/status/notice.tsx'],
  excludedFile: /(?:^|\/)notifications\.ts$/,
})

export const WARNING_INVENTORY_FILE = '.ds-warning-inventory.json'

/** The allow-list of the warning-use inventory: `{ entries: [{ file, count, signal }] }`, one entry per file. */
export function readWarningInventory(root) {
  const inventoryPath = path.join(root, WARNING_INVENTORY_FILE)
  if (!fs.existsSync(inventoryPath)) return { entries: [], errors: [] }
  let parsed
  try {
    parsed = JSON.parse(fs.readFileSync(inventoryPath, 'utf8'))
  } catch (error) {
    return { entries: [], errors: [`${WARNING_INVENTORY_FILE} is invalid JSON: ${error.message}`] }
  }
  if (!Array.isArray(parsed?.entries)) {
    return { entries: [], errors: [`${WARNING_INVENTORY_FILE} must contain an entries array.`] }
  }
  const errors = []
  const seen = new Set()
  const entries = []
  parsed.entries.forEach((entry, index) => {
    const label = `${WARNING_INVENTORY_FILE} entry ${index + 1}`
    if (!entry || typeof entry.file !== 'string' || entry.file.length === 0) {
      errors.push(`${label} requires a non-empty file.`)
      return
    }
    if (!Number.isInteger(entry.count) || entry.count < 1) errors.push(`${label} (${entry.file}) requires a count of at least 1.`)
    if (typeof entry.signal !== 'string' || entry.signal.trim().length === 0) {
      errors.push(`${label} (${entry.file}) requires the signal it keeps yellow.`)
    }
    if (seen.has(entry.file)) errors.push(`${label} repeats ${entry.file}.`)
    seen.add(entry.file)
    entries.push(entry)
  })
  return { entries, errors }
}

/** Whether a file is outside the warning-kind check: a component that defines the kind, or a notification type list. */
export function isWarningKindExempt(relativePath) {
  return isAllowedFile(WARNING_KIND_RULE, relativePath) || WARNING_KIND_RULE.excludedFile.test(relativePath)
}

/** The packages `ds:check` scans beside the app: `@vereino/ui` (new app style phase 1, #2162). */
export const EXTRA_SOURCE_ROOTS = Object.freeze(['../ui'])

export function scanDesignSystem(root = process.cwd(), options = {}) {
  const normalizedRoot = path.resolve(root)
  const ignore = options.useIgnore === false ? { entries: [], errors: [] } : readIgnoreFile(normalizedRoot)
  const inventory = readWarningInventory(normalizedRoot)
  const allowedWarnings = new Map(inventory.entries.map((entry) => [entry.file, entry.count]))
  const warningCounts = new Map()
  const findings = []
  // The app's own `src/` and each extra package root's `src/`; files outside the app are named relative to the app
  // (`../ui/src/...`), so `.ds-check-ignore` lists them the same way.
  const sourceFiles = [
    ...collectSourceFiles(normalizedRoot),
    ...(options.extraRoots ?? []).flatMap((extra) => collectSourceFiles(path.resolve(normalizedRoot, extra))),
  ]

  const recordFinding = (source, relativePath, rule, match, position) => {
    const location = lineAndColumn(source, position)
    const finding = {
      file: relativePath,
      rule: rule.id,
      message: rule.description,
      match: match.trim(),
      ...location,
    }
    const ignoredBy = ignore.entries.find((entry) => !entry.matched && matchesIgnore(entry, finding))
    if (ignoredBy) ignoredBy.matched = true
    else findings.push(finding)
  }

  for (const absolutePath of sourceFiles) {
    const source = fs.readFileSync(absolutePath, 'utf8')
    const relativePath = path.relative(normalizedRoot, absolutePath).split(path.sep).join('/')
    const syntaxFacts = collectSyntaxFacts(source, relativePath)
    for (const candidate of syntaxFacts.candidates) {
      for (const rule of DS_RULES.filter((item) => item.stringPolicy)) {
        const pattern = new RegExp(rule.pattern, 'g')
        if (isAllowedFile(rule, relativePath)) continue
        for (const match of candidate.value.matchAll(pattern)) {
          if (!isPolicyMatch(rule, match[0])) continue
          recordFinding(source, relativePath, rule, match[0], candidate.offset + match.index)
        }
      }
      if (candidate.value === 'warning' && !isWarningKindExempt(relativePath)) {
        const count = (warningCounts.get(relativePath) ?? 0) + 1
        warningCounts.set(relativePath, count)
        if (count > (allowedWarnings.get(relativePath) ?? 0)) {
          recordFinding(source, relativePath, WARNING_KIND_RULE, 'warning', candidate.offset)
        }
      }
    }
    const inlineStyleRule = DS_RULES.find((candidate) => candidate.id === 'inline-style')
    for (const offset of syntaxFacts.inlineStyleOffsets) {
      recordFinding(source, relativePath, inlineStyleRule, 'style=', offset)
    }
    const alertRule = DS_RULES.find((candidate) => candidate.id === 'alert-without-style')
    for (const offset of syntaxFacts.alertsWithoutStyle) {
      recordFinding(source, relativePath, alertRule, '<Alert', offset)
    }
    if (/(?:^|\/)backend(?:\/|$)/.test(relativePath)) {
      const rawTableRule = DS_RULES.find((candidate) => candidate.id === 'raw-backend-table')
      for (const { tag, offset } of syntaxFacts.rawTableTags) {
        recordFinding(source, relativePath, rawTableRule, `<${tag}`, offset)
      }
    }
  }

  // Vereino local patch (#485): the SVGs in public/ use only design-token colours.
  const svgScan = scanPublicSvgs(normalizedRoot)
  for (const { file, source, match, offset } of svgScan.findings) {
    recordFinding(source, file, SVG_TOKEN_RULE, match, offset)
  }

  const staleIgnores = ignore.entries
    .filter((entry) => !entry.matched)
    .map((entry) => ({ file: entry.file, rule: entry.rule, match: entry.match, line: entry.line ?? null }))
  // An inventory entry above the file's real count is stale: the allow-list shrinks with every move.
  const staleInventory = inventory.entries
    .filter((entry) => (warningCounts.get(entry.file) ?? 0) < entry.count)
    .map((entry) => ({ file: entry.file, allowed: entry.count, found: warningCounts.get(entry.file) ?? 0 }))
  const errors = [...ignore.errors, ...inventory.errors]
  return {
    ok: findings.length === 0 && staleIgnores.length === 0 && staleInventory.length === 0 && errors.length === 0,
    filesScanned: sourceFiles.length + svgScan.filesScanned,
    findings,
    staleIgnores,
    staleInventory,
    errors,
  }
}

function runCli() {
  const json = process.argv.slice(2).includes('--json')
  const result = scanDesignSystem(process.cwd(), { extraRoots: EXTRA_SOURCE_ROOTS })
  if (json) {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`)
  } else if (result.ok) {
    process.stdout.write(`[ds:check] ${result.filesScanned} files passed.\n`)
  } else {
    for (const finding of result.findings) {
      process.stderr.write(`${finding.file}:${finding.line}:${finding.column} [${finding.rule}] ${finding.message}\n`)
    }
    for (const stale of result.staleIgnores) {
      process.stderr.write(`.ds-check-ignore [stale] ${stale.file} ${stale.rule}${stale.match ? ` ${stale.match}` : ''}\n`)
    }
    for (const stale of result.staleInventory) {
      process.stderr.write(`${WARNING_INVENTORY_FILE} [stale] ${stale.file} allows ${stale.allowed}, found ${stale.found}\n`)
    }
    for (const error of result.errors) process.stderr.write(`[ds:check] ${error}\n`)
  }
  process.exitCode = result.ok ? 0 : 1
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) runCli()
