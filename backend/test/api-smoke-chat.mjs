// API smoke test for vendor chat: starting threads, access control, unread, polling, and the contact-details guard.
// Needs the backend on :4000 and the demo seed loaded:  node test/api-smoke-chat.mjs
// Creates its own users and vendor and removes them at the end; puts the marketplace flag back.
import { createRequire } from 'node:module';
import { useRules } from './_rules.mjs';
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
const emails = ['vendor', 'cust', 'other'].map((n) => `chat-${n}-${stamp}@test.dev`);
const sa = (await call('POST', '/auth/login', null, { email: 'superadmin@eventkarwalo.dev', password: 'EventKarwalo@123' })).json.accessToken;
const restoreRules = await useRules(sa);
const flagBefore = (await call('GET', '/platform/marketplace', sa)).json.enabled;

try {
  await call('PUT', '/platform/marketplace', sa, { enabled: true });
  const tokens = [];
  for (const email of emails) tokens.push((await call('POST', '/auth/register', null, { email, password: 'Chat@12345', name: email.split('-')[1] })).json.accessToken);
  const [vendorTok, custTok, otherTok] = tokens;

  const cats = (await call('GET', '/vendors/categories', vendorTok)).json.categories;
  const vendor = (await call('POST', '/vendors', vendorTok, { businessName: `Chat Test Studio ${String(stamp).slice(-4)}`, categoryIds: [cats[0].id] })).json.vendor;

  // Not public yet: cannot be messaged.
  ok((await call('POST', '/conversations', custTok, { vendorSlug: vendor.slug })).status === 404, 'cannot message a vendor who is not live');
  await call('PATCH', `/platform/marketplace/vendors/${vendor.id}`, sa, { status: 'ACTIVE' });

  ok((await call('GET', '/conversations')).status === 401, 'chat needs a login');
  ok((await call('POST', '/conversations', vendorTok, { vendorSlug: vendor.slug })).status === 400, 'a vendor cannot message their own profile');

  // The guard
  const refused = [
    'call me on 9876543210', 'my number is 98765 43210', 'nine eight seven six five four three two one zero', 'mail raj@gmail.com',
    'check www.mysite.in', 'ping me on whatsapp', 'follow @rajphotos',
  ];
  for (const body of refused) {
    const r = await call('POST', '/conversations', custTok, { vendorSlug: vendor.slug, message: body });
    ok(r.status === 400 && r.json.error.code === 'CONTACT_DETAILS', `refused: "${body}"`, r.text.slice(0, 100));
  }
  ok((await prisma.conversation.count({ where: { vendorId: vendor.id } })) === 0, 'a refused first message creates no conversation');
  ok((await prisma.contactFlag.count({ where: { vendorId: vendor.id } })) === refused.length, 'each refusal is logged for the admin');
  ok((await prisma.auditLog.count({ where: { action: 'chat.contact_strikes', entityId: vendor.id } })) === 1, 'three strikes raise an audit alert once');

  // A normal conversation
  let r = await call('POST', '/conversations', custTok, { vendorSlug: vendor.slug, message: 'Hi, are you free on 12 Nov for a college fest? Budget around 40000.' });
  ok(r.status === 201 && r.json.id, 'customer starts a thread with a first message', r.text);
  const cid = r.json.id;
  const again = await call('POST', '/conversations', custTok, { vendorSlug: vendor.slug });
  ok(again.json.id === cid, 'starting again reopens the same thread');
  ok((await prisma.conversation.count({ where: { vendorId: vendor.id } })) === 1, 'one thread per customer and vendor');

  // Access control
  ok((await call('GET', `/conversations/${cid}`, otherTok)).status === 404, 'a stranger cannot read the thread');
  ok((await call('POST', `/conversations/${cid}/messages`, otherTok, { body: 'hello' })).status === 404, 'a stranger cannot post to it');
  ok((await call('GET', '/conversations?as=customer', otherTok)).json.conversations.length === 0, 'a stranger sees nothing in their list');

  // Unread bookkeeping
  let vlist = (await call('GET', '/conversations?as=vendor', vendorTok)).json.conversations;
  ok(vlist.length === 1 && vlist[0].unread === true && vlist[0].with.name === 'cust', 'vendor sees it unread, with the customer name', JSON.stringify(vlist));
  ok((await call('GET', '/conversations/unread', vendorTok)).json.vendor === 1, 'vendor unread count is 1');
  const opened = await call('GET', `/conversations/${cid}`, vendorTok);
  ok(opened.json.role === 'vendor' && opened.json.messages.length === 1 && opened.json.messages[0].mine === false, 'vendor opens the thread: role + message', opened.text.slice(0, 200));
  ok(!opened.text.includes('senderId'), 'internal sender ids are not exposed');
  ok((await call('GET', '/conversations/unread', vendorTok)).json.vendor === 0, 'opening it marks it read');

  // Reply, polling
  const lastId = opened.json.messages[0].id;
  r = await call('POST', `/conversations/${cid}/messages`, vendorTok, { body: 'Yes, free. Happy to quote. What is the venue and number of guests?' });
  ok(r.status === 201 && r.json.message.mine === true, 'vendor replies');
  ok((await call('POST', `/conversations/${cid}/messages`, vendorTok, { body: 'Pay me directly on UPI: raj@okaxis' })).status === 400, 'vendor is refused too when sharing payment details');
  ok((await call('POST', `/conversations/${cid}/messages`, vendorTok, { body: '   ' })).status === 400, 'empty message is refused');
  ok((await call('POST', `/conversations/${cid}/messages`, vendorTok, { body: 'x'.repeat(2001) })).status === 400, 'over-long message is refused');
  const clist = (await call('GET', '/conversations', custTok)).json.conversations;
  ok(clist[0].unread === true && clist[0].with.name.startsWith('Chat Test Studio') && clist[0].last.mine === false, 'customer sees the reply as unread');
  const poll = await call('GET', `/conversations/${cid}?after=${lastId}`, custTok);
  ok(poll.json.messages.length === 1 && poll.json.messages[0].body.startsWith('Yes, free'), 'polling with ?after returns only newer messages', poll.text.slice(0, 200));
  const poll2 = await call('GET', `/conversations/${cid}?after=${poll.json.messages[0].id}`, custTok);
  ok(poll2.json.messages.length === 0, 'nothing new -> empty');
  ok((await call('GET', '/conversations/unread', custTok)).json.customer === 0, 'customer count back to 0 after opening');

  // Moderation
  const admin = (await call('GET', '/platform/marketplace/vendors?status=ACTIVE', sa)).json.vendors.find((v) => v.id === vendor.id);
  ok(admin._count.contactFlags >= 7 && admin._count.conversations === 1, 'admin list shows flag and conversation counts', JSON.stringify(admin._count));
  await call('PATCH', `/platform/marketplace/vendors/${vendor.id}`, sa, { status: 'BLOCKED', note: 'test' });
  ok((await call('POST', `/conversations/${cid}/messages`, custTok, { body: 'hello?' })).status === 403, 'a blocked vendor closes the thread');
  ok((await call('GET', `/conversations/${cid}`, custTok)).json.closed === true, 'thread reports closed');

  // The flag turns chat off with the marketplace
  await call('PUT', '/platform/marketplace', sa, { enabled: false });
  ok((await call('GET', '/conversations', custTok)).status === 404, 'marketplace off: chat is 404');
} finally {
  await restoreRules();
  await call('PUT', '/platform/marketplace', sa, { enabled: flagBefore });
  await prisma.user.deleteMany({ where: { email: { in: emails } } });
  await prisma.$disconnect();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
