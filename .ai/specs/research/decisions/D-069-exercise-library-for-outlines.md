---
number: D-069
date: 2026-12-17
owner: Władek Kuć
source: the owner's conversation with Claude Code on 2026-12-17 (the owner asked for loading an exercise from a list or base into an outline; Claude asked four questions and the owner chose every recommended answer and also the Vereino starter base), recorded on epic E52 (#1690)
status: confirmed (direction, sources, copy on insert, fields and tags, core) / open (the starter base's content and licences, search, moderation and every Ask First item, settled in the E52 spec)
supersedes: N01 in part (the exercise library)
---
# D-069 An exercise library for training outlines

## Context

- A training outline (D-038, E24) has three parts (warm-up, main, cool-down). Each part holds up to 12 exercises with a name, minutes, organisation, coaching points and an optional image.
- The shared library of D-038 holds whole outlines only. A coach who wants one good exercise from another outline copies the whole outline or retypes the exercise.
- A coach writing outlines every week repeats the same exercises. Today each one is typed again.
- N01 kept the exercise library out of scope. D-038 narrowed N01 for outlines and the outline library but did not name the exercise library.

## Decision

1. **A coach can load an exercise into an outline from an exercise library**, in any of the three parts, on the phone and in the panel.
2. **The library has four sources:**
   - **own exercises:** a coach saves an exercise from an outline with one action, for themselves or for the club;
   - **shared between clubs:** an exercise is published at the same visibility levels as the outline library of D-038 (the club, clubs on Vereino, the public), with the club setting of the widest level, ratings and the author's credit;
   - **exercises of published outlines:** every exercise in an outline published in the D-038 library can be found and loaded on its own, without retyping;
   - **a Vereino starter base:** a set of exercises written by Vereino in its own words for clubs that have none yet. Like D-064, it may be based on published programmes (for example the PZPN training programme), with the source named, and never copies licensed material.
3. **Loading copies the exercise** into the outline with its source credited. The copy can then be changed freely, and a later change in the library never changes an outline. This is how outline copies work in D-038.
4. **An exercise has the outline's fields plus tags for search:**
   - the fields: name, minutes, organisation, coaching points, image;
   - the tags: the part of the training, the age category, the topic (for example passing or dribbling), the equipment and the number of players.

   The coach searches by text and filters by tags on the phone.
5. **Part of the core** (public `wladku/Vereino`), not Enterprise. It extends the outlines and the outline library of D-038, which are core.
6. **N01 is narrowed again:** the exercise library comes into scope. Drawing tools (exercise diagrams) stay out, and an exercise shows a picture only as an uploaded image.
7. **The spec comes first.** New tables, migrations, contracts and dependencies are **Ask First**. They wait for the owner's yes on the spec PR.

## Not in scope

- Drawing exercise diagrams in Vereino.
- Video hosting. A link may be part of the text if the spec allows it.
- Monthly or season training plans (D-038 "later").
- The methodology library and skill sheets of D-064 (Enterprise). A later link between a skill criterion and exercises is for that spec.

## Why

- Coaches reuse exercises far more than whole outlines, so the library saves the most typing where it is spent.
- Exercises of published outlines fill the library from day one without new writing.
- The starter base gives a new club something to load on the first day, which matters in a demo and in a pilot.
- Copying on load keeps a settled session's outline unchanged, as D-038 already requires.

## Not decided here (for the spec)

| Item | Note |
|---|---|
| Starter base content | How many exercises, which age categories and topics first (football first; swimming and other disciplines with D-065), who writes and reviews them, and the licence check of each source programme. |
| Licence of shared exercises | The same as shared outlines (CC BY-SA proposed in D-038); the terms a coach accepts when publishing. ⚠ lawyer list, with the D-038 item. |
| Tag vocabulary | Fixed lists or free tags; per discipline (D-065); age categories from the club's categories. |
| Exercises of published outlines | Whether they are indexed automatically or only when the author agrees; how an unpublished outline's exercises are kept out. |
| Ratings and moderation | Whether exercises have their own ratings and reports like outlines, or inherit them. |
| Images | Copying an image into the outline that loads the exercise (the D-038 image rules). |
| Search | Text search on the phone, filters, sorting by rating and use. |

## Applied in

- The product brief: row D69, scope, and the N01 status.
- Epic E52 (#1690) and its spec story (#1691).

**To change:** a superseding record approved by the owner.

**Revisit:** after coaches of the first club in production have written outlines with the library for a month.
