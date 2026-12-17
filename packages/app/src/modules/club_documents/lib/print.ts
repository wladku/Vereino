// The printable pages (participation declarations spec *UI* → `/club/documents/confirmations/[id]/print`, REQ-PD08,
// REQ-PD14; #1697): the reference number of a confirmation (the first 8 hex characters of its id, upper case, grouped
// by four: `7F3A-91C2`), the birth year shown instead of a birth date, and the hash prefix shown on the page. Pure.

export function referenceNumber(confirmationId: string): string {
  const hex = confirmationId
    .replace(/[^0-9a-f]/gi, '')
    .slice(0, 8)
    .toUpperCase()
  return hex.length > 4 ? `${hex.slice(0, 4)}-${hex.slice(4)}` : hex
}

/** The year of a `YYYY-MM-DD` birth date, or null; never the full date. */
export function birthYear(birthDate: string | null | undefined): number | null {
  const match = birthDate ? /^(\d{4})-\d{2}-\d{2}/.exec(birthDate) : null
  return match ? Number(match[1]) : null
}

/** The hash as printed: its first and last 4 characters (`4be1…9c0d`). */
export function hashLabel(sha256: string): string {
  return sha256.length > 8 ? `${sha256.slice(0, 4)}…${sha256.slice(-4)}` : sha256
}
