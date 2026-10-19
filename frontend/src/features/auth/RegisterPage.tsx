import { useState } from 'react';
import { Link, Navigate, useLocation, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, ArrowRight, CalendarCheck, Megaphone, PartyPopper, Store, Ticket } from 'lucide-react';
import { ApiError } from '@/api/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useMarketplaceEnabled } from '@/features/vendors/vendors.api';
import { cn } from '@/lib/utils';
import { useSession } from '@/stores/session.store';
import { AuthShell, PasswordInput, StrengthMeter } from './AuthShell';
import { registerSchema, type RegisterInput } from './auth.schemas';

type Purpose = 'organize' | 'hire' | 'vendor' | 'attend';

/** What the person is here to do decides where they land after signing up. Nobody is dropped into an organization form by surprise. */
const PURPOSES: { id: Purpose; icon: typeof Megaphone; title: string; text: string; next: string; to: string; marketplace?: boolean; tone: string }[] = [
  { id: 'organize', icon: Megaphone, title: 'Organize events', text: 'Run registrations, forms, schedules, QR check-in and certificates for your college, company or community.', next: 'Next: set up your organization (about a minute).', to: '/select-org', tone: 'from-ek-violet to-ek-sky' },
  { id: 'hire', icon: PartyPopper, title: 'Hire vendors for my event', text: 'Find DJs, caterers, photographers and more. Post what you need and compare prices, or message vendors directly.', next: 'Next: your hiring dashboard, where you post a request.', to: '/home', marketplace: true, tone: 'from-primary to-ek-pink' },
  { id: 'vendor', icon: Store, title: 'Offer my services', text: 'Create a profile with your work and rates, get requests near you, send prices and get paid through the platform.', next: 'Next: set up your vendor profile.', to: '/vendors/join', marketplace: true, tone: 'from-ek-sun to-primary' },
  { id: 'attend', icon: Ticket, title: 'Register for an event', text: 'You do not need an account for this. Open the event page and use its Register button.', next: '', to: '/events', tone: 'from-ek-mint to-ek-sky' },
];

export function RegisterPage() {
  const { status, register: signUp } = useSession();
  const vendorsOn = useMarketplaceEnabled().data === true;
  const [params, setParams] = useSearchParams();
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, watch, formState: { errors, isSubmitting } } = useForm<RegisterInput>({ resolver: zodResolver(registerSchema) });

  const from = (useLocation().state as { from?: string } | null)?.from;
  const options = PURPOSES.filter((p) => !p.marketplace || vendorsOn);
  const asParam = params.get('as') as Purpose | null;
  const purpose = options.find((p) => p.id === asParam) ?? null;
  const choose = (id: Purpose | null) => setParams(id ? { as: id } : {}, { replace: true });

  if (status === 'authed') return <Navigate to={from ?? purpose?.to ?? '/select-org'} replace />;

  const onSubmit = handleSubmit(async (values) => {
    setError(null);
    try { await signUp(values); }
    catch (e) { setError(e instanceof ApiError ? e.message : 'Something went wrong. Please try again.'); }
  });

  return (
    <AuthShell
      title={<>Whatever your event needs, <span className="ek-gradient-text">start here.</span></>}
      points={['Free to start. No card needed.', 'Choose what you want to do. You can do more than one later.', 'Your details stay private. Vendors never see your email.']}
    >
      {!purpose ? (
        <>
          <h2 className="font-display text-3xl font-bold">What brings you here?</h2>
          <p className="mt-1.5 text-sm text-muted-foreground">Pick one to get started. It only decides where we take you first.</p>
          <ul className="mt-7 space-y-3">
            {options.map((p) => (
              <li key={p.id}>
                <button type="button" onClick={() => choose(p.id)} className="group flex w-full items-start gap-4 rounded-2xl border bg-card p-4 text-left shadow-sm transition-all hover:border-primary/50 hover:shadow-md focus-visible:ring-3 focus-visible:ring-ring/50">
                  <span className={cn('grid size-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br text-white', p.tone)}><p.icon className="size-5" /></span>
                  <span className="min-w-0 flex-1"><span className="block font-semibold">{p.title}</span><span className="mt-0.5 block text-sm text-muted-foreground">{p.text}</span></span>
                  <ArrowRight className="mt-1 size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-6 text-sm text-muted-foreground">Already have an account? <Link to="/login" state={from ? { from } : undefined} className="font-medium text-primary hover:underline">Sign in</Link></p>
        </>
      ) : purpose.id === 'attend' ? (
        <>
          <button type="button" onClick={() => choose(null)} className="mb-5 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />Back</button>
          <span className="grid size-14 place-items-center rounded-2xl bg-gradient-to-br from-ek-mint to-ek-sky text-white"><CalendarCheck className="size-7" /></span>
          <h2 className="mt-5 font-display text-3xl font-bold">No account needed</h2>
          <p className="mt-2 text-muted-foreground">To register for an event, open its page and press <strong className="text-foreground">Register</strong>. You fill in a short form with your name and email, and you get a pass you can show at the door.</p>
          <p className="mt-3 text-sm text-muted-foreground">An account is only for people who organize events, hire vendors or offer services.</p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Button size="lg" render={<Link to="/events" />} nativeButton={false}>Find an event</Button>
            <Button size="lg" variant="outline" onClick={() => choose(null)}>I want an account</Button>
          </div>
        </>
      ) : (
        <>
          <button type="button" onClick={() => choose(null)} className="mb-5 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />Change what I want to do</button>
          <div className="flex items-center gap-3">
            <span className={cn('grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br text-white', purpose.tone)}><purpose.icon className="size-5" /></span>
            <div><h2 className="font-display text-2xl font-bold">Create your account</h2><p className="text-sm text-muted-foreground">To {purpose.title.toLowerCase()}</p></div>
          </div>

          <form onSubmit={onSubmit} className="mt-7 space-y-5" noValidate>
            <div className="space-y-1.5">
              <Label htmlFor="name">Your name</Label>
              <Input id="name" autoComplete="name" autoFocus aria-invalid={!!errors.name} aria-describedby={errors.name ? 'name-err' : undefined} {...register('name')} />
              {errors.name && <p id="name-err" className="text-xs text-destructive">Enter your name (at least 2 characters).</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" autoComplete="email" aria-invalid={!!errors.email} aria-describedby={errors.email ? 'email-err' : undefined} {...register('email')} />
              {errors.email ? <p id="email-err" className="text-xs text-destructive">Enter a valid email address, like name@example.com.</p> : <p className="text-xs text-muted-foreground">You will use this to sign in.</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="password">Password</Label>
              <PasswordInput id="password" autoComplete="new-password" aria-invalid={!!errors.password} aria-describedby="password-help" {...register('password')} />
              <div id="password-help" className="space-y-1.5">
                <StrengthMeter password={watch('password') ?? ''} />
                <p className={errors.password ? 'text-xs text-destructive' : 'text-xs text-muted-foreground'}>Use at least 8 characters. A mix of letters and numbers is stronger.</p>
              </div>
            </div>
            {error && <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
            <Button type="submit" size="lg" className="h-11 w-full" disabled={isSubmitting}>{isSubmitting ? 'Creating your account…' : 'Create account'}</Button>
            {purpose.next && <p className="text-center text-xs text-muted-foreground">{purpose.next}</p>}
          </form>

          <p className="mt-6 text-xs text-muted-foreground">By creating an account you agree to our <Link to="/terms" className="underline hover:text-foreground">Terms</Link> and <Link to="/privacy" className="underline hover:text-foreground">Privacy policy</Link>.</p>
          <p className="mt-3 text-sm text-muted-foreground">Already have an account? <Link to="/login" state={from ? { from } : undefined} className="font-medium text-primary hover:underline">Sign in</Link></p>
        </>
      )}
    </AuthShell>
  );
}
