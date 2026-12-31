// `DecisionCard` (new app style spec DD-VS05, J-VS01, phase 1; #2162): the one yellow of the app. While a decision
// waits for the viewer (an unanswered declaration or confirmation) the card is `--awaiting-*`; after the answer it turns
// `--card` with a band at the bottom in the status's kind: success ("Attending", "Approved") or neutral ("Not attending",
// never error), with icon and word, announced through `role="status"`, and the "Change" action while the deadline
// allows. A failed answer shows the caller's message inside the card, which stays yellow. Framework-free and without
// state: the page owns the request, the actions (e.g. `DeclarationControls`) and every string. The `--awaiting-*`
// tokens may appear only here, in `StatusTag` and in the `Alert` wrapper (`ds:check` rule
// `awaiting-token-outside-decision`).
import { CircleAlert, CircleCheck, X } from 'lucide-react'
import type * as React from 'react'

export type DecisionCardOutcome = {
  /** `success` for a yes ("Attending", "Approved"), `neutral` for a no ("Not attending"). */
  kind: 'success' | 'neutral'
  /** The existing status word, translated by the caller. */
  label: string
}

export type DecisionCardProps = {
  /** A stable id prefix for the title and the error. */
  id: string
  title: React.ReactNode
  /** What the decision is about (date, deadline), under the title. */
  description?: React.ReactNode
  /** Null while the decision waits; the answer's band once it is given. */
  outcome: DecisionCardOutcome | null
  /** The answer buttons while it waits, the "Change" action after the answer. */
  children?: React.ReactNode
  /** A failed answer, shown inside the card (`role="alert"`). */
  error?: string | null
  'data-testid'?: string
}

const OUTCOME_CLASS: Readonly<Record<DecisionCardOutcome['kind'], string>> = {
  success: 'bg-status-success-bg text-status-success-text',
  neutral: 'bg-status-neutral-bg text-status-neutral-text',
}

const OUTCOME_ICON: Readonly<Record<DecisionCardOutcome['kind'], typeof CircleCheck>> = {
  success: CircleCheck,
  neutral: X,
}

export function DecisionCard({
  id,
  title,
  description,
  outcome,
  children,
  error,
  'data-testid': testId,
}: DecisionCardProps) {
  const waiting = outcome === null
  const Icon = outcome ? OUTCOME_ICON[outcome.kind] : null
  return (
    <section
      aria-labelledby={`${id}-title`}
      className={[
        'rounded-card relative flex flex-col overflow-hidden border',
        waiting ? 'bg-awaiting text-awaiting-foreground border-awaiting-border' : 'bg-card text-card-foreground',
      ].join(' ')}
      data-testid={testId}
      data-decision={waiting ? 'awaiting' : outcome.kind}
    >
      <div className="flex flex-col gap-3 p-4">
        <div className="flex flex-col gap-1">
          <h3 id={`${id}-title`} className="font-heading text-lg font-extrabold">
            {title}
          </h3>
          {description ? <div className="text-sm">{description}</div> : null}
        </div>
        {children ? <div className="xs:grid-cols-2 grid gap-2">{children}</div> : null}
        {error ? (
          <p id={`${id}-error`} role="alert" tabIndex={-1} className="flex items-start gap-2 text-sm font-medium">
            <CircleAlert aria-hidden="true" focusable="false" className="text-destructive mt-0.5 size-4 shrink-0" />
            <span>{error}</span>
          </p>
        ) : null}
      </div>
      <div
        role="status"
        className={
          outcome ? `flex items-center gap-2 px-4 py-2 text-sm font-medium ${OUTCOME_CLASS[outcome.kind]}` : 'sr-only'
        }
        data-testid={testId ? `${testId}-outcome` : undefined}
      >
        {outcome && Icon ? (
          <>
            <Icon aria-hidden="true" focusable="false" className="size-4 shrink-0" />
            <span>{outcome.label}</span>
          </>
        ) : null}
      </div>
    </section>
  )
}
