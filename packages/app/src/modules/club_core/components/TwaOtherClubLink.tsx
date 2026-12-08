'use client'
// "Another club?" on a club's sign-in page, inside the store app only (Google Play spec REQ-GP11, DD-GP07, J-GP02;
// #1191): it leads back to the club finder on the instance's own address. In a browser it renders nothing.
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { useTwaFlag } from './twa-flag'

export function TwaOtherClubLink({ href }: { href: string }) {
  const t = useT()
  if (!useTwaFlag()) return null
  return (
    <a
      href={href}
      className="text-primary inline-flex min-h-11 items-center font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
      data-testid="twa-other-club"
    >
      {t('club_core.twa.otherClub')}
    </a>
  )
}
