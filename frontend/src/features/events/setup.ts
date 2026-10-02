import { api } from '@/api/client';
import { templateById } from '@/features/forms/builder/form-templates';
import { applyTemplate, PAGE_TEMPLATES, THEME_PRESETS } from '@/features/public-page/presets';
import type { PublicConfig } from '@/features/public-page/public-page.api';

/**
 * "Set it up for me": after an event is created, add the ready-made forms and the public page style the organizer
 * ticked. Each step is independent: one failing never blocks the others, and everything stays editable afterwards.
 * Returns the names of anything that could not be set up so the organizer is told, not left guessing.
 */
export async function runEventSetup(orgId: string, eventId: string, opts: { formIds: string[]; pageTemplate: string | null }): Promise<string[]> {
  const base = `/organizations/${orgId}/events/${eventId}`;
  const failed: string[] = [];

  for (const id of opts.formIds) {
    const t = templateById(id);
    if (!t) continue;
    try {
      const { form } = await api<{ form: { id: string } }>(`${base}/forms`, { method: 'POST', body: { name: t.name, purpose: t.purpose, definition: t.build() } });
      await api(`${base}/forms/${form.id}/publish`, { method: 'POST' });
      // Applications are shared by link; registration and feedback forms are opened from the event page.
      if (t.purpose === 'GENERAL' && t.group === 'Applications') await api(`${base}/forms/${form.id}/sharing`, { method: 'PUT', body: { enabled: true } });
    } catch { failed.push(t.name); }
  }

  const page = PAGE_TEMPLATES.find((p) => p.key === opts.pageTemplate);
  if (page) {
    try {
      const config: PublicConfig = applyTemplate({}, page);
      await api(`${base}/public-page`, { method: 'PUT', body: config });
      const preset = THEME_PRESETS.find((p) => p.key === page.preset);
      if (preset) await api(`${base}/public-page/theme`, { method: 'PUT', body: preset.theme });
    } catch { failed.push('Public page style'); }
  }
  return failed;
}
