# Participant portal

What a person sees about an event they registered for: status, entry pass, schedule, updates, certificate and, for people
with an account, their tasks and assigned sessions. There are two ways in, and both render the same screen.

| | Guest | Signed in |
| --- | --- | --- |
| How | The registration reference code (`/e/:slug/registration/:ref`) | Email + password, then `/me` |
| Scope | That one registration | Every registration made with the account's email, across events |
| Can change anything? | No (read-only) | Only the status of their own tasks |
| Tasks and assigned sessions | Not shown | Shown |

## How an account is tied to a registration: by email

`FormSubmission.emailNormalized` holds the lower-cased value of the registration form's first email question, set when the
registration is created. A signed-in person sees the registrations whose `emailNormalized` equals their account email
(case-insensitive). There is no "claim" step: registrations made before they signed up appear as soon as they log in.

> **Known trade-off (owner's decision):** the email is **not verified** yet. Anyone who signs up with someone else's email
> would see that person's registrations (including the entry pass). When email sending exists, verify emails and change the
> single function `linkedEmail()` in `backend/src/modules/portal/portal.service.ts` to require a verified address. Guest mode is
> unaffected (the reference code is the secret).

## Participant types

`FormSubmission.participantType`: `ATTENDEE` (default), `VOLUNTEER`, `PERFORMER`, `SPEAKER`, `JUDGE`. Organizers set it in
Responses -> open a registration -> **Joining as** (`PATCH .../forms/:formId/submissions/:id/participant-type`, needs
`submission.update`, audited). It decides which **announcement audiences** reach the person: attendees get Everyone and
Participants; volunteers add Volunteers; performers and speakers add Speakers; judges add Judges.

## What each card needs

- **Pass**: registration approved (same rule as before). Cached on the device so it opens without signal.
- **Updates**: only for **approved** registrations; live (published, not expired), and matching the person's audience.
- **My sessions / schedule**: the public schedule, with the sessions the person is assigned to highlighted (accounts only).
- **My tasks**: tasks assigned to the account (`Assignment` USER -> TASK). They can set the status; nothing else is editable.
- **Certificate**: issued certificates for their registrations.

## Applications and to-dos (forms drive the portal)

- **Application forms.** A form's setting *People who submit this become* (`definition.participantType`) makes each response a
  volunteer / performer / speaker / judge. Such responses (even from a shared GENERAL form) open a portal and show in `/me`.
  Plain contact forms do not. The response stores `emailNormalized` and `participantType` for both the event registration
  and shared-form paths.
- **To-dos.** In a shared form's *Share* dialog, **Show as a to-do in their portal** lists who should do it (e.g. a performer's
  tech rider, a volunteer's availability sheet, a speaker's slides). Approved people of those types see it under **To do**; it
  ticks off when their email has already submitted it (accounts only: guests see the same list without done state). A closed
  form stays visible only as done. This reuses forms and uploads, so there is no separate upload system.
- **Ready-made forms** (New form dialog): Registration, Hackathon team, Workshop, Volunteer application, Performer
  application, Speaker proposal, Judge/mentor interest, Feedback, Detailed feedback, Contact/enquiry, Blank
  (`frontend/src/features/forms/builder/form-templates.ts`).
- **Event starters** (Create event, step 3): each event type pre-ticks a set of these forms plus a public page template
  ("Set it up for me"). The forms are created and published, application forms get their share link switched on, and the page
  gets its layout, order and theme. Nothing is locked; any step that fails is reported on the event overview.

## Volunteer shifts

Time slots with a capacity (`Shift`, `ShiftSignup`; migration `20260926100000_volunteer_shifts`). Organizers manage them in the
event's **Shifts** tab (create/edit/delete, see the roster, add an approved volunteer, remove someone). Shifts are duty
assignments, so they reuse the task permissions (`task.view/create/update/assign/delete`) and the `tasks_enabled` module switch:
no new permissions to grant. The tab is hidden for people who only see their own tasks.

Volunteers pick shifts themselves from their portal (**Shifts** card, accounts only). The rules live in one function
(`signUp` in `shifts.service.ts`) used by both self-service and organizer assignment:

- only someone with an **approved** volunteer registration/application for that event can hold a shift;
- capacity is enforced under a row lock, so two people taking the last place at once cannot both succeed;
- one person cannot hold two overlapping shifts (also checked when an organizer moves a shift);
- taking a shift is closed once it has started; volunteers can leave until it starts (after that, ask an organizer);
- lowering capacity below the current roster is refused; deleting a shift removes its sign-ups.

| Endpoint | Who |
| --- | --- |
| `GET/POST /organizations/:o/events/:e/shifts`, `PATCH/DELETE .../:shiftId` | organizers (`task.*`) |
| `GET .../shifts/eligible`, `POST .../:shiftId/people`, `DELETE .../:shiftId/people/:userId` | `task.assign` |
| `PUT/DELETE /me/shifts/:shiftId` | signed-in approved volunteer |

## Per-type portal settings

Event > **Portal** tab (needs `event.update`; stored in `Event.portalSettings`, migration `20260926140000_portal_settings`).

- A grid of cards (entry pass, updates, schedule, my sessions, tasks, shifts, to do, certificate, feedback) by kind of person
  (attendee, volunteer, performer, speaker, judge): untick to hide a card from that kind.
- Someone with more than one type sees a card if **any** of their types shows it.
- The server removes the data of a hidden card (pass, tasks, shifts, to-dos, updates, certificates) from the payload; it is not just
  hidden on screen. Status and the person's registrations always show.
- A **welcome note** per type (max 600 characters) appears at the top of that type's portal.
- `GET/PUT /organizations/:o/events/:e/portal`; empty settings mean "show everything".

The **Responses** table has a *Joining as* column and an *Everyone / Attendees / Volunteers / ...* filter
(`?participantType=` on the submissions list).

## Team and results cards

When the organizer switches teams on (Portal tab), approved people get a **Team** card (create, join by code, manage) and, once a
round's results are published, a **Results** card for their own team. Both can be hidden per type. Details in
[teams-judging.md](teams-judging.md).

## API

| Endpoint | Auth | Returns |
| --- | --- | --- |
| `GET /public/registrations/:ref/portal` | none (rate-limited) | Guest view for one registration, `Cache-Control: no-store` |
| `GET /me/participations` | signed in | Events registered under the account's email |
| `GET /me/events/:slug` | signed in | Account view; `404` if the email has no registration there |
| `PATCH /me/tasks/:taskId` `{status}` | signed in | Only the account's own tasks, only if registered for that event |

The payload is whitelisted: never the registrant's answers, email or phone; nothing about other people. The portal takes on the
event's theme. Guests and outsiders get `404`, never `403`, so nothing is revealed.

## Frontend

`features/portal/`: `PortalDashboard.tsx` (the shared screen), `PortalPages.tsx` (`MeLayout`, `MyEventsPage`, `MyEventPage`,
`GuestPortalPage`), `portal.api.ts`. Routes: `/me`, `/me/events/:slug`. A signed-in person with no organization goes straight to
`/me`; everyone has a "My events" button on the workspace picker.

## Not built yet

Check-in duty tied to shifts, shift reminders, cloning shifts and portal settings with an event, email verification.
