'use client'
// The message line of the push settings (the member profile's "Notifications" and the panel page; #1171): a polite
// `status` region for confirmations and an assertive `alert` region for failures, both mounted for as long as the
// settings are shown, so a screen reader announces a message reliably (a live region inserted together with its text
// is often missed). With no message the line is `sr-only`, so it takes no room in the layout.
import * as React from 'react'
import type { PushSettingsMessage } from './use-push-settings'

export function PushMessage({ message, testId }: { message: PushSettingsMessage | null; testId: string }) {
  return (
    <div className={message ? 'text-sm' : 'sr-only'} data-testid={testId}>
      <p role="status">{message?.kind === 'info' ? message.text : null}</p>
      <p role="alert" className="text-destructive">
        {message?.kind === 'error' ? message.text : null}
      </p>
    </div>
  )
}
