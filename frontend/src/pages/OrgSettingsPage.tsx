import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink } from 'lucide-react';
import { ApiError } from '@/api/client';
import { PermissionDenied } from '@/components/states';
import { ImageField } from '@/components/ImageField';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { PERMISSIONS } from '@/config/permissions';
import { staffUploader } from '@/features/forms/upload';
import { ORG_TYPES, useUpdateOrganization, type OrgType } from '@/features/organizations/organizations.api';
import { useOrg } from '@/hooks/useOrg';
import { ThemeEditor } from '@/features/theme/ThemeEditor';

const selectClass = 'h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50';

export function OrgSettingsPage() {
  const { org, can } = useOrg();
  const update = useUpdateOrganization(org.id);
  const [name, setName] = useState(org.name);
  const [type, setType] = useState<OrgType>(org.type as OrgType);
  const [logoUrl, setLogoUrl] = useState<string | null>(org.logoUrl);
  const [description, setDescription] = useState(org.description ?? '');
  const [website, setWebsite] = useState(org.website ?? '');
  const [city, setCity] = useState(org.city ?? '');
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setName(org.name); setType(org.type as OrgType); setLogoUrl(org.logoUrl);
    setDescription(org.description ?? ''); setWebsite(org.website ?? ''); setCity(org.city ?? '');
  }, [org]);

  if (!can(PERMISSIONS.ORGANIZATION_UPDATE)) return <PermissionDenied />;
  const dirty = name.trim() !== org.name || type !== org.type || logoUrl !== org.logoUrl
    || description.trim() !== (org.description ?? '') || website.trim() !== (org.website ?? '') || city.trim() !== (org.city ?? '');

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) return setError('Give the organization a name.');
    if (website.trim() && !website.trim().startsWith('https://')) return setError('The website link must start with https://');
    setError(null);
    update.mutate({ name: name.trim(), type, logoUrl, description: description.trim() || null, website: website.trim() || null, city: city.trim() || null }, {
      onSuccess: () => { setSaved(true); setTimeout(() => setSaved(false), 2000); },
      onError: (err) => setError(err instanceof ApiError ? err.message : 'Could not save changes.'),
    });
  };

  return (
    <div className="max-w-2xl">
      <h1 className="text-3xl font-semibold">Organization settings</h1>
      <p className="mt-1 text-sm text-muted-foreground">How {org.name} appears across its workspace and on the public directory.</p>

      <form onSubmit={submit} className="mt-8 space-y-6 rounded-xl border bg-card p-6 shadow-sm" noValidate>
        <div className="space-y-1.5">
          <Label htmlFor="os-name">Name</Label>
          <Input id="os-name" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="os-type">Type</Label>
            <select id="os-type" className={selectClass} value={type} onChange={(e) => setType(e.target.value as OrgType)}>
              {ORG_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="os-city">City</Label>
            <Input id="os-city" value={city} maxLength={60} placeholder="e.g. Pune" onChange={(e) => setCity(e.target.value)} />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="os-desc">About</Label>
          <Textarea id="os-desc" rows={4} maxLength={600} value={description} placeholder="A few lines about who you are and the events you run." onChange={(e) => setDescription(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="os-web">Website</Label>
          <Input id="os-web" type="url" value={website} placeholder="https://" onChange={(e) => setWebsite(e.target.value)} />
        </div>
        <ImageField label="Logo" aspect="square" value={logoUrl} onChange={setLogoUrl} upload={staffUploader(org.id)} />
        <div className="space-y-1">
          <Label>Workspace address</Label>
          <p className="text-sm text-muted-foreground">/o/{org.slug} <span className="text-xs">(fixed, so links keep working)</span></p>
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={!dirty || update.isPending}>{update.isPending ? 'Saving…' : 'Save changes'}</Button>
          {saved && <span className="text-sm text-success" role="status">Saved</span>}
        </div>
      </form>

      <p className="mt-5 text-sm text-muted-foreground">
        Your organization is listed in the public directory once at least one of its events is published with its public page on.{' '}
        <Link to={`/organizations/${org.slug}`} target="_blank" className="inline-flex items-center gap-1 font-medium text-primary hover:underline">View public page <ExternalLink className="size-3.5" /></Link>
      </p>

      <section className="mt-8 rounded-xl border bg-card p-6 shadow-sm">
        <h2 className="text-lg font-semibold">Appearance</h2>
        <p className="mt-0.5 mb-5 text-sm text-muted-foreground">Colours, fonts and light or dark mode for {org.name}'s workspace. Its event pages start from this look too (each event can still change its own).</p>
        <ThemeEditor scope="org" orgId={org.id} />
      </section>
    </div>
  );
}
