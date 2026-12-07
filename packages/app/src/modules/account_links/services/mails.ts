// The e-mails of the account links (guardian account spec J-GA01, J-GA05, J-GA06, *Events, Jobs*; #1142, #1220): the
// merge codes, sent while the person waits on the page (synchronously, 10 s timeout, through foundation's e-mail sender
// seam, like the second factor's code), and the confirmations of a link, a merge and an unlink. Each goes to one club user's own address, read in
// that club's scope and decrypted in memory only; nothing here logs an address or a code. The code stands at the end of
// the subject in the second factor's format (`482 913`), so a mail client shows it in the list.
import React from 'react'
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { User } from '@open-mercato/core/modules/auth/data/entities'
import { findOneWithDecryption } from '@open-mercato/shared/lib/encryption/find'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import { createLogger } from '@open-mercato/shared/lib/logger'
import { displayEmailCode, emailSender } from '@/modules/foundation'
import type { ClubScope } from '../data/queries'

const logger = createLogger('account_links.mails')

const SEND_TIMEOUT_MS = 10_000

/** The live address of a club user, read in that club's scope; null when the user is gone. */
export async function emailOfUser(em: EntityManager, scope: ClubScope, userId: string): Promise<string | null> {
  const user = await findOneWithDecryption(
    em,
    User,
    { id: userId, tenantId: scope.tenantId, organizationId: scope.organizationId, deletedAt: null },
    {},
    scope,
  )
  return user?.email ?? null
}

type Mail = { to: string; subject: string; lines: string[]; scope: ClubScope }

/** Sends one e-mail with a 10 s timeout; throws on a failure or the timeout. */
async function send(container: AwilixContainer, mail: Mail): Promise<void> {
  const react = React.createElement(
    'div',
    null,
    ...mail.lines.map((line, index) => React.createElement('p', { key: index }, line)),
  )
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    await Promise.race([
      emailSender(container).send({
        to: mail.to,
        subject: mail.subject,
        react,
        tenantId: mail.scope.tenantId,
        organizationId: mail.scope.organizationId,
      }),
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error('[internal] send timed out'))
        }, SEND_TIMEOUT_MS)
      }),
    ])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

/** The merge code for one of the two accounts (J-GA05 step 3); throws when it cannot be sent. */
export async function sendMergeCode(
  container: AwilixContainer,
  message: { to: string; code: string; scope: ClubScope; clubName: string },
): Promise<void> {
  const { translate } = await resolveTranslations()
  const code = displayEmailCode(message.code)
  const club = message.clubName
  await send(container, {
    to: message.to,
    scope: message.scope,
    subject: translate('account_links.mail.mergeCode.subject', 'Your Vereino code to link accounts: {code}', { code }),
    lines: [
      translate(
        'account_links.mail.mergeCode.intro',
        'Use this code to link your account in {club} with your account in another Vereino club:',
        { club },
      ),
      code,
      translate('account_links.mail.mergeCode.expiry', 'The code is valid for 15 minutes.'),
      translate(
        'account_links.mail.mergeCode.ignore',
        'If you did not start linking your accounts, ignore this e-mail and change your password.',
      ),
    ],
  })
}

/** Best effort: a confirmation that already happened; a failure is logged without the address. */
async function sendConfirmation(container: AwilixContainer, mail: Mail, kind: string): Promise<void> {
  try {
    await send(container, mail)
  } catch (error: unknown) {
    logger.warn('An account link confirmation e-mail could not be sent', { kind, err: error })
  }
}

/** The merge is done (J-GA05 step 3): to each account's address, naming its own club and the other one. */
export async function sendMerged(
  container: AwilixContainer,
  message: { to: string; scope: ClubScope; clubName: string; otherClubName: string },
): Promise<void> {
  const { translate } = await resolveTranslations()
  const vars = { club: message.clubName, other: message.otherClubName }
  await sendConfirmation(
    container,
    {
      to: message.to,
      scope: message.scope,
      subject: translate('account_links.mail.merged.subject', 'Your Vereino accounts are linked'),
      lines: [
        translate(
          'account_links.mail.merged.body',
          'Your account in {club} is now linked with your account in {other}. Both use the same password, and you can switch between the clubs from the club menu.',
          vars,
        ),
        translate(
          'account_links.mail.merged.ignore',
          'If you did not link these accounts, change your password and tell your club administrator.',
        ),
      ],
    },
    'merged',
  )
}

/**
 * A club joined the account by its invitation (J-GA01, spec *Events* "Konto połączone z klubem X"; #1220): to the
 * joined club account's own address, sent by that club, naming it and the club the account came from. No code or token.
 */
export async function sendLinked(
  container: AwilixContainer,
  message: { to: string; scope: ClubScope; clubName: string; otherClubName: string },
): Promise<void> {
  const { translate } = await resolveTranslations()
  const vars = { club: message.clubName, other: message.otherClubName }
  await sendConfirmation(
    container,
    {
      to: message.to,
      scope: message.scope,
      subject: translate('account_links.mail.linked.subject', 'Your account is now linked with {club}', vars),
      lines: [
        translate(
          'account_links.mail.linked.body',
          'Your account in {club} is now linked with your Vereino account in {other}. Both use the same password, and you can switch between the clubs from the club menu.',
          vars,
        ),
        translate(
          'account_links.mail.linked.ignore',
          'If you did not link these accounts, change your password and tell your club administrator.',
        ),
      ],
    },
    'linked',
  )
}

/** A club account left the account (J-GA06): to its own address, naming its own club only. */
export async function sendUnlinked(
  container: AwilixContainer,
  message: { to: string; scope: ClubScope; clubName: string },
): Promise<void> {
  const { translate } = await resolveTranslations()
  await sendConfirmation(
    container,
    {
      to: message.to,
      scope: message.scope,
      subject: translate('account_links.mail.unlinked.subject', 'Your Vereino account is no longer linked'),
      lines: [
        translate(
          'account_links.mail.unlinked.body',
          'Your account in {club} is no longer linked with your accounts in other clubs. It keeps its records and its current password.',
          { club: message.clubName },
        ),
      ],
    },
    'unlinked',
  )
}
