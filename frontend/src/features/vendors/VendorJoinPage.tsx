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
import { CategoryGlyph } from '@/components/art/Art';
import { SceneArt } from '@/components/art/Scenes';
import { apiMessage } from './vendor-ui';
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
            const on = picked.includes(c.id);
            return (
              <button key={c.id} type="button" aria-pressed={on} onClick={() => toggle(c.id)}
                className={cn('flex items-center gap-2 rounded-full border py-1.5 pr-3.5 pl-2 text-sm font-medium', on ? 'border-primary bg-primary text-primary-foreground' : 'bg-card hover:bg-muted')}>
                <CategoryGlyph slug={c.slug} className="size-5" />{c.name}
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
          {POINTS.map(({ icon: Icon, title, text }, i) => (
            <li key={title} className="ek-card-lift rounded-2xl border bg-card p-5 shadow-sm">
              <span className={`grid size-11 place-items-center rounded-xl bg-gradient-to-br text-white shadow-md ${['from-primary to-ek-pink', 'from-ek-violet to-ek-sky', 'from-ek-mint to-ek-sky', 'from-ek-sun to-primary'][i % 4]}`}><Icon className="size-5" /></span>
              <h3 className="mt-4 font-display font-bold">{title}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{text}</p>
            </li>
          ))}
        </ul>

        <div className="mt-14 grid gap-8 md:grid-cols-3">
          {([['join', 'Create your profile', 'Add your work, rates and the areas you serve.', 's'], ['leads', 'Get matched leads', 'Requests for your service in your area reach you.', 'a'], ['pay', 'Get paid on the platform', 'Your share is released after the job, minus a small fee.', 'm']] as const).map(([scene, t, d, tint]) => (
            <div key={t} className="text-center">
              <SceneArt name={scene} tint={tint} className="rounded-2xl border bg-card p-2 shadow-sm" />
              <h3 className="mt-4 font-display font-bold">{t}</h3><p className="mt-1 text-sm text-muted-foreground">{d}</p>
            </div>
          ))}
        </div>
        <p className="mt-6 text-center text-sm"><Link to="/vendors/how-it-works" className="font-medium text-primary hover:underline">See the whole journey, step by step</Link></p>

        <div className="mt-12">
          {!authed ? (
            <div className="mx-auto max-w-xl rounded-xl border bg-card p-8 text-center shadow-sm">
              <h2 className="font-heading text-2xl font-semibold">Start in two minutes</h2>
              <p className="mt-1 text-sm text-muted-foreground">Create an account, then set up your profile.</p>
              <div className="mt-5 flex flex-wrap justify-center gap-3">
                <Button render={<Link to="/register?as=vendor" state={{ from: '/vendors/join' }} />} nativeButton={false}>Create an account</Button>
                <Button variant="outline" render={<Link to="/login" state={{ from: '/vendors/join' }} />} nativeButton={false}>I already have one</Button>
              </div>
            </div>
          ) : own.isPending ? null : <Onboarding />}
        </div>
      </section>
    </>
  );
}
