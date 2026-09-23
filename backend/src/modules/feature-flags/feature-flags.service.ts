import { prisma } from '../../database/prisma';
import { DEFAULT_FEATURE_FLAGS, type FeatureFlags } from './feature-flags.constants';

/** Resolve effective flags: code defaults → platform → org → event. Later levels win. */
export async function resolveFeatureFlags(scope: { orgId?: string; eventId?: string }): Promise<FeatureFlags> {
  const rows = await prisma.featureFlag.findMany({
    where: {
      OR: [
        { level: 'PLATFORM' },
        ...(scope.orgId ? [{ level: 'ORGANIZATION' as const, ownerId: scope.orgId }] : []),
        ...(scope.eventId ? [{ level: 'EVENT' as const, ownerId: scope.eventId }] : []),
      ],
    },
  });
  const order = { PLATFORM: 0, ORGANIZATION: 1, EVENT: 2, SUB_EVENT: 3 } as const;
  rows.sort((a, b) => order[a.level] - order[b.level]);

  const flags: FeatureFlags = { ...DEFAULT_FEATURE_FLAGS };
  for (const r of rows) if (r.key in flags) flags[r.key as keyof FeatureFlags] = r.enabled;
  return flags;
}
