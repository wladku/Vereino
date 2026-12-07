# Google Play content rating, target audience and app content — draft

Draft answers of Play Console → *Policy and programs → App content* for the app "Vereino" (`org.vereino.app`), Google
Play spec DD-GP10, REQ-GP12, BR-GP4, D-055 §3, #1194. ⚠ The target audience and the children's data answers are part
of the lawyer batch (Q-GP11); the closed test may use the draft.

## Target audience and content

- **Target age group: 18+ only** ("18 and over"). The app is not designed for children and is not in the Families
  programme. Clubs and guardians enter children's data, and a ward may have an own login from 16 (R10); the Data
  safety form discloses both ([`data-safety.md`](data-safety.md)).
- **Could the store listing unintentionally appeal to children?** No: no characters, no games, plain club texts.

## Content rating questionnaire (IARC)

| Question | Answer |
|---|---|
| Category | All other app types (a club management and communication app; no game) |
| Violence, blood, sexual content, nudity, crude humour, fear | No |
| Profanity or crude language | No (user messages are written by club members and staff of one club) |
| Controlled substances (drugs, alcohol, tobacco) | No |
| Gambling, simulated gambling, real-money betting | No |
| Users can interact or exchange information | **Yes** — members of one club exchange messages with the club and its coaches; no public profiles, no chat with strangers |
| Shares the user's current physical location with other users | No |
| Allows users to purchase digital goods | No (club fees are paid to the club, outside Google Play) |
| Unrestricted internet access (a browser) | No — the app opens only Vereino's own pages; links to other sites open in the browser |

Expected rating: PEGI 3 / USK 0 with the interactive element "Users interact".

## Other App content declarations

| Declaration | Answer |
|---|---|
| Privacy policy | `https://app.vereino.org/privacy` (REQ-GP05) |
| Ads | No ads |
| App access | All functionality needs a sign-in: give the review account of the demo club (`demo-vereino`), see [`docs/ops/demo-club.md`](../../ops/demo-club.md). The credentials are entered only in Play Console, never in this repository |
| Government app | No |
| Financial features | None (the app shows club fees; it offers no financial service) |
| Health | Not a health app (the medical certificate date is a club record) |
| News app | No |
| Data safety | [`data-safety.md`](data-safety.md) |
