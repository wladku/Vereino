// The member shell (foundation II P-23; README 3.1; E06-S19 #101): the brand and header switchers, the body, and the
// bottom bar with `aria-current` on the current tab, More (Profile, admin panel, Sign out) and 48 px targets.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemberShell } from '../member/member-shell.tsx'
import { MEMBER_SHELL_LABEL_KEYS, memberNav } from '../member/member-nav.ts'

const h = React.createElement
const Link = (props) =>
  h('a', { href: props.href, className: props.className, 'aria-current': props['aria-current'] }, props.children)

const labels = Object.fromEntries(MEMBER_SHELL_LABEL_KEYS.map((key) => [key, key]))
Object.assign(labels, {
  nav: 'Member area',
  today: 'Today',
  calendar: 'Calendar',
  messages: 'Messages',
  more: 'More',
  profile: 'Profile',
  backend: 'Admin panel',
  signOut: 'Sign out',
  context: 'Acting as',
  contextMember: 'Guardian or member',
  contextCoach: 'Coach',
  ward: 'Showing',
  allWards: 'Everyone',
  me: 'Me',
  payments: 'Payments',
  facilities: 'Facilities',
})

const render = (props) =>
  renderToStaticMarkup(
    h(
      MemberShell,
      {
        brand: { name: 'KS Avocado' },
        nav: memberNav({ pathname: '/club', contexts: ['self'], labels, features: [] }),
        navLabel: 'Member area',
        signOutLabel: 'Sign out',
        Link,
        ...props,
      },
      h('p', null, 'body'),
    ),
  )

test('renders the brand, the body above the bar and the bar with the current tab marked', () => {
  const html = render({})
  assert.match(html, /^<div class="bg-background text-foreground min-h-svh"><header class="bg-card border-b">/)
  // The header bar in the club's colour (#486); without one the tokens keep the theme's primary pair. The new look's
  // drawing and shield (#2162) are hidden outside `html.vr`; `club-header.test.mjs` covers the header itself.
  assert.match(
    html,
    /<header class="bg-card border-b"><div class="bg-club-accent text-club-accent-foreground refresh:overflow-hidden relative" data-testid="club-header-bar">/,
  )
  assert.match(html, /data-testid="club-name"><span>KS Avocado<\/span><\/p><\/div><\/div>/)
  assert.doesNotMatch(html, /club-switchers/)
  assert.match(html, /<main class="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-6 pb-28"><p>body<\/p><\/main>/)
  assert.match(
    html,
    /<nav aria-label="Member area" class="bg-card refresh:shadow-md fixed inset-x-0 bottom-0 z-40 border-t[^"]*" data-testid="club-bottom-bar">/,
  )
  assert.match(
    html,
    /<a href="\/club" class="[^"]*min-h-14 min-w-12[^"]*text-primary font-semibold refresh:text-foreground refresh:font-bold" aria-current="page"><span aria-hidden="true" class="bg-club-indicator refresh:block absolute inset-x-3 top-0 hidden h-1 rounded-b-sm" data-testid="club-tab-indicator"><\/span><svg[^>]*aria-hidden="true"[^>]*>.*?<\/svg><span>Today<\/span><\/a>/,
  )
  assert.match(html, /<a href="\/club\/calendar" class="[^"]*text-muted-foreground hover:text-foreground"><svg/)
  // Only the current tab carries the new look's indicator.
  assert.equal((html.match(/club-tab-indicator/g) ?? []).length, 1)
  assert.match(html, /<a href="\/club\/messages" class="[^"]*text-muted-foreground/)
  assert.doesNotMatch(html, /club-logo/)
})

test('the header action sits after the club name, outside it (the club switcher, #1139)', () => {
  const html = render({ headerAction: h('button', { type: 'button' }, 'Switch club') })
  assert.match(html, /<span>KS Avocado<\/span><\/p><button type="button">Switch club<\/button><\/div>/)
})

test('More is a disclosure with Profile and Sign out posting to the auth logout route', () => {
  const html = render({})
  assert.match(
    html,
    /<details class="relative flex flex-1" data-testid="club-more"><summary class="[^"]*text-muted-foreground[^"]*"><svg/,
  )
  assert.match(html, /<span>More<\/span><\/summary>/)
  assert.match(html, /<a href="\/club\/profile" class="hover:bg-accent[^"]*min-h-12[^"]*">Profile<\/a>/)
  assert.doesNotMatch(html, /Admin panel/)
  assert.match(
    html,
    /<form action="\/api\/auth\/logout" method="post"><button type="submit" class="[^"]*min-h-12[^"]*" data-testid="club-sign-out"><svg[^>]*>.*?<\/svg><span>Sign out<\/span><\/button><\/form>/,
  )
})

test("More starts with the guardian's children and their markers, as text, in the new look only (#2163)", () => {
  const html = render({
    people: {
      label: 'Your children',
      wards: [
        { personId: 'w-1', firstName: 'Jan', lastName: 'Nowak' },
        { personId: 'w-2', firstName: 'Ola', lastName: 'Nowak' },
      ],
    },
  })
  // Hidden outside `html.vr`, before the first entry, with the heading naming the list.
  assert.match(
    html,
    /<div class="refresh:flex hidden flex-col gap-1 border-b pb-1" data-testid="club-more-people"><p id="([^"]+)"[^>]*>Your children<\/p><ul aria-labelledby="\1"/,
  )
  assert.match(html, /data-testid="club-more-people">.*<\/div><a href="\/club\/profile"/)
  // One marker per child, in the profile's ward order, each with the name; no extra link.
  assert.match(html, /data-person-marker="1">J<\/span><span class="min-w-0 break-words">Jan Nowak<\/span>/)
  assert.match(html, /data-person-marker="2">O<\/span><span class="min-w-0 break-words">Ola Nowak<\/span>/)
  assert.equal(html.match(/<a /g)?.length, render({}).match(/<a /g)?.length)
})

test('More shows no children list without wards', () => {
  assert.doesNotMatch(render({ people: { label: 'Your children', wards: [] } }), /club-more-people/)
  assert.doesNotMatch(render({ people: null }), /club-more-people/)
})

test('marks More and Profile current on the profile and offers the admin panel to staff', () => {
  const html = render({
    nav: memberNav({ pathname: '/club/profile', contexts: ['self', 'coordinator'], labels, features: [] }),
  })
  assert.match(
    html,
    /<summary class="[^"]*text-primary font-semibold refresh:text-foreground refresh:font-bold" aria-current="page"><span aria-hidden="true" class="bg-club-indicator/,
  )
  assert.match(html, /<a href="\/club\/profile" class="[^"]*font-semibold" aria-current="page">Profile<\/a>/)
  assert.match(html, /<a href="\/backend" class="hover:bg-accent[^"]*">Admin panel<\/a>/)
})

test('renders the fourth tab the grants call for', () => {
  const nav = memberNav({ pathname: '/club/payments', contexts: [], labels, paymentsVisible: true, features: [] })
  const html = render({ nav })
  assert.match(
    html,
    /<a href="\/club\/payments" class="[^"]*text-primary font-semibold refresh:text-foreground refresh:font-bold" aria-current="page"><span [^>]*data-testid="club-tab-indicator"><\/span><svg[^>]*><.*?<\/svg><span>Payments<\/span><\/a>/,
  )
  const facilities = render({
    nav: memberNav({ pathname: '/club', contexts: [], labels, features: ['facilities.view'] }),
  })
  assert.match(
    facilities,
    /<a href="\/club\/places" class="[^"]*text-muted-foreground[^"]*"><svg[^>]*><.*?<\/svg><span>Facilities<\/span><\/a>/,
  )
})

test('renders the header switchers with a visible label tied to each select', () => {
  const html = render({
    switchers: [
      {
        id: 'context',
        label: 'Acting as',
        value: 'member',
        options: [
          { value: 'member', label: 'Guardian or member' },
          { value: 'coach', label: 'Coach' },
        ],
        onChange: () => undefined,
      },
    ],
  })
  assert.match(
    html,
    /<\/div><div class="mx-auto flex max-w-3xl flex-wrap gap-x-3 gap-y-1 px-4 py-1 sm:gap-3 sm:py-2" data-testid="club-switchers">/,
  )
  // On a phone the label sits on the select's 44 px row; from `sm` up it stands above the select (#1467).
  assert.match(
    html,
    /<div class="flex min-w-0 flex-1 items-center gap-2 sm:flex-none sm:flex-col sm:items-stretch sm:gap-1" data-testid="club-switcher-context"><label for="club-switcher-context" class="text-muted-foreground shrink-0 text-xs font-medium">Acting as<\/label>/,
  )
  assert.match(html, /<button type="button" role="combobox"[^>]*class="[^"]*h-11 min-h-11 w-full min-w-0 sm:w-56"/)
  assert.match(html, /<button type="button" role="combobox"[^>]*id="club-switcher-context"/)
})

test("sets the club's colour, its text colour and the tab indicator's colours on the frame (#486, #2162)", () => {
  const html = render({ brand: { name: 'KS Avocado', accent: { color: '#0b2a5b', foreground: '#ffffff' } } })
  // Navy reaches 3:1 on the light page only, so the dark theme's indicator falls back to `--foreground`.
  assert.match(
    html,
    /^<div class="bg-background text-foreground min-h-svh" style="--club-accent:#0b2a5b;--club-accent-foreground:#ffffff;--club-indicator-light:#0b2a5b">/,
  )
  const yellow = render({ brand: { name: 'KS Avocado', accent: { color: '#ffd400', foreground: '#000000' } } })
  assert.match(yellow, /style="--club-accent:#ffd400;--club-accent-foreground:#000000;--club-indicator-dark:#ffd400">/)
})

test('renders the logo as a decorative 32 px image when the brand has one', () => {
  const html = render({ brand: { name: 'KS Avocado', logoUrl: '/logo.png' } })
  assert.match(
    html,
    /<img src="\/logo.png" alt="" width="32" height="32" class="bg-muted refresh:size-10 refresh:rounded-md size-8 rounded object-contain" data-testid="club-logo"\/><span>KS Avocado<\/span>/,
  )
})

test('renders no bar and no bar padding while the profile is not loaded', () => {
  const html = render({ nav: null })
  assert.doesNotMatch(html, /<nav/)
  assert.match(html, /<main class="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-6"><p>body<\/p><\/main><\/div>$/)
})

test('renders the banner between the header and main', () => {
  const html = render({ banner: h('div', { 'data-testid': 'banner' }, 'conflict') })
  assert.match(html, /<\/header><div data-testid="banner">conflict<\/div><main/)
})
