import { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { ImageField } from '@/components/ImageField';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { staffUploader } from '@/features/forms/upload';
import { cn } from '@/lib/utils';
import type { ThemeConfig } from '@/theme/theme.schema';
import { applyTemplate, PAGE_TEMPLATES, THEME_PRESETS } from '../../presets';
import { ColorField, DesignPicker, Field, Group, selectClass } from '../ui';
import type { InspectorCtx } from './context';

const FONTS_HEADING = [['fraunces', 'Fraunces (serif)'], ['sora', 'Sora'], ['inter', 'Inter'], ['plex-serif', 'IBM Plex Serif']] as const;
const FONTS_BODY = [['inter', 'Inter'], ['dm-sans', 'DM Sans'], ['plex-sans', 'IBM Plex Sans']] as const;

const HERO_DESIGNS = [
  { id: 'banner', label: 'Banner', hint: 'Left-aligned text over your cover image' },
  { id: 'centered', label: 'Centred', hint: 'Centred text over your cover image' },
  { id: 'split', label: 'Split', hint: 'Text beside the cover image' },
  { id: 'minimal', label: 'Minimal', hint: 'Light and typographic, no image behind' },
];

export function HeroInspector({ ctx }: { ctx: InspectorCtx }) {
  const hero = ctx.draft.config.hero ?? {};
  const set = (patch: Partial<typeof hero>, key?: string) => ctx.setConfig((c) => ({ ...c, hero: { ...(c.hero ?? {}), ...patch } }), key);
  return (
    <div>
      <div className="border-b px-4 py-3"><h2 className="text-base font-semibold">Top of the page</h2><p className="text-xs text-muted-foreground">The first thing visitors see.</p></div>
      <Group title="Design"><DesignPicker label="Top of the page design" value={hero.style ?? 'banner'} options={HERO_DESIGNS} onChange={(style) => set({ style: style as typeof hero.style })} /></Group>
      <Group title="Text" hint="Leave the headline blank to use the event name.">
        <Field label="Headline" htmlFor="h-head"><Input id="h-head" value={hero.headline ?? ''} maxLength={120} placeholder={ctx.eventName} onChange={(e) => set({ headline: e.target.value }, 'hh')} /></Field>
        <Field label="Subheadline" htmlFor="h-sub"><Input id="h-sub" value={hero.subheadline ?? ''} maxLength={240} onChange={(e) => set({ subheadline: e.target.value }, 'hs')} /></Field>
        <Field label="Button text" htmlFor="h-cta"><Input id="h-cta" value={hero.ctaLabel ?? ''} maxLength={30} placeholder="Register now" onChange={(e) => set({ ctaLabel: e.target.value }, 'hc')} /></Field>
      </Group>
      <Group title="Cover image" hint="Shown behind the text, or beside it in the Split design.">
        <ImageField label="Cover image" value={ctx.draft.cover} onChange={ctx.setCover} upload={staffUploader(ctx.orgId, ctx.eventId)} />
      </Group>
    </div>
  );
}

export function PageInspector({ ctx }: { ctx: InspectorCtx }) {
  const [pending, setPending] = useState<string | null>(null);
  const layout = ctx.draft.config.layout ?? 'top';
  const t = ctx.theme;
  const chosen = PAGE_TEMPLATES.find((x) => x.key === pending);

  return (
    <div>
      <div className="border-b px-4 py-3"><h2 className="text-base font-semibold">Page</h2><p className="text-xs text-muted-foreground">Settings that apply to the whole page.</p></div>

      <Group title="Start from a template" hint="Lays out the sections, designs and look in one go. Your text, FAQs, sponsors and photos stay.">
        <ul className="grid gap-2">
          {PAGE_TEMPLATES.map((p) => {
            const colours = THEME_PRESETS.find((x) => x.key === p.preset)!.theme;
            return (
              <li key={p.key}>
                <button type="button" onClick={() => setPending(p.key)} className={cn('flex w-full items-start gap-3 rounded-lg border p-3 text-left transition-colors hover:border-primary', pending === p.key && 'border-primary ring-1 ring-primary')}>
                  <span className="mt-0.5 flex gap-0.5" aria-hidden>{[colours.secondary, colours.primary, colours.accent].map((c) => <span key={c} className="size-3.5 rounded-full border" style={{ background: c }} />)}</span>
                  <span><span className="block text-sm font-medium">{p.label}</span><span className="block text-xs text-muted-foreground">{p.blurb}</span></span>
                </button>
              </li>
            );
          })}
        </ul>
        {chosen && (
          <div role="alert" className="space-y-2 rounded-lg border border-warning/50 bg-warning/10 p-3 text-sm">
            <p>Use the <strong>{chosen.label}</strong> template? This rearranges your sections and changes the colours and fonts. You can undo it.</p>
            <div className="flex gap-2">
              <Button size="sm" onClick={() => {
                ctx.replaceConfig(applyTemplate(ctx.draft.config, chosen));
                const preset = THEME_PRESETS.find((x) => x.key === chosen.preset);
                if (preset) ctx.setTheme({ ...preset.theme });
                setPending(null);
              }}>Use template</Button>
              <Button size="sm" variant="ghost" onClick={() => setPending(null)}>Cancel</Button>
            </div>
          </div>
        )}
      </Group>

      <Group title="Navigation" hint="Where visitors find the section links.">
        <DesignPicker label="Navigation layout" value={layout} onChange={(v) => ctx.setConfig((c) => ({ ...c, layout: v as 'top' | 'sidebar' }))}
          options={[{ id: 'top', label: 'Top bar', hint: 'Links across the top. Best for short pages.' }, { id: 'sidebar', label: 'Side menu', hint: 'A menu on the left that follows the reader. Best for long pages.' }]} />
      </Group>

      <Group title="Colours and fonts" hint="Every block follows these, so one change restyles the whole page.">
        <ul className="grid grid-cols-2 gap-2">
          {THEME_PRESETS.map((p) => (
            <li key={p.key}>
              <button type="button" onClick={() => ctx.setTheme({ ...p.theme })} title={p.label} className="w-full overflow-hidden rounded-lg border text-left transition-colors hover:border-primary focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none">
                <span className="flex h-7" aria-hidden><span className="flex-1" style={{ background: p.theme.secondary }} /><span className="flex-1" style={{ background: p.theme.primary }} /><span className="flex-1" style={{ background: p.theme.accent }} /></span>
                <span className="block px-2 py-1 text-xs">{p.label}{p.theme.mode === 'dark' && <span className="text-muted-foreground"> · dark</span>}</span>
              </button>
            </li>
          ))}
        </ul>
        <ColorField label="Primary" value={t.primary} onChange={(primary) => ctx.setTheme({ primary })} />
        <ColorField label="Secondary" value={t.secondary} onChange={(secondary) => ctx.setTheme({ secondary })} />
        <ColorField label="Accent" value={t.accent} onChange={(accent) => ctx.setTheme({ accent })} />
        <Field label="Heading font"><select className={selectClass} value={t.fontHeading} onChange={(e) => ctx.setTheme({ fontHeading: e.target.value as ThemeConfig['fontHeading'] })}>{FONTS_HEADING.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
        <Field label="Body font"><select className={selectClass} value={t.fontBody} onChange={(e) => ctx.setTheme({ fontBody: e.target.value as ThemeConfig['fontBody'] })}>{FONTS_BODY.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
        <Field label="Corners"><select className={selectClass} value={t.radius} onChange={(e) => ctx.setTheme({ radius: e.target.value as ThemeConfig['radius'] })}><option value="sharp">Sharp</option><option value="soft">Soft</option><option value="round">Round</option></select></Field>
        <Field label="Appearance"><select className={selectClass} value={t.mode} onChange={(e) => ctx.setTheme({ mode: e.target.value as ThemeConfig['mode'] })}><option value="light">Light</option><option value="dark">Dark</option><option value="system">Match visitor</option></select></Field>
        <ImageField label="Logo" aspect="square" value={t.logoUrl} onChange={(u) => ctx.setTheme({ logoUrl: u })} upload={staffUploader(ctx.orgId, ctx.eventId)} />
        {ctx.hasSavedTheme && <Button type="button" variant="ghost" size="sm" onClick={ctx.resetTheme}><RotateCcw /> Reset to the organization default</Button>}
      </Group>
    </div>
  );
}
