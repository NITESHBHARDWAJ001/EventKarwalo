import type { Prisma } from '@prisma/client';
import { prisma } from '../../database/prisma';

interface AuditEntry {
  /** Absent for public, unauthenticated actions such as a public registration. */
  actorId?: string;
  orgId?: string;
  eventId?: string;
  /** e.g. "event.created" */
  action: string;
  entity: string;
  entityId?: string;
  metadata?: Prisma.InputJsonValue;
}

/** Fire-and-forget safe: an audit failure must never fail the user's action. */
export async function audit(entry: AuditEntry): Promise<void> {
  try {
    await prisma.auditLog.create({ data: entry });
  } catch (err) {
    console.error('audit log write failed', err);
  }
}
