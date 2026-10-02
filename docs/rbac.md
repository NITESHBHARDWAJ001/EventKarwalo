# RBAC, scopes and assignments

## Model

`User` ≠ `Role`. A user holds roles through `UserRoleAssignment (user, role, org?, event?, subEvent?)` — one row
per role held, so a person can hold several roles at once, each optionally narrowed to one event. A role is a set
of `RolePermission (permission, scope)`. System roles have `org_id = NULL, is_system = true` (the 7 seeded from
`backend/src/modules/rbac/system-roles.ts`, plus any a super admin creates at runtime); organizations can add their
own roles too (`org_id` set).

## Managing roles and permissions (write side)

Three actors, three surfaces, same underlying model (`roles.service.ts`):

- **Org admin** (`role.create/update/delete`, `ORGANIZATION` scope) — builds custom roles for their own org from
  `GET /organizations/:orgId/permissions` (the catalog **minus** platform-only actions — see below), via
  `POST/PATCH/DELETE /organizations/:orgId/roles`. Frontend: Roles & access → New role.
- **Super admin** (same keys, `GLOBAL` scope, reached through routes with no `:orgId`) — manages the full
  permission catalog (`GET/POST/DELETE /platform/permissions`) and system roles usable by every organization
  (`GET/POST/PATCH/DELETE /platform/roles`). Frontend: Platform admin (only they see this nav item —
  `permission: PLATFORM_MANAGE`). A brand-new permission key has **no effect** until a developer adds a
  `requirePermission()` check for it somewhere; the catalog is a menu roles can be built from, not itself
  enforcement.
- **Assigning a role to a person** is a separate action from defining the role (`user.create` to add a new member
  by email, `user.update` to assign/remove roles on an existing one — `POST/DELETE
  .../members/:userId/roles[/:assignmentId]`). Adding a member looks up an **existing** account by email; there is
  no invite-by-email flow, so they must have already run `/auth/register` themselves. Multi-role is just calling
  assign more than once — each call is its own `UserRoleAssignment` row, optionally narrowed to one event.

Guardrails enforced in `roles.service.ts`, not just the UI:

- An org-scoped role can never grant a `PLATFORM_ONLY` permission (`system-roles.ts`) or `GLOBAL` scope — only a
  system role can. Checked server-side regardless of what the client sends.
- The 7 seeded system roles (`Role.key` set) are visible everywhere but **immutable** through this API — editing
  them would just be reverted by the next `prisma db seed`. Only roles created at runtime (`key: null`) are
  editable/deletable. A seeded role fetched through an org's own `/roles/:id` route 404s rather than 403 — it
  belongs to no org, so the org route can't even see it, regardless of the caller's permissions.
- Deleting a role or a permission still in use is refused (409), not cascaded — remove the holders first.
- `super_admin` itself never appears in an org's assignable-role list, so an org-scoped assignment can't
  accidentally grant it; promoting someone to super admin isn't exposed anywhere in this UI.
- A role visible to an org (`rolesVisibleToOrg()`) is its own roles **plus** every system role except
  `super_admin` — including ones a super admin creates later with no `key` at all. Watch for the SQL NULL trap
  here: `key: { not: 'super_admin' }` alone silently drops rows where `key IS NULL`, since SQL's `<>` never
  matches NULL. The fix is an explicit `OR: [{ key: null }, { key: { not: 'super_admin' } }]`.

## Enforcement (backend is authoritative)

Every protected route runs `requirePermission(key)`, which calls `authorize(user, key, {orgId, eventId, subEventId})`.
Org / event ids come from the **URL params**, never the body, and handlers re-check that the event belongs to the org
(`eventInOrg`) so an id from another tenant is a 404.

Frontend checks (`can`, `canAny`, `assignedOnly`, `<Can>`, nav filtering) exist only to decide what to *show*.

## Scopes

| Scope | Meaning |
| --- | --- |
| `GLOBAL` | Platform-wide (Super Admin). Only valid on a platform-level assignment (`org_id = NULL`). |
| `ORGANIZATION` | Everything in the organization. |
| `EVENT` | Only events the assignment is narrowed to (`eventId`). |
| `SUB_EVENT` | Only the sub-event the assignment is narrowed to. |
| `ASSIGNED_ONLY` | Only records the user is *assigned* to (e.g. a volunteer's own tasks). |

`authorize()` returns `{ allowed, assignedOnly }`. When `assignedOnly` is true the handler **must** narrow the data:

- **Tasks:** listing is restricted to tasks the user is assigned to (no filter or search can widen it); opening someone
  else's task returns 404; an assigned user may change **only `status`**, anything else is 403.

## Generic assignments

One table, `Assignment (assignee USER|RECORD, target TASK|SUB_EVENT|RECORD, role)`, covers every "X is assigned to Y":

- staff → task, speaker / judge / host / volunteer → session or sub-event (`role`),
- and, by using `RECORD` on either side, participant → team and similar links between collection rows.

Assignees supplied by a client are always verified as organization members *before* anything is written.
`ASSIGNED_ONLY` scope is derived from this table (`assignedTargetIds`).

## Announcements audience

`EVERYONE | PARTICIPANTS | VOLUNTEERS | JUDGES | SPEAKERS | SUB_EVENT`. Anyone who can manage announcements
(`announcement.create/update/publish`) sees everything; everyone else sees only **live** announcements addressed to their
role(s) or sub-event assignments (`audience.ts`, unit-tested).

## Schedule conflicts

The schedule is the event's sub-events viewed by time, room and people. `findConflicts()` flags two items that overlap in
the same room (case-insensitive) or one person assigned to two overlapping items. Back-to-back items don't conflict.

## Modules

Turning a module off for an event (`tasks_enabled`, `schedule_enabled`, `announcements_enabled`, `forms_enabled`)
hides its tabs **and** makes its API return 403.

## Appearance (platform and organization themes)

Themes resolve **platform -> organization -> event**, each level a partial override of controlled tokens (colours, fonts,
corners, light/dark; never CSS). Stored in `ThemeConfig` (`level`, `ownerId`).

| Who | Where | API | Permission |
| --- | --- | --- | --- |
| Super admin | Platform admin -> Appearance | `GET/PUT/DELETE /platform/theme` | `platform.manage` |
| Org admin | Organization settings -> Appearance | `GET/PUT/DELETE /organizations/:orgId/theme` | `organization.update` |
| Event organizer | Event -> Public page -> Branding | `.../public-page/theme` | `event.update` |

An org's theme styles its workspace (including dark mode) and is the starting point for its event pages; "Use the platform
default" deletes the override. All changes are audited.
