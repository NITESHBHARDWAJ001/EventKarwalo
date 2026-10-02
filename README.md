# Event Karwalo

**Plan. Organize. Manage. Done.** - a configurable Event Operating System.

Two independent apps (not a monorepo, no shared code - each deploys on its own):

| Folder | Stack |
| --- | --- |
| `frontend/` | React, TypeScript, Vite, Tailwind v4, shadcn/ui, React Router, TanStack Query, Zustand, React Hook Form, Zod, dnd-kit, Dexie |
| `backend/` | Express, TypeScript, Prisma, PostgreSQL, Cloudinary |

See [docs/setup.md](docs/setup.md) to run it locally, [docs/rbac.md](docs/rbac.md) for permissions and assignments,
[docs/form-engine.md](docs/form-engine.md) for the form/data engine, [docs/public-page.md](docs/public-page.md)
for the public microsite and registration, [docs/qr-attendance.md](docs/qr-attendance.md) for QR passes,
check-in and offline sync, and [docs/certificates.md](docs/certificates.md) for certificates, feedback, analytics
and event cloning, [docs/android.md](docs/android.md) for the Capacitor Android app, and [docs/forms-sharing.md](docs/forms-sharing.md) for shareable forms, calculated fields and save-and-resume.

## Status

- Phase 1 - foundation, design tokens, theme engine, auth: done
- Phase 2 - organizations, RBAC, dynamic navigation: done, including custom org roles, a super-admin permission/system-role console, and multi-role member management (added post-Phase-8)
- Phase 3 - events, sub-events, guided creation, per-event modules, event-scoped access: done
- Phase 4 - form engine + builder, submissions, data collections + data table: done
- Phase 5 - tasks, generic assignments, schedule, announcements: done
- Phase 6 - public event page, branding, public registration + status lookup: done
- Phase 7 - QR passes, event-day check-in, offline scanning + sync, live dashboard: done
- Phase 8 - certificates (client-rendered, verifiable), feedback, analytics, event cloning: done

Public marketing site (no account needed), all under one layout in `frontend/src/features/marketing`: `/` landing,
`/features`, `/how-it-works`, `/events` (a searchable directory backed by `GET /public/events`, whitelisted fields only),
`/about`, `/faq`, `/privacy`, `/terms`, plus `/verify/:code`. The privacy and terms text is a sensible first draft: have it
reviewed before launch. On phones and in the Android app the workspace uses a bottom tab bar (4 tabs + a More sheet).

Event pages have a section-based builder: reorder sections, pick a template, one of 16 themes, and a top-bar or side-menu layout (see [docs/public-page.md](docs/public-page.md)).
Participants have a portal (`/me`, or the reference code as a guest) showing their pass, schedule, updates, certificate and, for volunteers, tasks; accounts are matched to registrations by email (see [docs/participant-portal.md](docs/participant-portal.md)).
Hackathons and competitions get **teams** (participants form them with a join code, or organizers do) and **judging** (rounds, weighted criteria, judges score from their own page, live leaderboard, results published to teams): see [docs/teams-judging.md](docs/teams-judging.md).
Forms can be shared with a link (`/f/:code`), have their own colours, calculated fields (live totals, recomputed by the server) and save-and-resume codes.

Accounts and organizations are self-serve: `/register` → create an organization (you become its admin) → Settings
(name, type, logo), People/Roles, and an Activity page that reads the audit log (`GET /organizations/:orgId/audit`,
`audit.view`). `/account` lets anyone change their name and password (changing it signs out their other devices).
Deliberately not built yet: email/notifications (invite-by-email, password reset), teams/judging, workflow engine.

All core phases from the master prompt are built. The service-provider marketplace stays out of the MVP by design
(`marketplace_enabled=false`, architecturally reserved but not built). What's next is open — polish, additional
audit-log UI, or whatever the next request calls for.

## Tests

```bash
cd backend
npm test            # unit tests (form engine, schedule, audiences, PATCH schemas, public config incl. feedback)
npm run test:api    # forms, tasks/schedule/announcements, public-page, QR/attendance, certificates/
                    # feedback/analytics/clone and custom-roles/permissions/multi-role API smoke tests
                    # (needs the server running and the demo seed loaded)

cd frontend
npm test            # unit tests (offline sync conflict resolution)
npm run build        # production build, needed to exercise the service worker / offline mode
```

Database changes: use `npx prisma migrate dev --name <name>`. Never point a shadow database at your real database.
