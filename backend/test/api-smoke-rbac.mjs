// API smoke test for custom roles, the permission catalog, system roles and multi-role member assignment.
// Needs the backend running on :4000 and the demo seed loaded:  node test/api-smoke-rbac.mjs
import { createRequire } from 'node:module';
const require = createRequire(new URL('../package.json', import.meta.url));
const { PrismaClient } = require('@prisma/client');
require('dotenv').config({ path: new URL('../.env', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1') });

const B = 'http://localhost:4000/api/v1';
let pass = 0, fail = 0;
const ok = (cond, label, extra = '') => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  -> ' + extra}`); };

async function call(method, path, token, body) {
  const res = await fetch(B + path, {
    method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, json, text };
}
const login = async (email) => (await call('POST', '/auth/login', null, { email, password: 'EventKarwalo@123' })).json.accessToken;
const prisma = new PrismaClient();

const [admin, manager, participant] = await Promise.all(['admin', 'manager', 'participant'].map((n) => login(`${n}@siet.edu`)));
const me = (await call('GET', '/auth/me', admin)).json;
const org = me.organizations[0].id;
const ev = (await call('GET', `/organizations/${org}/events`, admin)).json.events.find((e) => e.slug === 'siet-tech-fest-2026');
const membersBefore = (await call('GET', `/organizations/${org}/members`, admin)).json.members;
const participantId = membersBefore.find((m) => m.email === 'participant@siet.edu').id;

// ------------------------------------------------------------------ custom org role: create/validate
let r = await call('POST', `/organizations/${org}/roles`, admin, {
  name: 'Photo Volunteer', description: 'Takes photos during the event',
  grants: [{ permissionKey: 'schedule.view', scope: 'EVENT' }, { permissionKey: 'task.view', scope: 'ASSIGNED_ONLY' }],
});
ok(r.status === 201 && r.json.role.name === 'Photo Volunteer', 'org admin creates a custom role with a limited permission set', r.text);
const customRoleId = r.json.role.id;

r = await call('POST', `/organizations/${org}/roles`, manager, { name: 'Nope', grants: [{ permissionKey: 'task.view', scope: 'EVENT' }] });
ok(r.status === 403, 'event manager cannot create org roles (no role.create grant)');

r = await call('POST', `/organizations/${org}/roles`, admin, { name: 'Sneaky', grants: [{ permissionKey: 'platform.manage', scope: 'ORGANIZATION' }] });
ok(r.status === 403, 'org role cannot grant a platform-only permission', r.text);

r = await call('POST', `/organizations/${org}/roles`, admin, { name: 'Sneaky2', grants: [{ permissionKey: 'task.view', scope: 'GLOBAL' }] });
ok(r.status === 403, 'org role cannot grant GLOBAL scope', r.text);

r = await call('POST', `/organizations/${org}/roles`, admin, { name: 'Bad key', grants: [{ permissionKey: 'not.a.real.key', scope: 'EVENT' }] });
ok(r.status === 400, 'unknown permission key is rejected', r.text);

r = await call('POST', `/organizations/${org}/roles`, admin, { name: 'Photo Volunteer', grants: [{ permissionKey: 'task.view', scope: 'EVENT' }] });
ok(r.status === 409, 'duplicate role name in the same org is rejected', r.text);

r = await call('GET', `/organizations/${org}/roles`, admin);
const listed = r.json.roles.find((x) => x.id === customRoleId);
ok(listed && listed.editable === true, 'custom role is marked editable in the list', JSON.stringify(listed));
const orgAdminSystemRole = r.json.roles.find((x) => x.name === 'Organization Admin');
ok(orgAdminSystemRole && orgAdminSystemRole.editable === false, 'seeded system role is marked not editable');
ok(!r.json.roles.some((x) => x.name === 'Super Admin'), 'super_admin role stays hidden from the org role list');

// ------------------------------------------------------------------ update / delete guard
r = await call('PATCH', `/organizations/${org}/roles/${customRoleId}`, admin, { description: 'Updated description' });
ok(r.status === 200 && r.json.role.description === 'Updated description', 'org admin updates the custom role', r.text);

r = await call('PATCH', `/organizations/${org}/roles/${orgAdminSystemRole.id}`, admin, { description: 'hacked' });
ok(r.status === 404, 'a seeded system role is invisible (not just refused) through the org route — it belongs to no org', r.text);

// ------------------------------------------------------------------ multi-role assignment
r = await call('POST', `/organizations/${org}/members/${participantId}/roles`, admin, { roleId: customRoleId });
ok(r.status === 201, 'org admin assigns the custom role to an existing member', r.text);
const assignmentId = r.json.assignmentId;

r = await call('POST', `/organizations/${org}/members/${participantId}/roles`, admin, { roleId: customRoleId });
ok(r.status === 201 && r.json.assignmentId === assignmentId, 'assigning the same role again is idempotent, not a duplicate', r.text);

r = await call('GET', `/organizations/${org}/members`, admin);
const participantMember = r.json.members.find((m) => m.id === participantId);
ok(participantMember.roleAssignments.length >= 2, 'the member now holds more than one role at once', JSON.stringify(participantMember.roleAssignments));
ok(participantMember.roleAssignments.some((a) => a.roleId === customRoleId), 'the new assignment is visible on the member', JSON.stringify(participantMember.roleAssignments));

r = await call('POST', `/organizations/${org}/members/${participantId}/roles`, admin, { roleId: customRoleId, eventId: ev.id });
ok(r.status === 201, 'a role can also be assigned narrowed to one event', r.text);
const eventAssignmentId = r.json.assignmentId;
r = await call('GET', `/organizations/${org}/members`, admin);
const narrowed = r.json.members.find((m) => m.id === participantId).roleAssignments.find((a) => a.assignmentId === eventAssignmentId);
ok(narrowed?.eventName === ev.name, 'the event-narrowed assignment reports the event name', JSON.stringify(narrowed));

r = await call('POST', `/organizations/${org}/members/${participantId}/roles`, manager, { roleId: customRoleId });
ok(r.status === 403, 'event manager cannot assign roles to members (no user.update grant)');

r = await call('POST', `/organizations/${org}/members/${participantId}/roles`, admin, { roleId: customRoleId, eventId: 'not-a-real-event' });
ok(r.status === 400, "assigning a role narrowed to an event outside the org is rejected", r.text);

r = await call('DELETE', `/organizations/${org}/members/${participantId}/roles/${eventAssignmentId}`, admin);
ok(r.status === 204, 'org admin removes one of the two assignments', r.status);
r = await call('GET', `/organizations/${org}/members`, admin);
ok(!r.json.members.find((m) => m.id === participantId).roleAssignments.some((a) => a.assignmentId === eventAssignmentId), 'the removed assignment is gone, the other one remains');

// ------------------------------------------------------------------ delete guarded while in use
r = await call('DELETE', `/organizations/${org}/roles/${customRoleId}`, admin);
ok(r.status === 409, 'deleting a role someone still holds is refused', r.text);
r = await call('DELETE', `/organizations/${org}/members/${participantId}/roles/${assignmentId}`, admin);
ok(r.status === 204, 'remove the last holder', r.status);
r = await call('DELETE', `/organizations/${org}/roles/${customRoleId}`, admin);
ok(r.status === 204, 'now the unused custom role can be deleted', r.text);

// ------------------------------------------------------------------ add a brand-new member by email
const newEmail = `rbac-test-${Date.now()}@example.com`;
r = await call('POST', `/organizations/${org}/members`, admin, { roleId: (await call('GET', `/organizations/${org}/roles`, admin)).json.roles.find((x) => x.name === 'Volunteer').id, email: newEmail });
ok(r.status === 404, 'adding a member who has no account yet is refused, not silently created', r.text);

await call('POST', '/auth/register', null, { name: 'RBAC Test User', email: newEmail, password: 'EventKarwalo@123' });
const volunteerRoleId = (await call('GET', `/organizations/${org}/roles`, admin)).json.roles.find((x) => x.name === 'Volunteer').id;
r = await call('POST', `/organizations/${org}/members`, admin, { email: newEmail, roleId: volunteerRoleId });
ok(r.status === 201, 'org admin adds the now-registered account to the org with a first role', r.text);
const newUserId = r.json.userId;

const newUserToken = await login(newEmail);
const newUserMe = await call('GET', '/auth/me', newUserToken);
ok(newUserMe.json.organizations.some((o) => o.id === org), 'the newly added member now sees the org on their next /auth/me', r.text);

r = await call('GET', `/organizations/${org}/members`, admin);
ok(r.json.members.some((m) => m.id === newUserId && m.roleAssignments.length === 1), 'new member appears with exactly the one role they were given');

// ------------------------------------------------------------------ cross-org isolation for custom roles
const otherOrg = await prisma.organization.create({ data: { name: 'RBAC Isolation Test Org', slug: `rbac-iso-${Date.now()}` } });
const orgAdminRoleRow = await prisma.role.findFirst({ where: { orgId: null, key: 'org_admin' } });
const adminUserRow = await prisma.user.findUnique({ where: { email: 'admin@siet.edu' } });
await prisma.userRoleAssignment.create({ data: { userId: adminUserRow.id, roleId: orgAdminRoleRow.id, orgId: otherOrg.id } });

r = await call('POST', `/organizations/${org}/roles`, admin, { name: 'Isolation Probe', grants: [{ permissionKey: 'task.view', scope: 'ORGANIZATION' }] });
const isolationRoleId = r.json.role.id;
r = await call('PATCH', `/organizations/${otherOrg.id}/roles/${isolationRoleId}`, admin, { description: 'should not work' });
ok(r.status === 404, "a role created in one org cannot be edited through another org's URL, even by an admin of both", r.text);
r = await call('DELETE', `/organizations/${otherOrg.id}/roles/${isolationRoleId}`, admin);
ok(r.status === 404, "...nor deleted through it", r.text);
await call('DELETE', `/organizations/${org}/roles/${isolationRoleId}`, admin);

// ------------------------------------------------------------------ platform: permission catalog (super admin only)
const superAdmin = await login('superadmin@eventkarwalo.dev');
r = await call('GET', '/platform/permissions', admin);
ok(r.status === 403, 'org admin cannot view the platform permission catalog');
r = await call('GET', '/platform/permissions', superAdmin);
ok(r.status === 200 && r.json.permissions.some((p) => p.key === 'event.view'), 'super admin lists the full permission catalog', `${r.json.permissions?.length}`);

const newPermKey = `rbactest.probe${Date.now()}`;
r = await call('POST', '/platform/permissions', admin, { key: newPermKey });
ok(r.status === 403, 'org admin cannot create a new permission');
r = await call('POST', '/platform/permissions', superAdmin, { key: newPermKey, description: 'A throwaway permission for the smoke test' });
ok(r.status === 201 && r.json.permission.resource === 'rbactest', 'super admin adds a new permission key to the catalog', r.text);
const newPermId = r.json.permission.id;
r = await call('POST', '/platform/permissions', superAdmin, { key: newPermKey });
ok(r.status === 409, 'duplicate permission key is rejected');
r = await call('POST', '/platform/permissions', superAdmin, { key: 'not a valid key' });
ok(r.status === 400, 'malformed permission key is rejected', r.text);

// ------------------------------------------------------------------ platform: system roles (super admin only)
r = await call('POST', '/platform/roles', admin, { name: 'Nope', grants: [{ permissionKey: 'event.view', scope: 'GLOBAL' }] });
ok(r.status === 403, 'org admin cannot create a system role');
r = await call('POST', '/platform/roles', superAdmin, {
  name: 'Read-only Auditor', description: 'Sees everything, changes nothing',
  grants: [{ permissionKey: 'event.view', scope: 'GLOBAL' }, { permissionKey: newPermKey, scope: 'GLOBAL' }],
});
ok(r.status === 201, 'super admin creates a new system role using both a built-in and a custom permission', r.text);
const systemRoleId = r.json.role.id;

r = await call('GET', `/organizations/${org}/roles`, admin);
ok(r.json.roles.some((x) => x.id === systemRoleId), 'the new system role is immediately visible from every organization');

r = await call('GET', '/platform/roles', superAdmin);
ok(r.json.roles.some((x) => x.name === 'Super Admin' && x.editable === false), 'Super Admin itself is listed but not editable');
ok(r.json.roles.some((x) => x.id === systemRoleId && x.editable === true), 'the freshly created system role is editable');

r = await call('PATCH', `/platform/roles/${systemRoleId}`, superAdmin, { name: 'Read-only Auditor (renamed)' });
ok(r.status === 200 && r.json.role.name === 'Read-only Auditor (renamed)', 'super admin renames the system role', r.text);

r = await call('PATCH', '/platform/roles/' + (await prisma.role.findFirst({ where: { key: 'volunteer' } })).id, superAdmin, { name: 'hacked' });
ok(r.status === 403, 'a seeded system role cannot be edited even by the platform route');

r = await call('DELETE', `/platform/permissions/${newPermId}`, superAdmin);
ok(r.status === 409, 'a permission still granted by a role cannot be deleted', r.text);
r = await call('DELETE', `/platform/roles/${systemRoleId}`, superAdmin);
ok(r.status === 204, 'super admin deletes the test system role', r.status);
r = await call('DELETE', `/platform/permissions/${newPermId}`, superAdmin);
ok(r.status === 204, 'now the unused custom permission can be deleted too', r.status);

r = await call('GET', `/organizations/${org}/roles`, admin);
ok(!r.json.roles.some((x) => x.id === systemRoleId), 'the deleted system role is gone from every organization');

// ------------------------------------------------------------------ cleanup
await prisma.userRoleAssignment.deleteMany({ where: { userId: adminUserRow.id, orgId: otherOrg.id } });
await prisma.organization.delete({ where: { id: otherOrg.id } });
await prisma.userRoleAssignment.deleteMany({ where: { userId: newUserId, orgId: org } });
await prisma.organizationMember.deleteMany({ where: { userId: newUserId, orgId: org } });
await prisma.refreshToken.deleteMany({ where: { userId: newUserId } });
await prisma.user.delete({ where: { id: newUserId } });

const leftoverRoles = await prisma.role.count({ where: { name: { in: ['Photo Volunteer', 'Isolation Probe', 'Read-only Auditor', 'Read-only Auditor (renamed)'] } } });
const leftoverPerms = await prisma.permission.count({ where: { key: newPermKey } });
const leftoverOrgs = await prisma.organization.count({ where: { slug: otherOrg.slug } });
const leftoverUser = await prisma.user.count({ where: { email: newEmail } });
ok(leftoverRoles === 0 && leftoverPerms === 0 && leftoverOrgs === 0 && leftoverUser === 0, 'cleanup removed every role/permission/org/user this test created', `roles=${leftoverRoles} perms=${leftoverPerms} orgs=${leftoverOrgs} user=${leftoverUser}`);

await prisma.$disconnect();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail > 0 ? 1 : 0);
