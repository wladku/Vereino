// The club header's line drawing (new app style spec DD-VS03, Q-VS06; #2162): one neutral, loose pattern of court and
// field lines, the same for every club and page. Drawn only in `currentColor`, which the header sets to
// `--club-accent-foreground` (black or white by contrast), at `--club-pattern-opacity` (17 %), so it reads on light and
// dark club colours alike; no colour literal (`svg-colour-outside-tokens` checks only `public/*.svg`, so this file is
// reviewed by hand). Decorative: hidden from assistive technology. Shown only in the new look (`refresh:`).

export function ClubLineArt({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 400 120"
      preserveAspectRatio="xMidYMid slice"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      className={['pointer-events-none opacity-(--club-pattern-opacity)', className].filter(Boolean).join(' ')}
      data-testid="club-line-art"
    >
      {/* A pitch seen from above, running off the right edge: touch line, half-way line, centre circle, penalty box. */}
      <rect x="190" y="-20" width="260" height="160" rx="4" />
      <line x1="320" y1="-20" x2="320" y2="140" />
      <circle cx="320" cy="60" r="28" />
      <circle cx="320" cy="60" r="2" />
      <rect x="190" y="22" width="44" height="76" />
      <path d="M234 44a20 20 0 0 1 0 32" />
      {/* A court corner and a three-point arc on the left. */}
      <path d="M-10 18h120v104" />
      <path d="M-10 40h70a50 50 0 0 1 0 100" />
      {/* Loose lane lines. */}
      <path d="M130 -10l30 140" />
      <path d="M150 -10l30 140" />
    </svg>
  )
}
