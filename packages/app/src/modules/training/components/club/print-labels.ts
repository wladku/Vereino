// The `training.print.sheet.*` texts of both outline languages, read on the server from the catalogs: a Polish outline
// prints in Polish whatever the reader's language (training outlines spec M-O7; the single-outline print page and the
// inspection pack's print page, #2026).
import { loadDictionary } from '@open-mercato/shared/lib/i18n/server'
import type { PrintLabels } from './OutlinePrintPage'

const PREFIX = 'training.print.sheet.'

export async function printLabels(): Promise<PrintLabels> {
  const pick = async (locale: 'pl' | 'en') => {
    const dict = await loadDictionary(locale)
    return Object.fromEntries(
      Object.entries(dict)
        .filter(([key]) => key.startsWith(PREFIX))
        .map(([key, value]) => [key.slice(PREFIX.length), value]),
    )
  }
  const [pl, en] = await Promise.all([pick('pl'), pick('en')])
  return { pl, en }
}
