// The words of the club's invitation e-mail to a member, guardian or staff (#1798), shared by the e-mail itself
// (`sendMemberInvitation`, the first one and the one sent again) and its preview on the bulk invitation page (#1899):
// one function per part, so the preview an administrator reads before **Send** and the e-mail a family receives cannot
// drift. Both carry the 7-day personal invitation link (#1872, #2049), whose lifetime the caller passes as `days`.
// Pure: the caller passes the translator of the recipient's locale (`renderLocalized`).

/** The translator of the recipient's locale (the platform's `TranslateWithFallbackFn` fits it). */
export type InvitationTranslate = (
  key: string,
  fallback: string,
  params: InvitationParams | MemberInvitationParams,
) => string

export type InvitationCopy = {
  subject: string
  copy: { preview: string; title: string; body: string; cta: string; hint: string }
}

export type InvitationParams = { club: string }

/** The member invitation's parameters: the club and how many days its personal link lives (#2049). */
export type MemberInvitationParams = InvitationParams & { days: number }

/** The display name a club's e-mail is sent under ("<club> via Vereino", Q-M03). */
export function clubSenderName(translate: InvitationTranslate, params: InvitationParams): string {
  return translate('foundation.email.senderName', '{club} via Vereino', params)
}

/**
 * The first invitation of a club's member, guardian or staff (#1798): "Create account" on a person, a bulk invitation
 * or an accepted application. It links to the person's personal invitation page, valid `days` days (#2049).
 */
export function memberInvitationCopy(translate: InvitationTranslate, params: MemberInvitationParams): InvitationCopy {
  return {
    subject: translate('foundation.account.memberInvitation.subject', '{club} invites you to Vereino', params),
    copy: {
      preview: translate('foundation.account.memberInvitation.preview', 'Set your password to join {club}', params),
      title: translate('foundation.account.memberInvitation.title', 'Invitation from {club}', params),
      body: translate(
        'foundation.account.memberInvitation.body',
        '{club} created an account for you in Vereino, the app in which the club shares training sessions, attendance and news with its members and their families. Open the invitation and set your password to sign in. The link is valid for {days} days.',
        params,
      ),
      cta: translate('foundation.account.memberInvitation.cta', 'Open the invitation', params),
      hint: translate(
        'foundation.account.memberInvitation.hint',
        'If you did not expect this invitation or it reached you by mistake, ignore this e-mail: without a password the account stays inactive.',
        params,
      ),
    },
  }
}

/**
 * The club's invitation sent again by staff, or after an invited account's login e-mail changed (#1872, #1897): the
 * first invitation's tone ("sent again"), with a personal invitation link that lives `days` days.
 */
export function memberInvitationAgainCopy(
  translate: InvitationTranslate,
  params: MemberInvitationParams,
): InvitationCopy {
  return {
    subject: translate('foundation.account.memberInvitationAgain.subject', '{club} sent your invitation again', params),
    copy: {
      preview: translate('foundation.account.memberInvitationAgain.preview', 'Join {club} in Vereino', params),
      title: translate('foundation.account.memberInvitationAgain.title', 'Invitation from {club}', params),
      body: translate(
        'foundation.account.memberInvitationAgain.body',
        '{club} sent you its invitation to Vereino again: the app in which the club shares training sessions, attendance and news with its members and their families. Open the invitation and set your password to sign in. The link is valid for {days} days.',
        params,
      ),
      cta: translate('foundation.account.memberInvitationAgain.cta', 'Open the invitation', params),
      hint: translate(
        'foundation.account.memberInvitationAgain.hint',
        'If you did not expect this invitation or it reached you by mistake, ignore this e-mail: without a password the account stays inactive.',
        params,
      ),
    },
  }
}
