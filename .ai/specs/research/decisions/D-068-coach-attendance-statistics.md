---
number: D-068
date: 2026-12-17
owner: Władek Kuć
source: the owner's conversation with Claude Code on 2026-12-17, after a club demo (the owner asked for attendance statistics for the coach; Claude proposed the per-child list, the fading flag and settled-only counting, and the owner accepted the recommended answers to Q1–Q5; the same day the owner added a guardian view of their own child, which changes Q4), recorded on epic E51 (#1687)
status: confirmed (direction, the answers to Q1–Q5, core) / open (screens, thresholds, computation and every Ask First item, settled in the E51 spec)
supersedes: N01 in part (individual statistics: attendance only)
---
# D-068 Attendance statistics for the coach and the guardian

## Context

- A coach takes attendance in Vereino at every training (E10-S07, #272), and guardians report absences ahead (D-059). The data is there, but the coach sees no summary of it.
- Today the only summaries are the PZPN attendance export for certified schools (D-050) and the declaration-share indicators for the club administrator (E27-S03). Neither answers a coach's questions: how is my group doing this month, and which child is dropping off.
- A child who slowly stops coming is the first sign that a family is leaving the club. A coach with several groups does not notice it from single attendance lists.

## Decision

1. **The coach sees attendance statistics of their own groups.**
   - **Start screen:** attendance this month across all their groups, with the season average next to it.
   - **Group view:** this month, last month and the season average.
2. **A list of the group's children with each child's attendance**, sorted from the lowest. It shows who is dropping off, which a group average hides.
3. **A "fading" flag** on a child whose attendance in the last 4 weeks is below a threshold (working value 50 %). It prompts the coach to call the family before the child leaves.
4. **Only settled sessions count.** A session without an attendance list does not lower the numbers. Next to the numbers the coach sees how many of their sessions are still unsettled, with a way to settle them.
5. **Answers to the owner's questions (2026-12-17):**
   - **Q1, the yearly average is the season**, not the last 12 months. Clubs think in seasons, and groups change in September. The season follows the club's season (`groups` seasons); without one, September to August.
   - **Q2, an excused absence lowers the attendance rate**, but the share of excused absences is shown next to it (for example "82 % · 10 % excused"). Late counts as present, as in the PZPN export.
   - **Q3, trainings only.** Matches are for the players called up, not the whole group, so they stay out of the rate.
   - **Q4, who sees what:** a coach sees their groups, a section coordinator their sections, the club administrator the whole club. **A guardian sees their own children only** (point 6), and an adult member or a ward with an own account (D-022) sees themselves. Changed by the owner on 2026-12-17 from "guardians see nothing for now".
   - **Q5, core** (public `wladku/Vereino`), not Enterprise: it is a basic need of a small club. Multi-season analysis and reports for the club board may come later as Enterprise.
6. **The guardian sees their own child's attendance** on the phone, per child and group:
   - this month, last month and the season, with the excused share, by the same rules as the coach's numbers (Q1–Q3);
   - the sessions the child missed this month;
   - never other children, the group's average, a ranking or the fading flag. The numbers describe the child's own attendance only, as the progress card does in D-064.
7. **N01 is narrowed:** attendance statistics come into scope. Performance statistics of players (minutes, goals, ratings) stay out.
8. **The spec comes first.** New tables, migrations, contracts and dependencies are **Ask First**. They wait for the owner's yes on the spec PR.

## Not in scope

- Comparing children with each other in front of guardians, the group's average shown to guardians, rankings, or any score of a child.
- Statistics of matches, minutes played or results.
- Statistics across clubs (the operator's usage statistics are D-060).

## Why

- The coach already does the work of taking attendance. A summary returns something to them for it, which helps them keep doing it.
- The per-child list and the fading flag catch children who are about to leave, which matters more to a club than an average.
- A guardian who sees their own child's attendance can talk about it at home before the coach has to call, and pays for a month with a clear picture of how much the child came.
- Counting only settled sessions keeps the numbers honest and reminds the coach to settle.

## Not decided here (for the spec)

| Item | Note |
|---|---|
| Fading threshold and window | Working value: below 50 % in the last 4 weeks, at least 3 sessions in the window. Whether the club can change it. |
| Computation | On the fly over attendance rows, or kept daily counts; performance for a coach with many groups. |
| Newcomers and leavers | A child counts only from joining the group to leaving it; a child who joined last week is not "fading". |
| Notifications | Whether the fading flag also notifies the coach or the coordinator, or only shows. |
| Coordinator and administrator views | Per section and per club, on the phone or in the panel. |
| Guardian view details | Where it sits (child card, Today, a monthly summary); whether a guardian gets a gentle note when their child's attendance drops (working default: no, the coach calls); two guardians and a ward from 16 (D-022); guardians across clubs (D-054). |
| Section vocabulary | Words for "coach" and "child" follow D-065. |

## Applied in

- The product brief: row D68, scope, and the N01 status.
- Epic E51 (#1687) and its spec story (#1688).

**To change:** a superseding record approved by the owner.

**Revisit:** after coaches of the first club in production have used the statistics for a month.
