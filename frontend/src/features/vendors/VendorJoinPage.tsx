import { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { BadgeCheck, Lock, MapPin, Megaphone } from 'lucide-react';
import { EmptyState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PageHero } from '@/features/marketing/PublicLayout';
import { cn } from '@/lib/utils';
import { useSession } from '@/stores/session.store';
import { apiMessage, categoryIcon } from './vendor-ui';
import { useCreateVendor, useMarketplaceEnabled, useOwnVendor, useServiceCategories } from './vendors.api';

const POINTS = [
  { icon: Megaphone, title: 'Get found', text: 'A public profile with your work, packages and rates, shown to people planning events in your area.' },
  { icon: MapPin, title: 'Local leads', text: 'You are matched by service and pin code, so you only see people you can actually serve.' },
  { icon: Lock, title: 'Paid safely', text: 'Chat, quotes and payment all happen on Event Karwalo. A small commission is taken only when you get paid.' },
  { icon: BadgeCheck, title: 'Earn trust', text: 'Verified badges and reviews from real bookings help you stand out.' },
];

function Onboarding() {
  const cats = useServiceCategories();
  const create = useCreateVendor();
  const [name, setName] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [city, setCity] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);

  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length < 5 ? [...p, id] : p));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) return setError('Enter your business name.');
    if (picked.length === 0) return setError('Pick at least one service you offer.');
    if (pin && !/^\d{6}$/.test(pin)) return setError('A pin code has 6 digits.');
    setError(null);
    create.mutate(
      { businessName: name.trim(), categoryIds: picked, ...(city.trim() ? { city: city.trim() } : {}), ...(pin ? { basePinCode: pin } : {}) },
      { onError: (err) => setError(apiMessage(err, 'Could not create your profile.')) },
    );
  };

  return (
    <form onSubmit={submit} noValidate className="mx-auto max-w-xl space-y-6 rounded-xl border bg-card p-6 shadow-sm">
      <div>
        <h2 className="font-heading text-2xl font-semibold">Create your vendor profile</h2>
        <p className="mt-1 text-sm text-muted-foreground">Start with the basics. You will add photos, packages and rates next.</p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="v-name">Business name</Label>
        <Input id="v-name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="e.g. Lens & Light Studio" />
      </div>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">What do you offer? <span className="font-normal text-muted-foreground">(up to 5)</span></legend>
        <div className="flex flex-wrap gap-2">
          {cats.data?.map((c) => {
            const Icon = categoryIcon(c.icon);
            const on = picked.includes(c.id);
            return (
              <button key={c.id} type="button" aria-pressed={on} onClick={() => toggle(c.id)}
                className={cn('flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium', on ? 'border-primary bg-primary text-primary-foreground' : 'bg-card hover:bg-muted')}>
                <Icon className="size-4" />{c.name}
              </button>
            );
          })}
        </div>
      </fieldset>
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="v-city">City</Label>
          <Input id="v-city" value={city} maxLength={60} onChange={(e) => setCity(e.target.value)} placeholder="e.g. Pune" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="v-pin">Pin code</Label>
          <Input id="v-pin" inputMode="numeric" value={pin} maxLength={6} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} placeholder="Where you are based" />
        </div>
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" className="w-full" disabled={create.isPending}>{create.isPending ? 'Creating…' : 'Create my profile'}</Button>
      <p className="text-xs text-muted-foreground">A platform admin reviews every new profile before it goes public.</p>
    </form>
  );
}

export function VendorJoinPage() {
  const enabled = useMarketplaceEnabled();
  const status = useSession((s) => s.status);
  const authed = status === 'authed';
  const own = useOwnVendor(authed);

  if (enabled.data === false) {
    return <div className="px-5 py-20"><EmptyState title="Vendors are coming soon" action={<Link to="/" className="text-sm font-medium text-primary hover:underline">Back to home</Link>}>The vendor marketplace is not open yet.</EmptyState></div>;
  }
  if (authed && own.data) return <Navigate to="/vendor" replace />;

  return (
    <>
      <PageHero eyebrow="For vendors" title="Get booked for the events happening near you.">
        Photographers, caterers, DJs, decorators and every other service behind a great event. Free to list.
      </PageHero>
      <section className="mx-auto max-w-6xl px-5 py-12">
        <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {POINTS.map(({ icon: Icon, title, text }) => (
            <li key={title} className="rounded-xl border bg-card p-5">
              <Icon className="size-6 text-primary" />
              <h3 className="mt-3 font-semibold">{title}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{text}</p>
            </li>
          ))}
        </ul>

        <div className="mt-12">
          {!authed ? (
            <div className="mx-auto max-w-xl rounded-xl border bg-card p-8 text-center shadow-sm">
              <h2 className="font-heading text-2xl font-semibold">Start in two minutes</h2>
              <p className="mt-1 text-sm text-muted-foreground">Create an account, then set up your profile.</p>
              <div className="mt-5 flex flex-wrap justify-center gap-3">
                <Button render={<Link to="/register" state={{ from: '/vendors/join' }} />} nativeButton={false}>Create an account</Button>
                <Button variant="outline" render={<Link to="/login" state={{ from: '/vendors/join' }} />} nativeButton={false}>I already have one</Button>
              </div>
            </div>
          ) : own.isPending ? null : <Onboarding />}
        </div>
      </section>
    </>
  );
}
