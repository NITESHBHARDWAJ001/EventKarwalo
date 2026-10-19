import { Router } from 'express';
import type { Prisma } from '@prisma/client';
import { authenticate } from '../../common/middleware/authenticate';
import { requirePermission } from '../../common/guards/require-permission';
import { handler } from '../../common/utils/http-error';
import { prisma } from '../../database/prisma';
import { audit } from '../audit/audit.service';
import { eventInOrg } from '../events/event-access';
import { PERMISSIONS as P } from '../permissions/permission-keys';
import { resolveTheme } from '../themes/themes.service';
import { themeOverrideSchema } from '../themes/theme.schema';
import { z } from 'zod';
import { cloudinaryImageUrl, publicConfigSchema, readPublicConfig, resolveBlocks } from './public-config';
import { previewEvent } from './public-events.service';

/** Mounted at /organizations/:orgId/events/:eventId/public-page (staff only). */
export const publicPageRouter = Router({ mergeParams: true });
publicPageRouter.use(authenticate);

const ids = (req: { params: Record<string, string | string[] | undefined> }) => ({ orgId: req.params.orgId as string, eventId: req.params.eventId as string });

async function snapshot(orgId: string, eventId: string) {
  const [event, override, theme, forms] = await Promise.all([
    prisma.event.findFirstOrThrow({ where: { id: eventId, orgId }, select: { slug: true, status: true, coverImageUrl: true, publicConfig: true } }),
    prisma.themeConfig.findFirst({ where: { level: 'EVENT', ownerId: eventId } }),
    resolveTheme({ orgId, eventId }),
    prisma.form.findMany({ where: { eventId }, select: { id: true, name: true, purpose: true, status: true }, orderBy: { createdAt: 'asc' } }),
  ]);
  return {
    slug: event.slug, status: event.status, coverImageUrl: event.coverImageUrl,
    config: readPublicConfig(event.publicConfig),
    /** The page's blocks in order, including hidden ones (pages saved before blocks existed get theirs derived). */
    blocks: resolveBlocks(readPublicConfig(event.publicConfig)),
    themeOverride: (override?.tokens ?? {}) as Record<string, unknown>,
    theme, forms,
  };
}

publicPageRouter.get('/', requirePermission(P.EVENT_UPDATE), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId } = ids(req);
  res.json(await snapshot(orgId, eventId));
}));

publicPageRouter.put('/', requirePermission(P.EVENT_UPDATE), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId } = ids(req);
  const config = publicConfigSchema.parse(req.body);
  await prisma.event.update({ where: { id: eventId }, data: { publicConfig: config as Prisma.InputJsonValue } });
  await audit({ actorId: req.user!.id, orgId, eventId, action: 'event.public_page_updated', entity: 'event', entityId: eventId, metadata: { sections: Object.keys(config) } });
  res.json(await snapshot(orgId, eventId));
}));

// Branding: controlled design tokens only (never CSS), stored as an event-level override.
publicPageRouter.put('/theme', requirePermission(P.EVENT_UPDATE), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId } = ids(req);
  const tokens = themeOverrideSchema.parse(req.body);
  await prisma.themeConfig.upsert({
    where: { level_ownerId: { level: 'EVENT', ownerId: eventId } },
    update: { tokens: tokens as Prisma.InputJsonValue },
    create: { level: 'EVENT', ownerId: eventId, tokens: tokens as Prisma.InputJsonValue },
  });
  await audit({ actorId: req.user!.id, orgId, eventId, action: 'event.theme_updated', entity: 'event', entityId: eventId, metadata: { keys: Object.keys(tokens) } });
  res.json(await snapshot(orgId, eventId));
}));

publicPageRouter.delete('/theme', requirePermission(P.EVENT_UPDATE), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId } = ids(req);
  await prisma.themeConfig.deleteMany({ where: { level: 'EVENT', ownerId: eventId } });
  await audit({ actorId: req.user!.id, orgId, eventId, action: 'event.theme_reset', entity: 'event', entityId: eventId });
  res.json(await snapshot(orgId, eventId));
}));

// The exact public payload, even for a draft event, so organizers can see the page before publishing.
publicPageRouter.get('/preview', requirePermission(P.EVENT_UPDATE), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId } = ids(req);
  res.setHeader('Cache-Control', 'no-store');
  res.json(await previewEvent(orgId, eventId));
}));

// Unsaved changes, rendered as the public page would show them. Nothing is stored; invalid drafts answer 400 with the reason.
const draftSchema = z.object({
  config: publicConfigSchema.optional(),
  theme: themeOverrideSchema.optional(),
  coverImageUrl: cloudinaryImageUrl.nullable().optional(),
});
publicPageRouter.post('/preview', requirePermission(P.EVENT_UPDATE), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId } = ids(req);
  res.setHeader('Cache-Control', 'no-store');
  res.json(await previewEvent(orgId, eventId, draftSchema.parse(req.body)));
}));
