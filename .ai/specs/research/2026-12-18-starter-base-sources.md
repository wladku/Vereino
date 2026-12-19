# Starter base — licence check of the source programmes (football, phase 4; swimming and other, phase 5)

- **Spec:** [`2026-12-17-vereino-exercise-library-for-outlines.md`](../2026-12-17-vereino-exercise-library-for-outlines.md), phase 4 (E52-S05, #1736) and phase 5 (E52-S06, #1738); DD-EX13, BR-EX5, ⚠ L-EX3, Q-EX14, Q-EX15.
- **Content files:** `packages/app/src/modules/training/data/starter/football.pl.json` (60 exercises: 15 warm-up, 35 main, 10 cool-down; Skrzat to Młodzik); `swimming.pl.json` (30 exercises: water familiarisation, breathing, floating, kicking, the four strokes, starts and turns, endurance; every swimming age category; phase 5); `other.pl.json` (20 general warm-up, coordination, strength and cool-down games, no age categories because clubs of that discipline add their own, Q-AD04; phase 5).
- **Date:** 2026-12-18 (football), 2026-12-19 (swimming, other). **Status:** drafted by the Vereino team (AI-assisted, no source text pasted); coach review and BR-EX5 review pending (below).

## Rule applied

The starter base takes **ideas only** from published programmes: which kinds of games and drills suit an age group, never a sentence, table, diagram or drawing. Every exercise is described in Vereino's own words and names its programme in `sourceNote` as "Na podstawie idei: …" ("based on the ideas of"), without logos or trademarks used as branding. Polish copyright law protects only the form of expression, not ideas, procedures, methods or principles of operation (Ustawa o prawie autorskim i prawach pokrewnych, art. 1 ust. 2¹); whether naming the programme this way is free of copyright and trademark issues is the lawyer's item ⚠ L-EX3, which blocks the production release, not the build.

## Programmes

The key in the first column is the `sources` key of the content file; the unit test `data/__tests__/starter-files.test.ts` checks that every key of every starter file appears here.

| Key | Programme | Publisher | Licence found | What is used | Verdict |
|---|---|---|---|---|---|
| `pzpn-u6-u13` | "Program Szkolenia PZPN – kategorie wiekowe U6–U13" (PDF on pzpn.pl; built on the Akademia Młodych Orłów programme, used by the PZPN certification of football schools) | Polski Związek Piłki Nożnej | no open licence stated; all rights reserved is assumed | ideas only: the age groups Skrzat–Młodzik, the priority of games with the ball, 1v1, small-sided games, passing and finishing for these ages | allowed as ideas; no text, table or drawing copied; named as "based on the ideas of"; ⚠ L-EX3 before production |
| `pzpn-gry-zabawy` | "Gry i zabawy z piłką" (PDF on pzpn.pl) | Polski Związek Piłki Nożnej | no open licence stated; all rights reserved is assumed | ideas only: the kind of tag, relay and collecting games with a ball for the youngest | allowed as ideas; same conditions |
| `fifa-grassroots` | FIFA's grassroots football manual for children's football | FIFA | no open licence stated; all rights reserved is assumed | ideas only: warm-up and cool-down habits (mobility, balance, short reflection) | allowed as ideas; same conditions |
| `umiem-plywac` | "Umiem pływać", the programme of general swimming lessons for primary school pupils (swimming, phase 5) | Ministerstwo Sportu i Turystyki | no open licence stated; all rights reserved is assumed | ideas only: the order of first lessons in water (walking in shallow water, face in water, exhaling under water, floating and standing up safely, play with sinking toys and noodles) | allowed as ideas; same conditions |
| `swim-england-ltsf` | "Learn to Swim Programme" (stages from first water confidence to the four strokes, starts and turns; swimming, phase 5) | Swim England | no open licence stated; all rights reserved is assumed | ideas only: the progression by level — glide, kicking with a board, one-arm drills, breathing to the side, the four strokes, sitting and kneeling dives, tumble turns, steady repeats | allowed as ideas; same conditions |
| `maly-mistrz` | "Mały Mistrz", the programme of physical activity for school grades I–III (other disciplines, phase 5) | Ministerstwo Sportu i Turystyki | no open licence stated; all rights reserved is assumed | ideas only: tag, reaction, relay, balance and obstacle-course games, animal walks and calm closing games for young children | allowed as ideas; same conditions |

Many of the exercises are games common to children's football coaching in general (tag games, rondos, 1v1 to a line, small-sided games); the programme named is the one whose ideas the exercise follows, not a claim that the programme contains that exact exercise. The coach reviewer confirms or corrects each attribution. The same holds for the swimming and general sets: water familiarisation games, stroke drills and movement games are common to swimming and physical education teaching in general; the instructor reviewer confirms or corrects each attribution, and the swimming text uses the section words of the `instruction` vocabulary (instruktor, uczestnik), the general set those of `classes` (prowadzący, uczestnik; D-065).

## Review (Q-EX15)

| Review | Who | Status |
|---|---|---|
| Coaching sense of all 60 exercises (ages, timings, players, organisation) | a licensed coach (UEFA C or higher) of a design-partner club | pending — on the PR of #1736 |
| BR-EX5: own words, nothing copied from a source, the programme named | a second reviewer | pending — on the PR of #1736 |
| Swimming sense of all 30 swimming exercises (ages, levels, depth and safety, timings, organisation) | the instructor of the swimming design partner (Q-EX15) | pending — on the PR of #1738 |
| Coaching sense of the 20 general games | a licensed coach or instructor of a design-partner club | pending — on the PR of #1738 |
| BR-EX5 for the swimming and general sets | a second reviewer | pending — on the PR of #1738 |
| ⚠ L-EX3 | the lawyer (batched list) | pending — blocks the production release only |

A reviewer's change is made in the content file in a PR; `yarn mercato training starter-sync` then raises the version of the changed rows (DD-EX09).
