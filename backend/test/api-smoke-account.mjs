// API smoke test for sign-up -> create organization -> org settings -> audit log -> profile / password.
// Needs the backend on :4000 and the demo seed loaded:  node test/api-smoke-account.mjs
import { createRequire } from 'node:module';
const require = createRequire(new URL('../package.json', import.meta.url));
const { PrismaClient } = require('@prisma/client');
require('dotenv').config({ path: new URL('../.env', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1') });

const B = 'http://localhost:4000/api/v1';
let pass = 0, fail = 0;
const ok = (cond, label, extra = '') => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  -> ' + extra}`); };
async function call(method, path, token, body) {
  const res = await fetch(B + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text(); let json; try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, json, text };
}
const login = async (email, password = 'EventKarwalo@123') => (await call('POST', '/auth/login', null, { email, password })).json.accessToken;
const prisma = new PrismaClient();

const email = `acct-test-${Date.now()}@example.com`;
let r = await call('POST', '/auth/register', null, { name: 'Acct Tester', email, password: 'EventKarwalo@123' });
ok(r.status === 201 && r.json.accessToken, 'a new user can sign up', r.text);
const token = r.json.accessToken;
const userId = r.json.user.id;

r = await call('GET', '/auth/me', token);
ok(r.json.organizations.length === 0, 'a brand-new account belongs to no organization yet');

ok((await call('POST', '/organizations', null, { name: 'Nope' })).status === 401, 'creating an org requires sign-in');
ok((await call('POST', '/organizations', token, { name: 'x' })).status === 400, 'org name is validated');
r = await call('POST', '/organizations', token, { name: 'Acct Test Society', type: 'COMMUNITY' });
ok(r.status === 201 && r.json.organization.slug === 'acct-test-society', 'signed-in user creates an organization', r.text);
const org = r.json.organization;
r = await call('POST', '/organizations', token, { name: 'Acct Test Society', type: 'NGO' });
ok(r.status === 201 && r.json.organization.slug === 'acct-test-society-2', 'a duplicate name gets its own unique slug', r.text);
const org2 = r.json.organization;

r = await call('GET', '/auth/me', token);
ok(r.json.organizations.length === 2, 'the creator now sees both organizations');
r = await call('GET', `/organizations/${org.id}/context`, token);
ok(r.status === 200 && r.json.permissions.some((p) => p.key === 'role.create'), 'the creator is an organization admin', r.text.slice(0, 120));
const adminToken = await login('admin@siet.edu');
const managerToken = await login('manager@siet.edu');
const seedOrg = (await call('GET', '/auth/me', adminToken)).json.organizations.find((o) => o.slug === 'siet');
ok((await call('GET', `/organizations/${seedOrg.id}/members`, token)).status === 403, 'the new admin cannot see another organization\'s people');

r = await call('PATCH', `/organizations/${org.id}`, token, { name: 'Acct Test Society Renamed', type: 'NGO' });
ok(r.status === 200 && r.json.organization.name === 'Acct Test Society Renamed' && r.json.organization.slug === 'acct-test-society', 'org admin renames the organization (slug stays stable)', r.text);
ok((await call('PATCH', `/organizations/${org.id}`, token, { logoUrl: 'https://evil.example.com/x.png' })).status === 400, 'logo must be one of our own Cloudinary uploads');
r = await call('PATCH', `/organizations/${org.id}`, token, { logoUrl: 'https://res.cloudinary.com/demo/image/upload/logo.png' });
ok(r.status === 200 && r.json.organization.logoUrl?.includes('cloudinary'), 'a Cloudinary logo is accepted', r.text);
ok((await call('PATCH', `/organizations/${seedOrg.id}`, token, { name: 'Hijacked' })).status === 403, 'cannot edit someone else\'s organization');
ok((await call('PATCH', `/organizations/${seedOrg.id}`, managerToken, { name: 'Hijacked' })).status === 403, 'an event manager cannot edit the organization');

r = await call('GET', `/organizations/${org.id}/audit`, token);
ok(r.status === 200 && r.json.items.some((a) => a.action === 'organization.created' && a.actor?.email === email), 'the audit log records who created the organization', r.text.slice(0, 200));
ok(r.json.items.some((a) => a.action === 'organization.updated'), 'and every later change');
ok(r.json.entities.includes('organization'), 'audit reports which entity types exist (for the filter)');
r = await call('GET', `/organizations/${org.id}/audit?q=updated&pageSize=1`, token);
ok(r.json.items.length === 1 && r.json.items[0].action.includes('updated') && r.json.total >= 2, 'audit search + paging work', r.text.slice(0, 200));
ok((await call('GET', `/organizations/${org.id}/audit?pageSize=500`, token)).status === 400, 'page size is capped');
ok((await call('GET', `/organizations/${seedOrg.id}/audit`, token)).status === 403, 'cannot read another organization\'s audit log');
ok((await call('GET', `/organizations/${seedOrg.id}/audit`, managerToken)).status === 403, 'an event manager cannot read the audit log');
r = await call('GET', `/organizations/${seedOrg.id}/audit`, adminToken);
ok(r.status === 200 && r.json.items.every((a) => a.entity), 'SIET\'s own admin can read theirs');

r = await call('PATCH', '/auth/me', token, { name: 'Acct Renamed' });
ok(r.status === 200 && r.json.user.name === 'Acct Renamed', 'a user can change their display name', r.text);
ok((await call('PATCH', '/auth/me', token, { name: 'x' })).status === 400, 'display name is validated');
ok((await call('POST', '/auth/change-password', token, { currentPassword: 'wrong-password', newPassword: 'NewPassw0rd!' })).status === 400, 'wrong current password is refused');
ok((await call('POST', '/auth/change-password', token, { currentPassword: 'EventKarwalo@123', newPassword: 'EventKarwalo@123' })).status === 400, 'new password must differ');
ok((await call('POST', '/auth/change-password', token, { currentPassword: 'EventKarwalo@123', newPassword: 'short' })).status === 400, 'new password length is validated');
ok((await call('POST', '/auth/change-password', token, { currentPassword: 'EventKarwalo@123', newPassword: 'NewPassw0rd!' })).status === 204, 'password is changed');
ok((await call('POST', '/auth/login', null, { email, password: 'EventKarwalo@123' })).status === 401, 'the old password no longer works');
ok((await call('POST', '/auth/login', null, { email, password: 'NewPassw0rd!' })).status === 200, 'the new password works');

// ------------------------------------------------------------------ org profile + public organization directory
r = await call('PATCH', `/organizations/${org.id}`, token, { description: 'A society for tests', website: 'https://example.org', city: 'Pune' });
ok(r.status === 200 && r.json.organization.city === 'Pune' && r.json.organization.website === 'https://example.org', 'org admin sets a public profile (description, website, city)', r.text);
ok((await call('PATCH', `/organizations/${org.id}`, token, { website: 'http://insecure.example.org' })).status === 400, 'website must be https');
ok((await call('PATCH', `/organizations/${org.id}`, token, { website: 'javascript:alert(1)' })).status === 400, 'javascript: links are rejected');
r = await call('GET', '/public/organizations', null);
ok(r.status === 200 && r.json.organizations.some((o) => o.slug === 'siet'), 'the public directory lists an organization that has a public event', r.text.slice(0, 160));
ok(!r.json.organizations.some((o) => o.slug === org.slug), 'an organization with nothing public is NOT listed');
ok(r.json.organizations.every((o) => !('id' in o) && !('isActive' in o)), 'directory entries carry no internal ids');
ok((await call('GET', `/public/organizations/${org.slug}`, null)).status === 404, 'and has no public profile page either');
r = await call('GET', '/public/organizations/siet', null);
ok(r.status === 200 && r.json.organization.slug === 'siet' && r.json.events.some((e) => e.slug === 'siet-tech-fest-2026'), 'a public organization profile lists its public events', r.text.slice(0, 160));
ok(!JSON.stringify(r.json).includes('publicConfig') && !('id' in r.json.organization), 'profile exposes whitelisted fields only');
ok((await call('GET', '/public/organizations?q=zzz-none', null)).json.organizations.length === 0, 'directory search filters');
ok((await call('GET', '/public/organizations/does-not-exist', null)).status === 404, 'unknown organization -> 404');

// cleanup
await prisma.organization.deleteMany({ where: { id: { in: [org.id, org2.id] } } });
await prisma.auditLog.deleteMany({ where: { actorId: userId } });
await prisma.user.delete({ where: { id: userId } });
const left = (await prisma.organization.count({ where: { slug: { startsWith: 'acct-test-society' } } })) + (await prisma.user.count({ where: { email } }));
ok(left === 0, 'cleanup removed everything this test created', `${left}`);
await prisma.$disconnect();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail > 0 ? 1 : 0);
