// API smoke test for the super admin's platform area: overview numbers, organizations, users (deactivate really blocks sign-in),
// feature switches and the platform-wide activity log. Needs the backend on :4000 and the demo seed:  node test/api-smoke-platform.mjs
// Creates its own user and restores everything it changes.
import { createRequire } from 'node:module';
const require = createRequire(new URL('../package.json', import.meta.url));
const { PrismaClient } = require('@prisma/client');
require('dotenv').config({ path: new URL('../.env', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1') });

const B = 'http://localhost:4000/api/v1';
let pass = 0, fail = 0;
const ok = (cond, label, extra = '') => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  -> ' + extra}`); };
async function call(method, path, token, body) {
  const res = await fetch(B + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, json, text };
}
const prisma = new PrismaClient();
const stamp = Date.now();
const email = `plat-user-${stamp}@test.dev`;
const sa = (await call('POST', '/auth/login', null, { email: 'superadmin@eventkarwalo.dev', password: 'EventKarwalo@123' })).json.accessToken;
const saId = (await call('GET', '/auth/me', sa)).json.user.id;
const flagsBefore = (await call('GET', '/platform/feature-flags', sa)).json.flags;
const rowsBefore = await prisma.featureFlag.findMany({ where: { level: 'PLATFORM', ownerId: null } });
let orgToRestore = null;

try {
  const reg = await call('POST', '/auth/register', null, { email, password: 'Plat@12345', name: `Plat Tester ${String(stamp).slice(-4)}` });
  const tok = reg.json.accessToken;
  const userId = (await call('GET', '/auth/me', tok)).json.user.id;

  // ---------------------------------------------------------------- who may use it
  for (const p of ['/platform/overview', '/platform/organizations', '/platform/users', '/platform/feature-flags', '/platform/activity']) {
    ok((await call('GET', p, null)).status === 401, `${p}: needs a login`);
    ok((await call('GET', p, tok)).status === 403, `${p}: a normal user is refused`);
  }
  ok((await call('PUT', '/platform/feature-flags', tok, { key: 'marketplace_enabled', enabled: true })).status === 403, 'a normal user cannot change a switch');
  ok((await call('PATCH', `/platform/users/${userId}`, tok, { isActive: false })).status === 403, 'a normal user cannot deactivate people');

  // ---------------------------------------------------------------- overview
  let r = await call('GET', '/platform/overview', sa);
  const o = r.json;
  ok(r.status === 200 && o.totals && o.marketplace && Array.isArray(o.attention) && Array.isArray(o.signups), 'overview loads', r.text.slice(0, 200));
  ok(o.signups.length === 14 && o.signups.at(-1).count >= 1, 'signups: 14 days, today includes the new user', JSON.stringify(o.signups.slice(-2)));
  ok(o.totals.users === (await prisma.user.count({ where: { isActive: true } })), 'active users match the database');
  ok(o.totals.organizations === (await prisma.organization.count({ where: { isActive: true } })), 'active organizations match the database');
  ok(o.totals.events === (await prisma.event.count()), 'events match the database');
  const mk = (await call('GET', '/platform/marketplace', sa)).json;
  ok(o.marketplace.vendors.pending === (mk.counts.PENDING ?? 0) && o.marketplace.vendors.active === (mk.counts.ACTIVE ?? 0), 'vendor counts match the marketplace page', JSON.stringify(o.marketplace.vendors));
  ok(o.attention.map((a) => a.key).join() === 'vendors,reports,disputes,payouts' && o.attention.every((a) => typeof a.count === 'number' && a.to.startsWith('marketplace')), 'attention queues each point at a marketplace page');
  ok(o.attention.find((a) => a.key === 'reports').count === mk.reportsOpen, 'open reports match the marketplace page');
  ok(Array.isArray(o.recentOrganizations) && o.recentOrganizations.length > 0 && 'members' in o.recentOrganizations[0], 'recent organizations are listed with counts');

  // ---------------------------------------------------------------- organizations
  r = await call('GET', '/platform/organizations', sa);
  const orgs = r.json.organizations;
  ok(r.status === 200 && orgs.length === (await prisma.organization.count()), 'organizations: all listed');
  const demo = orgs.find((x) => x.slug === 'sharma-ji') ?? orgs[orgs.length - 1];
  ok(demo && typeof demo.members === 'number' && typeof demo.events === 'number', 'each organization has member and event counts');
  r = await call('GET', `/platform/organizations?q=${encodeURIComponent(demo.name.slice(0, 5))}`, sa);
  ok(r.json.organizations.some((x) => x.id === demo.id) && r.json.organizations.length <= orgs.length, 'organizations: search finds it');
  ok((await call('GET', `/platform/organizations?q=${'x'.repeat(100)}`, sa)).status === 400, 'organizations: over-long search rejected');
  ok((await call('PATCH', '/platform/organizations/nope', sa, { isActive: false })).status === 404, 'unknown organization is 404');
  ok((await call('PATCH', `/platform/organizations/${demo.id}`, sa, { isActive: 'no' })).status === 400, 'organization: bad body rejected');
  orgToRestore = { id: demo.id, was: demo.isActive };
  ok((await call('PATCH', `/platform/organizations/${demo.id}`, sa, { isActive: false })).status === 204, 'deactivate an organization');
  ok((await prisma.organization.findUnique({ where: { id: demo.id } })).isActive === false, 'it is inactive in the database');
  ok((await call('GET', '/platform/overview', sa)).json.totals.organizationsInactive >= 1, 'overview counts it as inactive');
  ok((await call('PATCH', `/platform/organizations/${demo.id}`, sa, { isActive: true })).status === 204, 'restore it');
  ok(await prisma.auditLog.count({ where: { orgId: demo.id, action: { in: ['organization.deactivated', 'organization.restored'] }, actorId: saId } }) >= 2, 'both changes are in the audit log');

  // ---------------------------------------------------------------- users
  r = await call('GET', `/platform/users?q=${encodeURIComponent(email)}`, sa);
  ok(r.status === 200 && r.json.total === 1 && r.json.users[0].email === email && r.json.users[0].isActive === true, 'users: search by email finds exactly one', r.text.slice(0, 200));
  r = await call('GET', '/platform/users?page=1', sa);
  ok(r.json.users.length <= r.json.pageSize && r.json.total >= r.json.users.length, 'users: paged');
  ok((await call('GET', '/platform/users?page=0', sa)).status === 400, 'users: page 0 rejected');
  ok((await call('PATCH', `/platform/users/${saId}`, sa, { isActive: false })).status === 400, 'you cannot deactivate yourself');
  ok((await call('PATCH', '/platform/users/nope', sa, { isActive: false })).status === 404, 'unknown user is 404');
  ok((await call('PATCH', `/platform/users/${userId}`, sa, { isActive: false })).status === 204, 'deactivate a user');
  ok((await call('POST', '/auth/login', null, { email, password: 'Plat@12345' })).status === 401, 'a deactivated user cannot sign in');
  ok(await prisma.refreshToken.count({ where: { userId } }) === 0, 'their sessions are ended');
  ok((await call('GET', `/platform/users?q=${encodeURIComponent(email)}`, sa)).json.users[0].isActive === false, 'the list shows them as inactive');
  ok((await call('PATCH', `/platform/users/${userId}`, sa, { isActive: true })).status === 204, 'reactivate');
  ok((await call('POST', '/auth/login', null, { email, password: 'Plat@12345' })).status === 200, 'they can sign in again');
  ok(await prisma.auditLog.count({ where: { entityId: userId, action: { in: ['user.deactivated', 'user.reactivated'] } } }) === 2, 'user changes are audited');

  // ---------------------------------------------------------------- feature switches
  const flags = flagsBefore;
  ok(flags.length === 14 && flags.every((f) => f.label && f.group && f.hint && typeof f.enabled === 'boolean' && typeof f.default === 'boolean'), 'switches: 14, each with a name, group and hint');
  ok(flags.some((f) => f.key === 'marketplace_enabled' && f.group === 'Marketplace'), 'marketplace is among them');
  ok((await call('PUT', '/platform/feature-flags', sa, { key: 'not_a_flag', enabled: true })).status === 400, 'unknown switch rejected');
  ok((await call('PUT', '/platform/feature-flags', sa, { key: 'qr_enabled', enabled: 'yes' })).status === 400, 'non-boolean rejected');
  const mkBefore = flags.find((f) => f.key === 'marketplace_enabled').enabled;
  r = await call('PUT', '/platform/feature-flags', sa, { key: 'marketplace_enabled', enabled: !mkBefore });
  ok(r.status === 200 && r.json.flags.find((f) => f.key === 'marketplace_enabled').enabled === !mkBefore && r.json.flags.find((f) => f.key === 'marketplace_enabled').customized, 'flip the marketplace switch', r.text.slice(0, 120));
  ok((await call('GET', '/public/marketplace')).json.enabled === !mkBefore, 'the public site sees the change straight away');
  ok((await call('GET', '/platform/overview', sa)).json.marketplace.enabled === !mkBefore, 'the overview shows it too');
  await call('PUT', '/platform/feature-flags', sa, { key: 'marketplace_enabled', enabled: mkBefore });
  ok((await call('GET', '/public/marketplace')).json.enabled === mkBefore, 'and back');
  ok(await prisma.auditLog.count({ where: { action: 'platform.flag_changed', entityId: 'marketplace_enabled', actorId: saId, createdAt: { gte: new Date(stamp) } } }) === 2, 'switch changes are audited');

  // ---------------------------------------------------------------- activity
  r = await call('GET', '/platform/activity', sa);
  ok(r.status === 200 && r.json.items.length > 0 && r.json.items.length <= r.json.pageSize && r.json.total >= r.json.items.length, 'activity: newest first, paged', r.text.slice(0, 160));
  ok(r.json.items.every((x, i, a) => i === 0 || new Date(a[i - 1].createdAt) >= new Date(x.createdAt)), 'activity: in time order');
  ok(r.json.items.some((x) => x.action === 'platform.flag_changed' && x.actor?.email === 'superadmin@eventkarwalo.dev'), 'activity: shows who changed a switch');
  r = await call('GET', '/platform/activity?entity=FeatureFlag', sa);
  ok(r.json.items.length > 0 && r.json.items.every((x) => x.entity === 'FeatureFlag'), 'activity: filter by type');
  r = await call('GET', `/platform/activity?q=${encodeURIComponent('user.deactivated')}`, sa);
  ok(r.json.items.length >= 1 && r.json.items.every((x) => /user\.deactivated/i.test(x.action)), 'activity: search by action');
  ok((await call('GET', '/platform/activity?page=0', sa)).status === 400, 'activity: page 0 rejected');
} finally {
  // put back exactly what was there
  await prisma.featureFlag.deleteMany({ where: { level: 'PLATFORM', ownerId: null } });
  if (rowsBefore.length) await prisma.featureFlag.createMany({ data: rowsBefore.map(({ id, ...x }) => ({ id, ...x })) });
  if (orgToRestore) await prisma.organization.update({ where: { id: orgToRestore.id }, data: { isActive: orgToRestore.was } });
  await prisma.user.deleteMany({ where: { email } });
  await prisma.$disconnect();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
