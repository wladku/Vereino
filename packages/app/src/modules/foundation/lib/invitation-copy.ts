// The words of the club's invitation e-mail to a member, guardian or staff (#1798), shared by the e-mail itself
// (`sendAccountInvitation` with the `member` variant) and its preview on the bulk invitation page (#1899): one function
// per part, so the preview an administrator reads before **Send** and the e-mail a family receives cannot drift. Pure:
// the caller passes the translator of the recipient's locale (`renderLocalized`).

/** The translator of the recipient's locale (the platform's `TranslateWithFallbackFn` fits it). */
export type InvitationTranslate = (key: string, fallback: string, params: InvitationParams) => string

export type InvitationCopy = {
  subject: string
  copy: { preview: string; title: string; body: string; cta: string; hint: string }
}

export type InvitationParams = { club: string }

/** The display name a club's e-mail is sent under ("<club> via Vereino", Q-M03). */
export function clubSenderName(translate: InvitationTranslate, params: InvitationParams): string {
  return translate('foundation.email.senderName', '{club} via Vereino', params)
}

/** The invitation of a club's member, guardian or staff (#1798): "Create account" on a person, or an accepted application. */
export function memberInvitationCopy(translate: InvitationTranslate, params: InvitationParams): InvitationCopy {
  return {
    subject: translate('foundation.account.memberInvitation.subject', '{club} invites you to Vereino', params),
    copy: {
      preview: translate('foundation.account.memberInvitation.preview', 'Set your password to join {club}', params),
      title: translate('foundation.account.memberInvitation.title', 'Invitation from {club}', params),
      body: translate(
        'foundation.account.memberInvitation.body',
        '{club} created an account for you in Vereino, the app in which the club shares training sessions, attendance and news with its members and their families. Set your password to sign in. The link is valid for 48 hours.',
        params,
      ),
      cta: translate('foundation.account.memberInvitation.cta', 'Set your password', params),
      hint: translate(
        'foundation.account.memberInvitation.hint',
        'If you did not expect this invitation or it reached you by mistake, ignore this e-mail: without a password the account stays inactive.',
        params,
      ),
    },
  }
}
