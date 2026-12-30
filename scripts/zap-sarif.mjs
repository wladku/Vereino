#!/usr/bin/env node
// Turns the ZAP report of the weekly staging scan into SARIF for GitHub code scanning (docs/ops/security-scans.md).
//
//   node scripts/zap-sarif.mjs <zap.json> <out.sarif>
//
// ZAP's own SARIF points at https:// pages, which code scanning refuses, so every result points at the scan plan and
// names the pages in its text. The repository and its workflow logs are public: this script prints counts only, the
// findings are readable only in code scanning, by people with write access. Query strings are cut off, because they can
// carry a token. Informational alerts and ZAP's own false positives are left out.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const PLAN_FILE = '.github/zap/staging-baseline.yaml'
/** How many pages a finding names. */
export const EXAMPLES = 5
/** ZAP risk code → SARIF level and the score code scanning derives the severity from. */
export const RISKS = {
  1: { name: 'low', level: 'note', score: '3.0' },
  2: { name: 'medium', level: 'warning', score: '5.0' },
  3: { name: 'high', level: 'error', score: '8.0' },
}

/** ZAP descriptions are HTML paragraphs; code scanning shows plain text. */
export const plainText = (html = '') =>
  html
    .replace(/<\/p>\s*<p>/g, ' ')
    .replace(/<\/?p>/g, '')
    .trim()

/** One result per ZAP alert and site. Throws when the report covers no site: an unreachable staging is not a clean one. */
export function toSarif(report) {
  const sites = report.site ?? []
  if (sites.length === 0) throw new Error('The ZAP report covers no site: was staging reachable?')
  const rules = new Map()
  const results = []
  for (const site of sites) {
    for (const alert of site.alerts) {
      const risk = RISKS[alert.riskcode]
      if (!risk || alert.confidence === '0') continue
      const ruleId = `zap/${alert.alertRef}`
      const pages = [...new Set(alert.instances.map(({ uri }) => uri.split(/[?#]/)[0]))]
      rules.set(ruleId, {
        id: ruleId,
        name: alert.name,
        shortDescription: { text: alert.name },
        fullDescription: { text: plainText(alert.desc) || alert.name },
        help: { text: plainText(alert.solution) || alert.name },
        properties: { tags: ['security', 'zap'], 'security-severity': risk.score },
      })
      results.push({
        ruleId,
        level: risk.level,
        message: { text: `${alert.name} on ${site['@name']}. Pages: ${pages.slice(0, EXAMPLES).join(', ')}` },
        locations: [{ physicalLocation: { artifactLocation: { uri: PLAN_FILE }, region: { startLine: 1 } } }],
        partialFingerprints: { zapAlert: `${alert.alertRef}:${site['@name']}` },
      })
    }
  }
  return {
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    version: '2.1.0',
    runs: [
      {
        tool: { driver: { name: 'ZAP', informationUri: 'https://www.zaproxy.org', rules: [...rules.values()] } },
        results,
      },
    ],
  }
}

/** Counts per severity, the only thing the public log shows. */
export function summary(sarif) {
  const { results } = sarif.runs[0]
  const count = ({ name, level }) => `${name}: ${String(results.filter((result) => result.level === level).length)}`
  return `ZAP findings — ${Object.values(RISKS).reverse().map(count).join(', ')}. Details: code scanning.`
}

export function main([input, output], log = console.log) {
  if (!input || !output) throw new Error('Usage: node scripts/zap-sarif.mjs <zap.json> <out.sarif>')
  const sarif = toSarif(JSON.parse(fs.readFileSync(input, 'utf8')))
  fs.writeFileSync(output, JSON.stringify(sarif, null, 2))
  log(summary(sarif))
}

/* node:coverage ignore next 3 */
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2))
}
