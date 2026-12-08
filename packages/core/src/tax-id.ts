// Polish tax id (NIP) — a renter's billing details (season rentals spec REQ-SR06, #1244): ten digits, typed with or
// without spaces or dashes and an optional `PL` prefix, stored as the ten digits. The tenth digit is the checksum: the
// first nine weighted 6, 5, 7, 2, 3, 4, 5, 6, 7, summed, modulo 11 (a remainder of 10 is never valid). Pure.

const NIP_PATTERN = /^\d{10}$/
const NIP_WEIGHTS = [6, 5, 7, 2, 3, 4, 5, 6, 7]

/** The ten digits of a valid NIP, or null when `value` is not one (spaces, dashes and a leading `PL` are ignored). */
export function normalizePolishTaxId(value: string): string | null {
  const compact = value.replace(/[\s-]+/g, '').replace(/^PL/i, '')
  if (!NIP_PATTERN.test(compact)) return null
  const sum = NIP_WEIGHTS.reduce((total, weight, index) => total + weight * Number(compact.charAt(index)), 0)
  return sum % 11 === Number(compact.charAt(9)) ? compact : null
}
