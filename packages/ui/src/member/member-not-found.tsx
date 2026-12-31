// `MemberNotFound` (#1910): what a member page shows when its record is missing or not the caller's — an old link, a
// deleted record, a link from another club. One look for every such page: the page's back link, one `h1` naming what is
// missing (so a screen reader user lands on a page with a heading), and the page's sentence in an information
// notice (new app style DD-VS05, #2162: nothing waits for the viewer, so not yellow). The
// texts come in from the module's catalog; the test id sits on the notice, which holds only the sentence.
import { Notice } from '#tsx/status/notice'
import type * as React from 'react'

export type MemberNotFoundProps = {
  /** The page heading, e.g. "Session not found". */
  title: string
  /** The sentence under it, e.g. "This session is not in your calendar." */
  message: React.ReactNode
  /** The page's back link, shown above the heading. */
  back?: React.ReactNode
  'data-testid'?: string
}

export function MemberNotFound({ title, message, back, 'data-testid': testId }: MemberNotFoundProps) {
  return (
    <>
      {back}
      <h1 className="text-xl font-semibold">{title}</h1>
      <Notice data-testid={testId}>
        <p className="max-w-prose">{message}</p>
      </Notice>
    </>
  )
}
