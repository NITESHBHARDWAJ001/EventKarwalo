import { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink } from 'lucide-react';
import { ApiError } from '@/api/client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { fromLocalInput, toLocalInput } from '@/utils/format';
import { publicUrl } from '@/utils/public-url';
import { useSaveSharing, type FormDetail, type FormSharing } from './forms.api';

const selectClass = 'h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50';
const HEADING = [['fraunces', 'Fraunces (serif)'], ['sora', 'Sora'], ['inter', 'Inter'], ['plex-serif', 'IBM Plex Serif']] as const;
const BODY = [['inter', 'Inter'], ['dm-sans', 'DM Sans'], ['plex-sans', 'IBM Plex Sans']] as const;
const COLORS = [['primary', 'Main colour'], ['secondary', 'Dark colour'], ['accent', 'Accent']] as const;

function Row({ label, htmlFor, hint, children }: { label: string; htmlFor?: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={htmlFor} className="text-sm">{label}</Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** Turn a form's shareable link on or off and set its closing date, response limit and colours. */
export function ShareFormDialog({ open, onOpenChange, orgId, eventId, form }: {
  open: boolean; onOpenChange: (o: boolean) => void; orgId: string; eventId: string; form: FormDetail;
}) {
  const save = useSaveSharing(orgId, eventId, form.id);
  const s = form.publicSettings ?? {};
  const [enabled, setEnabled] = useState(false);
  const [closesAt, setClosesAt] = useState('');
  const [limit, setLimit] = useState('');
  const [uniqueEmail, setUniqueEmail] = useState(false);
  const [allowDrafts, setAllowDrafts] = useState(true);
  const [portalFor, setPortalFor] = useState<NonNullable<FormSharing['portalFor']>>([]);
  const [note, setNote] = useState('');
  const [theme, setTheme] = useState<FormSharing['theme']>({});
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!open) return;
    setEnabled(s.enabled ?? false);
    setClosesAt(toLocalInput(s.closesAt ?? null));
    setLimit(s.limit ? String(s.limit) : '');
    setUniqueEmail(s.uniqueEmail ?? false);
    setAllowDrafts(s.allowDrafts ?? true);
    setPortalFor(s.portalFor ?? []);
    setNote(s.note ?? '');
    setTheme(s.theme ?? {});
    setError(null); setSaved(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, form.id]);

  const link = form.publicCode ? publicUrl(`/f/${form.publicCode}`) : null;
  const shareable = form.purpose === 'GENERAL';
  const setColor = (k: keyof FormSharing['theme'], v: string) => setTheme((t) => ({ ...t, [k]: v }));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null); setSaved(false);
    const n = limit.trim() === '' ? null : Number(limit);
    if (n !== null && (!Number.isInteger(n) || n < 1)) return setError('The response limit must be a whole number of at least 1.');
    save.mutate(
      { enabled, closesAt: fromLocalInput(closesAt), limit: n, uniqueEmail, allowDrafts, note: note.trim(), portalFor, theme },
      { onSuccess: () => setSaved(true), onError: (err) => setError(err instanceof ApiError ? err.message : 'Could not save.') },
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <form onSubmit={submit} className="space-y-5" noValidate>
          <DialogHeader>
            <DialogTitle>Share “{form.name}”</DialogTitle>
            <DialogDescription>Give anyone a link to fill this form in, without an account.</DialogDescription>
          </DialogHeader>

          {!shareable ? (
            <p className="rounded-lg border bg-muted/50 p-3 text-sm text-muted-foreground">
              Registration and feedback forms are shared from the event’s public page. Set that up in the Public page tab.
            </p>
          ) : (
            <>
              {form.status !== 'PUBLISHED' && (
                <p role="status" className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">Publish the form first: the link only works for published forms.</p>
              )}
              <div className="flex items-center justify-between gap-4 rounded-lg border p-3">
                <div><Label htmlFor="sf-on" className="text-sm font-medium">Anyone with the link can respond</Label><p className="text-xs text-muted-foreground">Turn off at any time; the same link comes back if you turn it on again.</p></div>
                <Switch id="sf-on" checked={enabled} onCheckedChange={setEnabled} />
              </div>

              {link && (
                <div className="flex gap-2">
                  <Input readOnly aria-label="Public link" value={link} className="font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
                  <Button type="button" variant="outline" onClick={() => { void navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1800); }}>
                    {copied ? <><Check /> Copied</> : <><Copy /> Copy</>}
                  </Button>
                  <Button type="button" variant="outline" size="icon" aria-label="Open the link" render={<a href={link} target="_blank" rel="noopener noreferrer" />} nativeButton={false}><ExternalLink /></Button>
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <Row label="Closes on" htmlFor="sf-close"><Input id="sf-close" type="datetime-local" value={closesAt} onChange={(e) => setClosesAt(e.target.value)} /></Row>
                <Row label="Maximum responses" htmlFor="sf-limit"><Input id="sf-limit" type="number" min={1} placeholder="No limit" value={limit} onChange={(e) => setLimit(e.target.value)} /></Row>
              </div>
              <fieldset className="space-y-2 rounded-lg border p-3">
                <legend className="px-1 text-sm font-medium">Show as a to-do in their portal</legend>
                <p className="text-xs text-muted-foreground">For forms like a tech rider, slides or an availability sheet. Approved people of these kinds see it, and it ticks off once they send it.</p>
                <div className="flex flex-wrap gap-x-5 gap-y-1.5 pt-1">
                  {(['VOLUNTEER', 'PERFORMER', 'SPEAKER', 'JUDGE', 'ATTENDEE'] as const).map((t) => (
                    <label key={t} className="flex items-center gap-2 text-sm">
                      <input type="checkbox" className="accent-[var(--ek-primary)]" checked={portalFor.includes(t)} onChange={(e) => setPortalFor((c) => (e.target.checked ? [...c, t] : c.filter((x) => x !== t)))} />
                      {t.charAt(0) + t.slice(1).toLowerCase()}s
                    </label>
                  ))}
                </div>
              </fieldset>
              <div className="space-y-3">
                <label className="flex items-center justify-between gap-4 text-sm"><span>One response per email address<span className="block text-xs text-muted-foreground">Uses the form’s first email question.</span></span><Switch checked={uniqueEmail} onCheckedChange={setUniqueEmail} /></label>
                <label className="flex items-center justify-between gap-4 text-sm"><span>Let people save and finish later<span className="block text-xs text-muted-foreground">They get a code to continue where they left off.</span></span><Switch checked={allowDrafts} onCheckedChange={setAllowDrafts} /></label>
              </div>
              <Row label="Note above the form" htmlFor="sf-note"><Input id="sf-note" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional" /></Row>

              <fieldset className="space-y-3 rounded-lg border p-3">
                <legend className="px-1 text-sm font-medium">Style</legend>
                <p className="text-xs text-muted-foreground">Leave a setting on “Event default” to use the event page’s look.</p>
                <div className="grid grid-cols-3 gap-3">
                  {COLORS.map(([k, label]) => (
                    <Row key={k} label={label}>
                      <div className="flex items-center gap-2">
                        <input type="color" aria-label={label} className="h-9 w-full cursor-pointer rounded-lg border border-input" value={theme[k] ?? '#888888'} onChange={(e) => setColor(k, e.target.value)} />
                      </div>
                      {theme[k] && <button type="button" className="text-[11px] text-muted-foreground underline" onClick={() => setTheme((t) => { const { [k]: _d, ...rest } = t; return rest; })}>Reset</button>}
                    </Row>
                  ))}
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Row label="Heading font"><select className={selectClass} value={theme.fontHeading ?? ''} onChange={(e) => setColor('fontHeading', e.target.value)}><option value="">Event default</option>{HEADING.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Row>
                  <Row label="Body font"><select className={selectClass} value={theme.fontBody ?? ''} onChange={(e) => setColor('fontBody', e.target.value)}><option value="">Event default</option>{BODY.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Row>
                  <Row label="Corners"><select className={selectClass} value={theme.radius ?? ''} onChange={(e) => setColor('radius', e.target.value)}><option value="">Event default</option><option value="sharp">Sharp</option><option value="soft">Soft</option><option value="round">Round</option></select></Row>
                  <Row label="Appearance"><select className={selectClass} value={theme.mode ?? ''} onChange={(e) => setColor('mode', e.target.value)}><option value="">Event default</option><option value="light">Light</option><option value="dark">Dark</option><option value="system">Match visitor</option></select></Row>
                </div>
                {Object.keys(theme).length > 0 && <Button type="button" variant="ghost" size="sm" onClick={() => setTheme({})}>Reset all to event default</Button>}
              </fieldset>
            </>
          )}

          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex items-center justify-end gap-3">
            {saved && <span role="status" className="text-sm text-success">Saved</span>}
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Close</Button>
            {shareable && <Button type="submit" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save'}</Button>}
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
