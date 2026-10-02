import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RotateCcw } from 'lucide-react';
import { ApiError, api } from '@/api/client';
import { ErrorState, ListSkeleton } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { THEME_PRESETS } from '@/features/public-page/presets';
import { cn } from '@/lib/utils';
import { resolveMode, themeStyle } from '@/theme/theme-engine';
import type { ThemeConfig, ThemeOverride } from '@/theme/theme.schema';

interface ThemeState { override: ThemeOverride; theme: ThemeConfig; inherited?: ThemeConfig }

const selectClass = 'h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50';
const HEADING = [['fraunces', 'Fraunces (serif)'], ['sora', 'Sora'], ['inter', 'Inter'], ['plex-serif', 'IBM Plex Serif']] as const;
const BODY = [['inter', 'Inter'], ['dm-sans', 'DM Sans'], ['plex-sans', 'IBM Plex Sans']] as const;

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-sm">{label}</Label>
      <div className="flex items-center gap-2">
        <input type="color" aria-label={`${label} colour`} value={/^#[0-9a-f]{6}$/i.test(value) ? value : '#000000'} onChange={(e) => onChange(e.target.value.toUpperCase())} className="h-9 w-11 cursor-pointer rounded-md border bg-transparent p-1" />
        <Input aria-label={`${label} hex`} className="font-mono uppercase" value={value} maxLength={7} onChange={(e) => onChange(e.target.value)} />
      </div>
    </div>
  );
}

/**
 * Colours, fonts, corners and light/dark for the whole workspace.
 * `platform` = the default for everyone (super admin); `org` = this organization's own look (org admin).
 */
export function ThemeEditor({ scope, orgId }: { scope: 'platform' | 'org'; orgId?: string }) {
  const url = scope === 'platform' ? '/platform/theme' : `/organizations/${orgId}/theme`;
  const key = ['theme-editor', scope, orgId ?? ''] as const;
  const qc = useQueryClient();
  const q = useQuery({ queryKey: key, queryFn: () => api<ThemeState>(url) });
  const [draft, setDraft] = useState<ThemeOverride>({});
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => { if (q.data && !dirty) setDraft(q.data.override); }, [q.data, dirty]);

  const refresh = (data: ThemeState) => {
    qc.setQueryData(key, data);
    void qc.invalidateQueries({ queryKey: ['org-context'] }); // the workspace re-applies its theme
    setDraft(data.override); setDirty(false);
  };
  const save = useMutation({ mutationFn: () => api<ThemeState>(url, { method: 'PUT', body: draft }), onSuccess: (d) => { refresh(d); setMsg({ tone: 'ok', text: 'Saved. The whole workspace now uses this look.' }); } });
  const reset = useMutation({ mutationFn: () => api<ThemeState>(url, { method: 'DELETE' }), onSuccess: (d) => { refresh(d); setMsg({ tone: 'ok', text: scope === 'platform' ? 'Back to the built-in look.' : 'Back to the platform default.' }); } });

  const base = q.data ? (scope === 'org' ? q.data.inherited ?? q.data.theme : q.data.theme) : null;
  const effective = useMemo(() => (base ? ({ ...base, ...draft } as ThemeConfig) : null), [base, draft]);

  if (q.isPending) return <ListSkeleton rows={3} />;
  if (q.isError || !effective) return <ErrorState message="Could not load the theme." onRetry={() => void q.refetch()} />;

  const set = (v: ThemeOverride) => { setDraft((d) => ({ ...d, ...v })); setDirty(true); setMsg(null); };
  const fail = (e: unknown) => setMsg({ tone: 'err', text: e instanceof ApiError ? e.message : 'Could not save. Please try again.' });
  const dark = resolveMode(effective.mode) === 'dark';
  const customised = Object.keys(q.data.override).length > 0;

  return (
    <div className="space-y-6">
      <div>
        <p className="mb-2 text-sm font-medium">Themes</p>
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {THEME_PRESETS.map((p) => (
            <li key={p.key}>
              <button type="button" onClick={() => set({ ...p.theme })} className="w-full overflow-hidden rounded-lg border text-left transition-colors hover:border-primary focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none">
                <span className="flex h-8" aria-hidden><span className="flex-1" style={{ background: p.theme.secondary }} /><span className="flex-1" style={{ background: p.theme.primary }} /><span className="flex-1" style={{ background: p.theme.accent }} /></span>
                <span className="block px-2 py-1.5 text-xs">{p.label}{p.theme.mode === 'dark' && <span className="text-muted-foreground"> · dark</span>}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <ColorField label="Primary" value={effective.primary} onChange={(primary) => set({ primary })} />
        <ColorField label="Secondary" value={effective.secondary} onChange={(secondary) => set({ secondary })} />
        <ColorField label="Accent" value={effective.accent} onChange={(accent) => set({ accent })} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1.5"><Label className="text-sm">Heading font</Label><select className={selectClass} value={effective.fontHeading} onChange={(e) => set({ fontHeading: e.target.value as ThemeConfig['fontHeading'] })}>{HEADING.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
        <div className="space-y-1.5"><Label className="text-sm">Body font</Label><select className={selectClass} value={effective.fontBody} onChange={(e) => set({ fontBody: e.target.value as ThemeConfig['fontBody'] })}>{BODY.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
        <div className="space-y-1.5"><Label className="text-sm">Corners</Label><select className={selectClass} value={effective.radius} onChange={(e) => set({ radius: e.target.value as ThemeConfig['radius'] })}><option value="sharp">Sharp</option><option value="soft">Soft</option><option value="round">Round</option></select></div>
        <div className="space-y-1.5"><Label className="text-sm">Appearance</Label><select className={selectClass} value={effective.mode} onChange={(e) => set({ mode: e.target.value as ThemeConfig['mode'] })}><option value="light">Light</option><option value="dark">Dark</option><option value="system">Match the device</option></select></div>
      </div>

      <div style={themeStyle(effective)} className={cn('rounded-xl border bg-background p-5 text-foreground', dark && 'dark')} aria-label="Theme preview">
        <p className="font-heading text-xl font-semibold">Preview</p>
        <p className="mt-1 text-sm text-muted-foreground">This is how buttons and cards will look.</p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <span className="rounded-md px-3 py-1.5 text-sm font-medium" style={{ background: 'var(--ek-primary)', color: 'var(--ek-primary-fg)' }}>Primary</span>
          <span className="rounded-md px-3 py-1.5 text-sm font-medium" style={{ background: 'var(--ek-secondary)', color: 'var(--ek-secondary-fg)' }}>Secondary</span>
          <span className="rounded-md px-3 py-1.5 text-sm font-medium" style={{ background: 'var(--ek-accent)', color: '#111' }}>Accent</span>
          <span className="rounded-md border bg-card px-3 py-1.5 text-sm">Card</span>
        </div>
      </div>

      {msg && <p role={msg.tone === 'err' ? 'alert' : 'status'} className={cn('text-sm', msg.tone === 'err' ? 'text-destructive' : 'text-success')}>{msg.text}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={!dirty || save.isPending} onClick={() => save.mutate(undefined, { onError: fail })}>{save.isPending ? 'Saving…' : 'Save theme'}</Button>
        {customised && <Button type="button" variant="ghost" disabled={reset.isPending} onClick={() => reset.mutate(undefined, { onError: fail })}><RotateCcw /> {scope === 'platform' ? 'Reset to the built-in look' : 'Use the platform default'}</Button>}
      </div>
    </div>
  );
}
