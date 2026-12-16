---
number: D-065
date: 2026-12-16
owner: Władek Kuć
source: the owner's conversation with Claude Code on 2026-12-15/16 (the owner picked this gap from a review of waiting product ideas and placed it in the core), recorded on epic E48 (#1649)
status: confirmed (direction, words come with the section, only labels change, core) / open (the word lists, where they apply and every Ask First item, settled in the E48 spec)
supersedes: none
---
# D-065 A section speaks its own language for people: instructor and participant where the section is not football

## Context

- The brief targets children's weekly activities in any discipline (B-005; *Section* = "football academy, swimming pool, zumba…"). The any-discipline spec (#1455) gives each section a discipline with a template for age categories, levels and event types.
- The words for people did not move with it. The Polish interface says "trener" or "zawodnik" in about 190 strings across 12 modules (`activities` 54, `club_core` 34, `people` 27, `payments` 15, `open_events` 13, `groups` 13, and others).
- At a team meeting on 2026-12-07 (note not public), a team member who runs extracurricular robotics classes stopped at "trener" while entering data. A prospective extracurricular provider would call the same people "prowadzący" and "uczestnicy"; a swimming school says "instruktor".
- Role codes (`coach`, `participant`, `guardian`, `coordinator`) drive permissions and data. They are not the problem; the words on the screen are.

## Decision

1. **The words for people come with the section.** At least the person who runs a group (today "trener") and the person in a group (today "zawodnik") get a section-level wording, for example:
   - football: "trener / zawodnik";
   - swimming: "instruktor / uczestnik";
   - extracurricular classes (robotics, dance, languages): "prowadzący / uczestnik".
2. **The discipline template (#1455) supplies the default wording**, and the club may change it. A club does not have to configure anything to get sensible words.
3. **Only the words change.** Role codes, permissions, data, APIs and contracts stay as they are. An existing football club sees exactly what it sees today.
4. **Part of the core** (public `wladku/Vereino`), not Enterprise.
5. **The spec comes first.** New columns, migrations, contracts and dependencies are **Ask First**. They wait for the owner's yes on the spec PR.

## Not in scope

- New roles or new permissions.
- Translating club-entered content (N11 stays).
- Renaming role codes or database columns.

## Why

- A club in any discipline (B-005) should not meet football words on its first screen. The section already knows its discipline (#1455), so it is the natural place for its words.
- Labels only keep the change safe: no data moves, and football clubs see no difference.

## Not decided here (for the spec)

| Item | Note |
|---|---|
| Which words | Beyond "trener" and "zawodnik": the coordinator, the team or group, the session ("trening" vs "zajęcia"), the match. Which of them vary per section. |
| Where the wording applies | A person in several sections (a coach in football and swimming), club-wide screens (people list, payments, dashboard), the guardian's views, the public club page, e-mails, notifications, PDFs and exports. |
| Grammar | Polish cases and plural forms ("trenera", "instruktorów", "uczestniczki"); how a template carries them in both interface languages. |
| Club setting | Whether the club edits words per section or per discipline, and whether a club-wide default exists. |
| Templates | The word lists of each discipline template in #1455. |

## Applied in

- The product brief: row D65, scope.
- Epic E48 (#1649) and its spec story.

**To change:** a superseding record approved by the owner.

**Revisit:** after the first club with a non-football section has used the app for a month.
