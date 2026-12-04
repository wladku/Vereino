'use client'
// The spot `vereino:club:invitation:actions` under **Set your password** on `/club/i/[token]` (guardian account spec
// *Reuse and Ownership Map*; #1139): `account_links` puts "I already have an account in another club" here, so `people`
// never imports it. The raw token is passed to the spot's widgets: they run on this same club address only.
import { InjectionSpot } from '@open-mercato/ui/backend/injection/InjectionSpot'

export function InvitationActionsSpot({ token }: { token: string }) {
  return <InjectionSpot spotId="vereino:club:invitation:actions" context={{ token }} />
}
