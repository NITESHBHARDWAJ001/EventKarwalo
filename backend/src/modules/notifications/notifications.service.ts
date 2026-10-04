import { prisma } from '../../database/prisma';
import { HttpError } from '../../common/utils/http-error';
import { getEmailProvider, renderEmail } from './email';

/** Rupees as people write them: ₹1,25,000. */
export const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`;

export interface NotifyInput {
  /** Short machine name, e.g. NEW_BID. Used for throttling and filtering. */
  type: string;
  title: string;
  body?: string | null;
  /** App path to open when the notification is clicked. */
  url?: string | null;
  /** Also email it (if the person allows email and an email provider is set up). In-app is always kept. */
  email?: boolean;
}

const MESSAGE_EMAIL_GAP_MS = 30 * 60_000;

async function deliverEmail(notificationId: string, userId: string, n: NotifyInput) {
  const provider = getEmailProvider();
  if (!provider) return;
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true, name: true, emailNotifications: true, isActive: true } });
  if (!user || !user.isActive || !user.emailNotifications) return;
  try {
    await provider.send({ to: user.email, ...renderEmail(n, user.name.split(' ')[0] ?? user.name) });
    await prisma.notification.update({ where: { id: notificationId }, data: { emailedAt: new Date() } });
  } catch (e) {
    console.error('email failed', e instanceof Error ? e.message : e);
  }
}

/**
 * Tell one person something. Never throws: a notification problem must not fail the action that caused it.
 * Email goes out in the background so a slow mail service cannot slow the request.
 */
export async function notify(userId: string, n: NotifyInput): Promise<void> {
  try {
    const row = await prisma.notification.create({ data: { userId, type: n.type, title: n.title, body: n.body ?? null, url: n.url ?? null }, select: { id: true } });
    if (n.email) void deliverEmail(row.id, userId, n).catch((e) => console.error('email failed', e));
  } catch (e) {
    console.error('notify failed', e);
  }
}

export async function notifyMany(userIds: string[], n: NotifyInput): Promise<void> {
  await Promise.all([...new Set(userIds)].map((id) => notify(id, n)));
}

/** Everyone who can run the platform (super admins), for things only they should act on. */
export async function platformAdminIds(): Promise<string[]> {
  const rows = await prisma.userRoleAssignment.findMany({ where: { orgId: null, role: { key: 'super_admin', isSystem: true } }, select: { userId: true } });
  return rows.map((r) => r.userId);
}

/** A new chat message. Quiet by design: one notification (and email) per conversation until it has been read or half an hour has passed. */
export async function notifyNewMessage(recipientId: string, url: string, fromName: string) {
  try {
    const recent = await prisma.notification.findFirst({
      where: { userId: recipientId, type: 'NEW_MESSAGE', url, readAt: null, createdAt: { gte: new Date(Date.now() - MESSAGE_EMAIL_GAP_MS) } },
      select: { id: true },
    });
    if (recent) return;
    await notify(recipientId, { type: 'NEW_MESSAGE', title: `New message from ${fromName}`, url, email: true });
  } catch (e) {
    console.error('notifyNewMessage failed', e);
  }
}

/** Opening something clears the notifications that pointed at it. */
export async function markReadByUrl(userId: string, url: string) {
  await prisma.notification.updateMany({ where: { userId, url, readAt: null }, data: { readAt: new Date() } });
}

// ------------------------------------------------------------------ reading (the signed-in person)

export async function list(userId: string, limit = 50) {
  const [rows, unread] = await Promise.all([
    prisma.notification.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: limit, select: { id: true, type: true, title: true, body: true, url: true, readAt: true, createdAt: true } }),
    prisma.notification.count({ where: { userId, readAt: null } }),
  ]);
  return { notifications: rows, unread };
}

export async function unreadCount(userId: string) {
  return { unread: await prisma.notification.count({ where: { userId, readAt: null } }) };
}

/** Mark some (or all) as read. Only ever the caller's own. */
export async function markRead(userId: string, ids: string[] | 'all') {
  await prisma.notification.updateMany({ where: { userId, readAt: null, ...(ids === 'all' ? {} : { id: { in: ids } }) }, data: { readAt: new Date() } });
}

export async function getPreferences(userId: string) {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { emailNotifications: true } });
  if (!u) throw HttpError.notFound();
  return { email: u.emailNotifications, emailAvailable: Boolean(getEmailProvider()) };
}

export async function setPreferences(userId: string, email: boolean) {
  await prisma.user.update({ where: { id: userId }, data: { emailNotifications: email } });
  return getPreferences(userId);
}
