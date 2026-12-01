// Fictional people of a pilot club (pilot club seed spec PL-REQ-05, *Fictional data*; #968): Polish first names and
// surnames from fixed lists, combined by a generator seeded from the club's slug, so the same slug always gives the same
// people and two pilots look different. Surnames are ones that do not change with gender (no `-ski`/`-ska` pairs), so a
// child and its guardian share one spelling. Pure.

export const GIRL_NAMES: readonly string[] = [
  'Zofia',
  'Hanna',
  'Julia',
  'Maja',
  'Lena',
  'Alicja',
  'Oliwia',
  'Pola',
  'Laura',
  'Amelia',
  'Antonina',
  'Nikola',
  'Emilia',
  'Marcelina',
  'Wiktoria',
  'Helena',
  'Iga',
  'Natalia',
  'Gabriela',
  'Liliana',
]
export const BOY_NAMES: readonly string[] = [
  'Antoni',
  'Jan',
  'Aleksander',
  'Franciszek',
  'Nikodem',
  'Szymon',
  'Filip',
  'Leon',
  'Ignacy',
  'Stanisław',
  'Wojciech',
  'Kacper',
  'Mikołaj',
  'Tymon',
  'Bartosz',
  'Igor',
  'Adam',
  'Oskar',
  'Michał',
  'Kuba',
]
export const ADULT_FEMALE_NAMES: readonly string[] = [
  'Agnieszka',
  'Katarzyna',
  'Monika',
  'Anna',
  'Magdalena',
  'Joanna',
  'Ewa',
  'Marta',
  'Karolina',
  'Beata',
]
export const ADULT_MALE_NAMES: readonly string[] = [
  'Tomasz',
  'Paweł',
  'Marcin',
  'Piotr',
  'Krzysztof',
  'Łukasz',
  'Grzegorz',
  'Robert',
  'Andrzej',
  'Rafał',
]
export const SURNAMES: readonly string[] = [
  'Nowak',
  'Wójcik',
  'Kaczmarek',
  'Mazur',
  'Krawczyk',
  'Zając',
  'Król',
  'Wieczorek',
  'Jaworek',
  'Pawlak',
  'Michalak',
  'Sikora',
  'Baran',
  'Duda',
  'Szewczyk',
  'Tomaszewicz',
  'Pietrzak',
  'Marciniak',
  'Kubiak',
  'Wróbel',
  'Dudek',
  'Stępień',
  'Adamczyk',
  'Kozieł',
  'Sobczak',
  'Kasprzak',
  'Bąk',
  'Chmiel',
  'Leśniak',
]

export type Rng = () => number

/** A 32-bit FNV-1a hash of `text`. */
export function hashText(text: string): number {
  let hash = 0x811c9dc5
  for (const char of text) {
    hash ^= char.codePointAt(0) as number
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash
}

/** A deterministic generator in [0, 1) seeded by `seed` (mulberry32). */
export function seededRng(seed: string): Rng {
  let state = hashText(seed)
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** An integer in [0, size) from `rng`. */
export function pickIndex(rng: Rng, size: number): number {
  return Math.floor(rng() * size)
}

/** One element of `list` from `rng`. */
export function pick<T>(rng: Rng, list: readonly T[]): T {
  return list[pickIndex(rng, list.length)]
}

export type FictionalName = { firstName: string; lastName: string; gender: 'female' | 'male' }

/** A first name of `list` not yet `taken` with `lastName`, starting at `offset`; null when all are taken. */
function freeFirstName(list: readonly string[], offset: number, lastName: string, taken: Set<string>): string | null {
  for (let step = 0; step < list.length; step += 1) {
    const firstName = list[(offset + step) % list.length]
    if (!taken.has(`${firstName} ${lastName}`)) return firstName
  }
  return null
}

/**
 * `count` children's names with no full name repeated (also against `taken`, which grows): alternating girls and boys
 * from a random start, each with a random surname. A repeat moves to the next first name of the list, and a surname whose
 * first names are all taken moves to the next surname.
 */
export function childNames(rng: Rng, count: number, taken: Set<string>): FictionalName[] {
  const names: FictionalName[] = []
  const girlFirst = rng() < 0.5
  for (let index = 0; index < count; index += 1) {
    const gender = (index % 2 === 0) === girlFirst ? 'female' : 'male'
    const list = gender === 'female' ? GIRL_NAMES : BOY_NAMES
    let surnameIndex = pickIndex(rng, SURNAMES.length)
    const offset = pickIndex(rng, list.length)
    let lastName = SURNAMES[surnameIndex]
    let firstName = freeFirstName(list, offset, lastName, taken)
    while (firstName === null) {
      surnameIndex = (surnameIndex + 1) % SURNAMES.length
      lastName = SURNAMES[surnameIndex]
      firstName = freeFirstName(list, offset, lastName, taken)
    }
    taken.add(`${firstName} ${lastName}`)
    names.push({ firstName, lastName, gender })
  }
  return names
}

/** A guardian of a child: an adult first name and the child's surname. */
export function guardianName(rng: Rng, child: FictionalName): FictionalName {
  const female = rng() < 0.6
  return {
    firstName: pick(rng, female ? ADULT_FEMALE_NAMES : ADULT_MALE_NAMES),
    lastName: child.lastName,
    gender: female ? 'female' : 'male',
  }
}
