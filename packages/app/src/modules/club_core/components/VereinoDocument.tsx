// The layout of Vereino's own public documents on the instance's address (Google Play spec REQ-GP05, REQ-GP07; #1191):
// the privacy policy and the account deletion page. Static and sessionless, phone first, semantic tokens only; it names
// no club. The Vereino mark leads back to the club finder.
import type * as React from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { CLUB_FINDER_PATH } from '../lib/store-app'

export type VereinoDocumentSection = { id: string; heading: string; body: React.ReactNode }

export const DOCUMENT_LINK_CLASS =
  'text-primary font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2'

export function VereinoDocument(props: {
  testId: string
  title: string
  intro: React.ReactNode
  sections: readonly VereinoDocumentSection[]
  homeLabel: string
  children?: React.ReactNode
}) {
  return (
    <main className="bg-background text-foreground flex min-h-svh justify-center px-4 py-10">
      <article className="flex w-full max-w-2xl flex-col gap-6" data-testid={props.testId}>
        <header className="flex flex-col gap-4">
          <Link
            href={CLUB_FINDER_PATH}
            className="w-fit rounded-md focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            <Image src="/vereino-mark.svg" alt={props.homeLabel} width={40} height={40} className="size-10" />
          </Link>
          <h1 className="text-2xl font-semibold">{props.title}</h1>
          <div className="text-muted-foreground flex flex-col gap-3 text-sm leading-relaxed">{props.intro}</div>
        </header>
        {props.children}
        {props.sections.map((section) => (
          <section key={section.id} aria-labelledby={`doc-${section.id}`} className="flex flex-col gap-2">
            <h2 id={`doc-${section.id}`} className="text-lg font-semibold">
              {section.heading}
            </h2>
            <div className="flex flex-col gap-2 text-sm leading-relaxed">{section.body}</div>
          </section>
        ))}
      </article>
    </main>
  )
}
