// TEST-G06 (unit part, foundation II P-23, DD-G08): the member calendar list over `CalendarDay[]`.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { CalendarList } from '../member/calendar-list.tsx'
import { formatDayHeading, sectionMarkerColors } from '../member/calendar-format.ts'

const h = React.createElement
const labels = { empty: 'No classes in this period', done: 'Done', cancelled: 'Cancelled' }
const Link = (props) => h('a', { href: props.href, className: props.className }, props.children)

const item = (overrides = {}) => ({
  id: 'occ-1',
  title: 'Training',
  startsAt: new Date('2026-11-03T16:00:00Z'),
  endsAt: new Date('2026-11-03T17:30:00Z'),
  status: 'planned',
  ...overrides,
})
const days = (...items) => [{ date: '2026-11-03', items }]
const render = (props) =>
  renderToStaticMarkup(h(CalendarList, { locale: 'en-GB', timeZone: 'Europe/Warsaw', labels, ...props }))

/** Depth-first search of a React element tree for the elements a predicate accepts. */
function findElements(node, predicate, found = []) {
  if (Array.isArray(node)) {
    for (const child of node) findElements(child, predicate, found)
    return found
  }
  if (!React.isValidElement(node)) return found
  if (predicate(node)) found.push(node)
  return findElements(node.props.children, predicate, found)
}

test('renders the empty state when there are no days', () => {
  assert.equal(
    render({ days: [] }),
    '<p class="text-muted-foreground refresh:bg-card refresh:rounded-card refresh:border refresh:p-6 refresh:text-center text-sm" data-testid="calendar-empty">No classes in this period</p>',
  )
})

test('renders the empty action under the empty message when one is given', () => {
  assert.equal(
    render({ days: [], emptyAction: h('button', { type: 'button' }, 'Next week') }),
    '<div class="refresh:bg-card refresh:rounded-card refresh:border refresh:p-6 flex flex-col items-start gap-3"><p class="text-muted-foreground text-sm" data-testid="calendar-empty">No classes in this period</p><button type="button">Next week</button></div>',
  )
})

test('renders one section per day with the heading, the time range in the club zone and a plain title', () => {
  const html = render({ days: days(item()) })
  assert.match(
    html,
    /^<div class="refresh:gap-9 flex flex-col gap-6"><section class="flex flex-col gap-2" data-testid="calendar-day" data-date="2026-11-03">/,
  )
  assert.match(
    html,
    new RegExp(
      `<h2 class="refresh:text-lg refresh:font-extrabold text-sm font-semibold">${formatDayHeading('2026-11-03', 'en-GB')}</h2>`,
    ),
  )
  assert.match(
    html,
    /<li class="bg-card refresh:rounded-card flex flex-col gap-2 rounded-lg border p-4" data-testid="calendar-item" data-item-id="occ-1">/,
  )
  assert.match(
    html,
    /<time dateTime="2026-11-03T16:00:00.000Z" class="refresh:font-heading refresh:font-extrabold">17:00–18:30<\/time>/,
  )
  assert.match(html, /<p class="font-semibold">Training<\/p>/)
  // A planned item shows no status badge and none of the optional lines.
  assert.doesNotMatch(html, /Done|Cancelled|line-through|data-action-id/)
})

test('appends the extra class to the list wrapper', () => {
  assert.match(
    render({ days: days(item()), className: 'mt-4' }),
    /^<div class="refresh:gap-9 flex flex-col gap-6 mt-4">/,
  )
})

test('renders subtitle, group, place with its address and the badges as muted lines and StatusBadges', () => {
  const html = render({
    days: days(
      item({
        subtitle: 'Jaś',
        group: 'Żaki',
        place: 'Boisko',
        placeAddress: 'ul. Sportowa 1',
        badges: [{ id: 'declared', label: 'Present', tone: 'success' }],
      }),
    ),
  })
  assert.match(html, /<p class="text-muted-foreground text-sm">Jaś<\/p>/)
  assert.match(html, /<p class="text-muted-foreground text-sm">Żaki<\/p>/)
  assert.match(html, /<p class="text-muted-foreground text-sm">Boisko<span class="block">ul. Sportowa 1<\/span><\/p>/)
  assert.match(
    html,
    /<div class="flex flex-wrap gap-2"><div data-slot="badge" data-variant="success"[^>]*data-status-tag="success"><span data-slot="badge-leading-icon" aria-hidden="true"[^>]*><svg[^>]*lucide-circle-check.*?<\/svg><\/span>Present<\/div><\/div>/,
  )
  // A place without an address renders the name alone.
  assert.match(
    render({ days: days(item({ place: 'Boisko' })) }),
    /<p class="text-muted-foreground text-sm">Boisko<\/p>/,
  )
})

test('a done item is muted with a "Done" badge; a cancelled one is struck through with a "Cancelled" badge', () => {
  const done = render({ days: days(item({ status: 'done' })) })
  assert.match(
    done,
    /<time dateTime="2026-11-03T16:00:00.000Z" class="text-muted-foreground refresh:font-heading refresh:font-extrabold">/,
  )
  assert.match(
    done,
    /<div data-slot="badge" data-variant="success"[^>]*data-status-tag="success">.*?lucide-circle-check.*?<\/span>Done<\/div>/,
  )
  assert.match(done, /<p class="font-semibold text-muted-foreground">Training<\/p>/)
  const cancelled = render({ days: days(item({ status: 'cancelled' })) })
  assert.match(
    cancelled,
    /<div data-slot="badge" data-variant="error"[^>]*data-status-tag="canceled">.*?lucide-circle-x.*?<\/span>Cancelled<\/div>/,
  )
  assert.match(cancelled, /<p class="font-semibold line-through">Training<\/p>/)
})

test('the title is a link only when both the link component and the href are given', () => {
  const linked = render({ days: days(item({ href: '/club/sessions/occ-1' })), Link })
  assert.match(
    linked,
    /<a href="\/club\/sessions\/occ-1" class="font-semibold focus-visible:focus-indicator flex min-h-11 items-center rounded-sm outline-none">Training<\/a>/,
  )
  assert.match(render({ days: days(item({ href: '/club/sessions/occ-1' })) }), /<p class="font-semibold">Training<\/p>/)
  assert.match(render({ days: days(item()), Link }), /<p class="font-semibold">Training<\/p>/)
})

test('actions render as small buttons with the variant of their tone, disabled when told or while the item is busy', () => {
  const actions = [
    { id: 'present', label: 'I will come', tone: 'primary' },
    { id: 'absent', label: 'Report absence', tone: 'destructive' },
    { id: 'details', label: 'Details' },
    { id: 'closed', label: 'Closed', disabled: true },
  ]
  const html = render({ days: days(item({ actions })) })
  assert.match(
    html,
    /<button[^>]*class="[^"]*bg-primary [^"]*min-h-11[^"]*"[^>]*data-action-id="present">I will come<\/button>/,
  )
  assert.match(
    html,
    /<button[^>]*class="[^"]*border-destructive[^"]*"[^>]*data-action-id="absent">Report absence<\/button>/,
  )
  assert.match(html, /<button[^>]*class="[^"]*border bg-control[^"]*"[^>]*data-action-id="details">Details<\/button>/)
  assert.match(html, /<button[^>]*disabled=""[^>]*data-action-id="closed">Closed<\/button>/)
  assert.equal((html.match(/disabled=""/g) ?? []).length, 1)
  const busy = render({ days: days(item({ actions })), busyItemId: 'occ-1' })
  assert.equal((busy.match(/disabled=""/g) ?? []).length, 4)
  const otherBusy = render({ days: days(item({ actions })), busyItemId: 'occ-2' })
  assert.equal((otherBusy.match(/disabled=""/g) ?? []).length, 1)
})

test('clicking an action calls onAction with the item and action ids, and does nothing without a handler', () => {
  const calls = []
  const props = {
    days: days(item({ actions: [{ id: 'absent', label: 'Report absence' }] })),
    locale: 'pl',
    timeZone: 'Europe/Warsaw',
    labels,
  }
  // The components use no hooks, so their trees can be built by calling them like functions.
  const itemElements = findElements(CalendarList(props), (node) => typeof node.type === 'function')
  assert.equal(itemElements.length, 1)
  const buttons = (listProps) =>
    findElements(
      itemElements[0].type({ ...itemElements[0].props, ...listProps }),
      (node) => node.props['data-action-id'] === 'absent',
    )
  const [button] = buttons({ onAction: (itemId, actionId) => calls.push([itemId, actionId]) })
  button.props.onClick()
  assert.deepEqual(calls, [['occ-1', 'absent']])
  const [silent] = buttons({ onAction: undefined })
  assert.doesNotThrow(() => silent.props.onClick())
})

const academy = { id: 'section-academy', label: 'Akademia piłkarska' }
const pool = { id: 'section-pool', label: 'Basen' }

test('the legend lists each section present once, with the colour its cards carry and its name', () => {
  const html = render({
    days: [
      { date: '2026-11-03', items: [item({ section: pool }), item({ id: 'occ-2', section: academy })] },
      { date: '2026-11-05', items: [item({ id: 'occ-3', section: pool }), item({ id: 'occ-4' })] },
    ],
    labels: { ...labels, sections: 'Sections' },
  })
  const colors = sectionMarkerColors([academy.id, pool.id])
  assert.match(
    html,
    /^<div class="refresh:gap-9 flex flex-col gap-6"><ul aria-label="Sections" class="flex flex-wrap gap-x-4 gap-y-2" data-testid="calendar-legend">/,
  )
  const legend = [
    ...html.matchAll(
      /data-testid="calendar-legend-section" data-section-id="([^"]+)">.*?data-color="([a-z-]+)".*?<\/span><\/span>([^<]+)<\/span><\/li>/g,
    ),
  ]
  assert.deepEqual(
    legend.map((match) => [match[1], match[2], match[3]]),
    [
      [academy.id, colors.get(academy.id), academy.label],
      [pool.id, colors.get(pool.id), pool.label],
    ],
  )
  const markers = [
    ...html.matchAll(
      /data-testid="calendar-item-section" data-section-id="([^"]+)">.*?data-color="([a-z-]+)".*?<\/span><\/span>([^<]+)<\/p>/g,
    ),
  ]
  assert.deepEqual(
    markers.map((match) => [match[1], match[2], match[3]]),
    [
      [pool.id, colors.get(pool.id), pool.label],
      [academy.id, colors.get(academy.id), academy.label],
      [pool.id, colors.get(pool.id), pool.label],
    ],
  )
  // The dot is decorative: the name next to it carries the meaning.
  assert.match(html, /<span data-slot="chart-legend-dot"[^>]*aria-hidden="true"/)
})

test('no legend renders without its label or without sections, but the cards keep their markers', () => {
  const withoutLabel = render({ days: days(item({ section: pool })) })
  assert.doesNotMatch(withoutLabel, /calendar-legend/)
  assert.match(withoutLabel, /data-testid="calendar-item-section"/)
  const withoutSections = render({ days: days(item()), labels: { ...labels, sections: 'Sections' } })
  assert.doesNotMatch(withoutSections, /calendar-legend|calendar-item-section/)
})

test('the coach line carries the coach label when one is given, the name alone otherwise', () => {
  assert.match(
    render({ days: days(item({ coach: 'Marek Trener' })), labels: { ...labels, coach: 'Coach' } }),
    /<p class="text-muted-foreground text-sm" data-testid="calendar-item-coach">Coach: Marek Trener<\/p>/,
  )
  assert.match(
    render({ days: days(item({ coach: 'Marek Trener' })) }),
    /<p class="text-muted-foreground text-sm" data-testid="calendar-item-coach">Marek Trener<\/p>/,
  )
  assert.doesNotMatch(render({ days: days(item({ coach: null })) }), /calendar-item-coach/)
})

test('renders the gathering time before the time range, with its label (club spec DD-43)', () => {
  const gatheringAt = new Date('2026-11-03T15:15:00Z')
  const html = render({ days: days(item({ gatheringAt })), labels: { ...labels, gathering: 'Gathering' } })
  assert.match(
    html,
    /<time dateTime="2026-11-03T15:15:00.000Z" class="font-semibold" data-testid="calendar-item-gathering">Gathering 16:15<\/time><time dateTime="2026-11-03T16:00:00.000Z" class="refresh:font-heading refresh:font-extrabold">17:00–18:30<\/time>/,
  )
  // Without a label the time stands alone; a done item mutes it like the range.
  assert.match(
    render({ days: days(item({ gatheringAt, status: 'done' })) }),
    /<time dateTime="2026-11-03T15:15:00.000Z" class="text-muted-foreground font-semibold" data-testid="calendar-item-gathering">16:15<\/time>/,
  )
})

test('renders nothing for an item without a gathering time (no placeholder)', () => {
  assert.doesNotMatch(
    render({ days: days(item({ gatheringAt: null })), labels: { ...labels, gathering: 'Gathering' } }),
    /calendar-item-gathering|Gathering/,
  )
})

test('renders the notes of an item in order, a warning one in bold (REQ-A07)', () => {
  const html = render({
    days: days(
      item({
        notes: [
          { id: 'deadline', text: 'Confirm by Thu 13.11, 12:00' },
          { id: 'hint', text: 'Write to the coach.', tone: 'warning' },
        ],
      }),
    ),
  })
  assert.match(
    html,
    /<p class="text-sm" data-testid="calendar-item-note-deadline">Confirm by Thu 13.11, 12:00<\/p><p class="text-sm font-semibold" data-testid="calendar-item-note-hint">Write to the coach.<\/p>/,
  )
  assert.doesNotMatch(render({ days: days(item()) }), /calendar-item-note/)
})

test('renders the map link of a place only when the item has one and the label is given (REQ-A13)', () => {
  const withMap = item({ place: 'Stadion', placeAddress: 'ul. Sportowa 1', placeHref: 'https://osm.example/?q=x' })
  const html = render({ days: days(withMap), labels: { ...labels, map: 'map' } })
  assert.match(
    html,
    /<a href="https:\/\/osm.example\/\?q=x" target="_blank" rel="noopener noreferrer" class="[^"]*" data-testid="calendar-item-map">map<\/a>/,
  )
  assert.doesNotMatch(render({ days: days(withMap) }), /calendar-item-map/)
  assert.doesNotMatch(
    render({ days: days(item({ place: 'Hall' })), labels: { ...labels, map: 'map' } }),
    /calendar-item-map/,
  )
})

test('renders the secondary links of an item through the link component', () => {
  const linked = item({
    links: [{ id: 'attendance', label: 'Attendance list', href: '/club/occurrences/occ-1/attendance' }],
  })
  const html = render({ days: days(linked), Link })
  assert.match(html, /<a href="\/club\/occurrences\/occ-1\/attendance" class="[^"]*">Attendance list<\/a>/)
  assert.doesNotMatch(render({ days: days(linked) }), /Attendance list/)
  assert.doesNotMatch(render({ days: days(item()), Link }), /Attendance list/)
})

test('renders what an item is a part of under its title, linked only when it has a page (club events REQ-T03)', () => {
  const linked = render({
    days: days(item({ partOf: { label: 'PRZYKŁAD CUP 2026', href: '/p/przyklad/events/cup' } })),
  })
  assert.match(
    linked,
    /<p class="text-sm font-medium" data-testid="calendar-item-part-of"><a href="\/p\/przyklad\/events\/cup" class="[^"]*">PRZYKŁAD CUP 2026<\/a><\/p>/,
  )
  assert.equal(
    render({ days: days(item({ partOf: { label: 'PRZYKŁAD CUP 2026', href: null } })) }).includes(
      '<p class="text-sm font-medium" data-testid="calendar-item-part-of">PRZYKŁAD CUP 2026</p>',
    ),
    true,
  )
  assert.doesNotMatch(render({ days: days(item()) }), /calendar-item-part-of/)
})

test('renders the extra content of a card under its badges, and nothing when it returns null (#923)', () => {
  const html = render({
    days: days(item({ badges: [{ id: 'b', label: 'Badge', tone: 'neutral' }] }), item({ id: 'occ-2' })),
    renderItemExtra: (shown) => (shown.id === 'occ-1' ? h('span', { 'data-testid': 'extra' }, 'Extra') : null),
  })
  assert.match(html, /Badge<\/div><\/div><span data-testid="extra">Extra<\/span><\/li>/)
  assert.equal(html.match(/data-testid="extra"/g).length, 1)
})

test('renders the persons an item concerns as markers in the new look only, the subtitle in the old look only', () => {
  const marker = (personsFor) =>
    render({
      days: days(item({ subtitle: 'Jaś, Ola' })),
      renderItemPersons: personsFor,
    })
  const html = marker(() => h('span', null, 'J Jaś'))
  assert.match(html, /<p class="text-muted-foreground refresh:hidden text-sm">Jaś, Ola<\/p>/)
  assert.match(html, /<div class="refresh:flex hidden" data-testid="calendar-item-persons"><span>J Jaś<\/span><\/div>/)
  // A module that returns null for an item keeps the plain subtitle in both looks.
  const none = marker(() => null)
  assert.match(none, /<p class="text-muted-foreground text-sm">Jaś, Ola<\/p>/)
  assert.doesNotMatch(none, /calendar-item-persons/)
})
