# Teams and judging

Hackathons, competitions and fests need two things: people entering together (**teams**) and a fair way to score them
(**judging**). Both are built on the existing pieces: approved registrations, org members as judges, and the participant portal.
Migration `20260927090000_teams_judging`; new permission `judging.manage` (org admin and event manager get it on the next deploy,
which re-syncs system roles).

## Teams

- A **team** has a name (unique per event, ignoring case), a capacity, an 8-character join code and members (one leader).
- **Who can be on a team:** only people with an *approved* registration/application for the event, **one team each**
  (`TeamMember(eventId, userId)` is unique in the database). Capacity is enforced under a row lock.
- **Participants** (Portal tab > *Let participants form teams*, default off; largest team size 1-20): create a team, join with a
  code, leave, and (leader) rename or remove a teammate. Leaving hands leadership to the next person; the last one out deletes the team.
- **Organizers** (Teams tab, `judging.manage`): create teams with a first member, add/remove people from a list of approved
  participants who have no team, change capacity (never below the current members), delete.
- **Locking:** once a team is in a judging round that has been opened, participants can no longer join, leave, rename or remove
  people (`TEAM_LOCKED`). Organizers still can.

## Judging

A **round** has criteria, judges, entered teams and a status: `DRAFT` (organizer sets it up) -> `OPEN` (judges score) ->
`CLOSED` (locked) -> results **published** to the teams.

- **Criteria:** 1-10 per round, each with a name, a maximum score (1-100) and a weight (0.1-10). Editable only while a draft.
- **Judges:** members of the organization, chosen per round. A judge never sees or scores a team they belong to. A judge who has
  already scored cannot be removed.
- **Teams in a round:** add all teams, pick some, or shortlist the **top N** of an earlier round. Fixed once the round opens.
- **Opening** needs at least one criterion, one judge and one team. A round with scores cannot go back to a draft or be deleted.
- **Scoring** (`PUT /me/judging/rounds/:id/teams/:teamId`): every criterion is required, 0..max, at most 2 decimals; rescoring
  updates the same row (one score per judge per team). Only while `OPEN`.
- **Maths** (`judging-math.ts`, unit-tested): a judge's total is a weighted percentage
  `sum(weight * score/max) / sum(weight) * 100`, so rounds with different maximums compare; a team's score is the **average of its
  judges' totals**; ranks use competition ranking (1, 2, 2, 4); unscored teams are listed last with no rank.
- **Results for teams:** only for `CLOSED` rounds the organizer *published*. A team sees its own rank, score, and per-criterion
  percentages; judges' comments only if *Show judges' comments* is on, and **judges are never named**. Other teams are never
  mentioned. Unpublishing hides them again; published results block reopening.
- **CSV export** of the leaderboard neutralises cells that begin with `= + - @` (spreadsheet formula injection).

## Screens

| Who | Where |
| --- | --- |
| Organizer | Event > **Teams**, event > **Judging** (rounds, judges, teams, live leaderboard with each judge's marks, close, publish, CSV) |
| Judge | **Judging** in the top bar of `/me` (`/me/judging`, `/me/judging/:roundId`): a card per team with number inputs, live total, comment |
| Participant | Portal cards **Team** and **Results** (each can be hidden per type in the Portal tab) |

## API

| Endpoint | Who |
| --- | --- |
| `GET/POST /organizations/:o/events/:e/teams`, `PATCH/DELETE .../:teamId`, `POST/DELETE .../:teamId/members[/:userId]`, `GET .../teams/unassigned` | `judging.manage` |
| `GET/POST /organizations/:o/events/:e/judging/rounds`, `PATCH/DELETE .../:roundId`, `PUT .../judges`, `GET/POST/DELETE .../entries`, `PUT .../status`, `PUT .../publish`, `GET .../leaderboard[.csv]` | `judging.manage` |
| `GET /me/judging`, `GET /me/judging/rounds/:id`, `PUT /me/judging/rounds/:id/teams/:teamId` | the assigned judge only (404 otherwise) |
| `POST /me/events/:slug/team`, `.../team/join`, `.../team/leave`, `PATCH .../team`, `DELETE .../team/members/:userId` | signed-in approved participant, teams switched on |

## Not built yet

Project details per team (title, repo link, demo video), judge conflict-of-interest declarations beyond team membership, a public
leaderboard page, per-criterion tie-breakers, team invitations by email (needs email), certificates for winners, cloning teams
or rounds with an event.
