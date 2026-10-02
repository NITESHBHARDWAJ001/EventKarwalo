import { prisma } from '../../database/prisma';
import { DEFAULT_THEME, themeOverrideSchema, type ThemeConfig } from './theme.schema';

/** Resolve effective theme: platform default → platform row → org override → event override. */
export async function resolveTheme(scope: { orgId?: string; eventId?: string }): Promise<ThemeConfig> {
  const filters = [
    { level: 'PLATFORM' as const, ownerId: null },
    ...(scope.orgId ? [{ level: 'ORGANIZATION' as const, ownerId: scope.orgId }] : []),
    ...(scope.eventId ? [{ level: 'EVENT' as const, ownerId: scope.eventId }] : []),
  ];
  const rows = await prisma.themeConfig.findMany({ where: { OR: filters } });
  const order = { PLATFORM: 0, ORGANIZATION: 1, EVENT: 2, SUB_EVENT: 3 } as const;
  rows.sort((a, b) => order[a.level] - order[b.level]);

  return rows.reduce<ThemeConfig>((acc, row) => {
    const parsed = themeOverrideSchema.safeParse(row.tokens);
    if (!parsed.success) return acc; // ignore malformed rows rather than break the UI
    const defined = Object.fromEntries(Object.entries(parsed.data).filter(([, v]) => v !== undefined));
    return { ...acc, ...defined };
  }, { ...DEFAULT_THEME });
}

type Owner = { level: 'PLATFORM'; ownerId: null } | { level: 'ORGANIZATION'; ownerId: string };

/** Only real, validated tokens are ever stored; an empty object means "inherit everything". */
export async function readThemeOverride(owner: Owner) {
  const row = await prisma.themeConfig.findFirst({ where: owner });
  const parsed = themeOverrideSchema.safeParse(row?.tokens ?? {});
  return parsed.success ? parsed.data : {};
}

export async function saveThemeOverride(owner: Owner, input: unknown) {
  const tokens = themeOverrideSchema.parse(input);
  const clean = Object.fromEntries(Object.entries(tokens).filter(([, v]) => v !== undefined));
  // A NULL ownerId (platform) can't be used in a compound-unique lookup, so find the row first.
  const existing = await prisma.themeConfig.findFirst({ where: owner });
  if (existing) await prisma.themeConfig.update({ where: { id: existing.id }, data: { tokens: clean } });
  else await prisma.themeConfig.create({ data: { ...owner, tokens: clean } });
  return clean;
}

export async function resetThemeOverride(owner: Owner) {
  await prisma.themeConfig.deleteMany({ where: owner });
}
