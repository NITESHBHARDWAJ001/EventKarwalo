import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Award, BadgeCheck, CalendarCheck, CheckCircle2, KeyRound, Lock, Megaphone, PartyPopper, QrCode, ShieldCheck, Sparkles, Store, Ticket, WifiOff, type LucideIcon } from 'lucide-react';
import { CategoryGlyph, Confetti, HeroScene, WaveDivider } from '@/components/art/Art';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { useSession } from '@/stores/session.store';
import { FAQ, FEATURES, ROLES, STEPS } from '@/features/marketing/content';
import { useMarketplaceEnabled, useVendorCategories } from '@/features/vendors/vendors.api';

const GRADIENTS = ['from-primary to-ek-pink', 'from-ek-violet to-ek-sky', 'from-ek-sun to-primary', 'from-ek-mint to-ek-sky', 'from-ek-pink to-ek-violet', 'from-ek-sky to-ek-violet'];

function FloatCard({ className, children, delay = 0 }: { className?: string; children: React.ReactNode; delay?: number }) {
  return <div className={cn('ek-glass ek-float absolute rounded-2xl p-3.5 text-left shadow-2xl', className)} style={{ animationDelay: `${delay}s` }}>{children}</div>;
}

function Hero({ vendorsOn, cta }: { vendorsOn: boolean; cta: React.ReactNode }) {
  return (
    <section className="ek-stage relative overflow-hidden">
      <div className="ek-dots absolute inset-0 opacity-50" aria-hidden />
      <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-5 pt-14 pb-24 sm:pt-20 lg:grid-cols-[1.05fr_1fr] lg:pb-28">
        <div className="ek-rise">
          <p className="ek-glass inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-medium text-white/90"><Sparkles className="size-3.5 text-ek-sun" />{vendorsOn ? 'Events and the people who make them happen' : 'The operating system for events'}</p>
          <h1 className="mt-6 font-display text-[2.6rem] leading-[1.06] font-extrabold sm:text-6xl">
            {vendorsOn ? <>Plan it. Book it.<br /><span className="ek-gradient-text">Run it.</span></> : <>Plan. Organize.<br />Manage. <span className="ek-gradient-text">Done.</span></>}
          </h1>
          <p className="mt-6 max-w-xl text-lg text-white/75">
            {vendorsOn
              ? 'Run registrations, QR check-in and certificates, then hire the DJs, caterers and photographers you need. Compare prices, chat and pay safely, all in one place.'
              : 'Registration, forms, tasks, schedules, QR check-in, certificates and analytics in one calm place, from the first sign-up to the last certificate.'}
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            {cta}
            {vendorsOn
              ? <Button size="lg" variant="outline" className="border-white/30 bg-white/5 text-white hover:bg-white/10 hover:text-white" render={<Link to="/vendors" />} nativeButton={false}>Browse vendors</Button>
              : <Button size="lg" variant="outline" className="border-white/30 bg-white/5 text-white hover:bg-white/10 hover:text-white" render={<Link to="/how-it-works" />} nativeButton={false}>See how it works</Button>}
          </div>
          <p className="mt-5 flex items-center gap-2 text-sm text-white/65"><CheckCircle2 className="size-4 text-ek-mint" />Just registering for an event? No account needed. <Link to="/events" className="font-medium text-white underline underline-offset-2">Find your event</Link></p>
        </div>

        <div className="relative mx-auto w-full max-w-lg">
          <HeroScene className="relative z-0" />
          <FloatCard className="top-4 left-0 w-44 sm:-left-6" delay={0.2}>
            <p className="text-[11px] text-white/60">SIET Tech Fest</p>
            <p className="font-display text-2xl font-bold">248 <span className="text-xs font-medium text-white/60">registered</span></p>
            <div className="mt-2 h-1.5 rounded-full bg-white/15"><div className="h-full w-4/5 rounded-full bg-gradient-to-r from-primary to-ek-pink" /></div>
          </FloatCard>
          {vendorsOn && (
            <FloatCard className="right-0 bottom-14 w-52 sm:-right-4" delay={1.1}>
              <p className="flex items-center gap-1.5 text-[11px] text-white/60"><BadgeCheck className="size-3.5 text-ek-mint" />2 quotes for "DJ for sangeet"</p>
              <p className="mt-1 font-display text-xl font-bold">₹24,000 <span className="text-xs font-medium text-white/60">lowest</span></p>
              <p className="text-[11px] text-ek-sun">★ 4.9 · 12 reviews</p>
            </FloatCard>
          )}
          <FloatCard className="top-24 right-0 hidden w-28 rotate-6 sm:block sm:-right-6" delay={2}>
            <svg viewBox="0 0 10 10" className="w-full" shapeRendering="crispEdges" aria-hidden>
              {Array.from({ length: 100 }, (_, i) => { const x = i % 10, y = Math.floor(i / 10); const c = (x < 3 && y < 3) || (x > 6 && y < 3) || (x < 3 && y > 6); return (c || (x * 7 + y * 13 + x * y) % 3 === 0) ? <rect key={i} x={x} y={y} width="1" height="1" fill="#fff" /> : null; })}
            </svg>
            <p className="mt-1 text-center text-[11px] font-medium">Entry pass</p>
          </FloatCard>
        </div>
      </div>
      <WaveDivider className="absolute inset-x-0 bottom-0" />
    </section>
  );
}

/** The four kinds of visitor, each with their own way in. This is the first thing that removes "which button is for me?". */
function Paths({ vendorsOn }: { vendorsOn: boolean }) {
  const paths: { icon: LucideIcon; title: string; text: string; cta: string; to: string; tone: string }[] = [
    { icon: Megaphone, title: 'I organize events', text: 'Registration, forms, schedules, QR check-in and certificates for your college, company or community.', cta: 'Start organizing', to: '/register?as=organize', tone: 'from-ek-violet to-ek-sky' },
    ...(vendorsOn ? [
      { icon: PartyPopper, title: 'I need vendors', text: 'Post what you need and compare prices from DJs, caterers, photographers and more near you.', cta: 'Hire vendors', to: '/register?as=hire', tone: 'from-primary to-ek-pink' },
      { icon: Store, title: 'I offer a service', text: 'Show your work, set your rates, get requests that match your area and get paid on the platform.', cta: 'Join as a vendor', to: '/register?as=vendor', tone: 'from-ek-sun to-primary' },
    ] : []),
    { icon: Ticket, title: 'I want to attend', text: 'No account needed. Find an event, press Register and get a pass for the door.', cta: 'Find an event', to: '/events', tone: 'from-ek-mint to-ek-sky' },
  ];
  return (
    <section className="mx-auto max-w-6xl px-5 pt-6 pb-4" aria-labelledby="paths">
      <p className="text-xs font-semibold tracking-[0.18em] text-primary uppercase">Start here</p>
      <h2 id="paths" className="mt-2 max-w-2xl font-display text-3xl font-bold sm:text-4xl">Which one sounds like you?</h2>
      <ul className={cn('mt-8 grid gap-4 sm:grid-cols-2', paths.length > 3 ? 'lg:grid-cols-4' : 'lg:grid-cols-3')}>
        {paths.map((p) => (
          <li key={p.title}>
            <Link to={p.to} className="ek-card-lift group flex h-full flex-col rounded-2xl border bg-card p-5 shadow-sm">
              <span className={cn('grid size-12 place-items-center rounded-xl bg-gradient-to-br text-white shadow-md', p.tone)}><p.icon className="size-6" /></span>
              <h3 className="mt-4 font-display text-lg font-bold">{p.title}</h3>
              <p className="mt-1.5 flex-1 text-sm text-muted-foreground">{p.text}</p>
              <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-primary">{p.cta}<ArrowRight className="size-4 transition-transform group-hover:translate-x-1" /></span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Marketplace() {
  const cats = useVendorCategories().data ?? [];
  const shown = cats.slice(0, 12);
  return (
    <section className="relative mt-16 overflow-hidden bg-ek-ink py-20 text-white">
      <div className="ek-dots absolute inset-0 opacity-40" aria-hidden />
      <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-5 lg:grid-cols-[1fr_1.1fr]">
        <div>
          <p className="text-xs font-semibold tracking-[0.18em] text-ek-sun uppercase">Vendor marketplace</p>
          <h2 className="mt-2 font-display text-3xl font-bold sm:text-4xl">Everyone your event needs, <span className="ek-gradient-text">one chat away.</span></h2>
          <p className="mt-4 text-white/75">Browse real profiles with photos, rates and reviews. Message a vendor directly, or post a request once and let matching vendors near you send their prices.</p>
          <ul className="mt-6 space-y-3 text-sm text-white/85">
            {['Compare quotes side by side, with ratings', 'Chat, quotes and payment stay on the platform', 'Your money is held until the job is done'].map((t) => <li key={t} className="flex items-center gap-2.5"><ShieldCheck className="size-4 shrink-0 text-ek-mint" />{t}</li>)}
          </ul>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button size="lg" render={<Link to="/vendors" />} nativeButton={false}>Browse vendors</Button>
            <Button size="lg" variant="outline" className="border-white/30 bg-white/5 text-white hover:bg-white/10 hover:text-white" render={<Link to="/requests/new" />} nativeButton={false}>Post a request</Button>
          </div>
        </div>
        <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4">
          {(shown.length ? shown : Array.from({ length: 12 }, (_, i) => ({ id: String(i), slug: '', name: '', vendorCount: 0 }))).map((c) => (
            <li key={c.id}>
              <Link to={c.slug ? `/vendors?category=${c.slug}` : '/vendors'} className="ek-glass ek-card-lift flex h-full flex-col items-center gap-2 rounded-2xl p-3 text-center">
                <CategoryGlyph slug={c.slug} className="size-11" />
                <span className="text-xs leading-tight font-medium text-white/90">{c.name || ' '}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function Features() {
  const picks = FEATURES.slice(0, 8);
  return (
    <section id="features" className="mx-auto max-w-6xl scroll-mt-20 px-5 py-20">
      <p className="text-xs font-semibold tracking-[0.18em] text-primary uppercase">For organizers</p>
      <h2 className="mt-2 max-w-2xl font-display text-3xl font-bold sm:text-4xl">Every part of an event, without a pile of spreadsheets.</h2>
      <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {picks.map(({ icon: Icon, title, body }, i) => (
          <div key={title} className={cn('ek-card-lift relative overflow-hidden rounded-2xl border bg-card p-6 shadow-sm', i === 0 && 'lg:col-span-2')}>
            <span className={cn('grid size-11 place-items-center rounded-xl bg-gradient-to-br text-white shadow-md', GRADIENTS[i % GRADIENTS.length])}><Icon className="size-5" /></span>
            <h3 className="mt-4 text-lg font-semibold">{title}</h3>
            <p className="mt-1.5 max-w-md text-sm text-muted-foreground">{body}</p>
            {i === 0 && <Confetti className="absolute -right-6 -bottom-8 hidden h-56 opacity-60 lg:block" />}
          </div>
        ))}
      </div>
      <div className="mt-8"><Button variant="outline" render={<Link to="/features" />} nativeButton={false}>See all features</Button></div>
    </section>
  );
}

function HowItWorks() {
  return (
    <section id="how" className="scroll-mt-20 bg-secondary/60 py-20">
      <div className="mx-auto max-w-6xl px-5">
        <p className="text-xs font-semibold tracking-[0.18em] text-primary uppercase">How it works</p>
        <h2 className="mt-2 max-w-2xl font-display text-3xl font-bold sm:text-4xl">From idea to certificate in four steps.</h2>
        <ol className="relative mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          <div className="absolute top-5 right-[12%] left-[12%] hidden h-0.5 bg-gradient-to-r from-primary via-ek-pink to-ek-violet opacity-40 lg:block" aria-hidden />
          {STEPS.map((s, i) => (
            <li key={s.n} className="relative rounded-2xl border bg-card p-5 shadow-sm">
              <span className={cn('relative grid size-10 place-items-center rounded-full bg-gradient-to-br font-display font-bold text-white shadow-md', GRADIENTS[i])}>{s.n}</span>
              <h3 className="mt-4 font-semibold">{s.title}</h3>
              <p className="mt-1.5 text-sm text-muted-foreground">{s.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function EventDay() {
  return (
    <section className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-20 lg:grid-cols-2">
      <div>
        <p className="text-xs font-semibold tracking-[0.18em] text-primary uppercase">Event-day ready</p>
        <h2 className="mt-2 font-display text-3xl font-bold sm:text-4xl">Venue Wi-Fi down? Keep scanning.</h2>
        <p className="mt-4 text-muted-foreground">The check-in screen loads a roster onto the device. Every scan is checked locally, saved and queued, then synced by itself when the connection is back. If two devices scan the same person, the earliest scan wins. Revoked passes are flagged, never silently accepted.</p>
      </div>
      <ul className="space-y-3">
        {([
          [WifiOff, 'Works with zero network after the first load', 'from-ek-violet to-ek-sky'],
          [QrCode, 'Passes are opaque tokens: no personal data inside the QR', 'from-primary to-ek-pink'],
          [CalendarCheck, 'A live dashboard shows check-ins, sessions and open tasks', 'from-ek-mint to-ek-sky'],
        ] as [LucideIcon, string, string][]).map(([Icon, t, tone]) => (
          <li key={t} className="flex items-center gap-4 rounded-2xl border bg-card p-4 shadow-sm"><span className={cn('grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br text-white', tone)}><Icon className="size-5" /></span><span className="text-sm">{t}</span></li>
        ))}
      </ul>
    </section>
  );
}

function VerifyBox() {
  const [code, setCode] = useState('');
  const navigate = useNavigate();
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (code.trim()) navigate(`/verify/${encodeURIComponent(code.trim().toUpperCase())}`); }} className="mx-auto mt-6 flex max-w-md gap-2">
      <Input aria-label="Certificate code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="XXXX-XXXX-XXXX" className="font-mono" />
      <Button type="submit">Verify</Button>
    </form>
  );
}

export function LandingPage() {
  const authed = useSession((s) => s.status) === 'authed';
  const vendorsOn = useMarketplaceEnabled().data === true;
  const cta = authed
    ? <Button size="lg" render={<Link to="/select-org" />} nativeButton={false}>Open your workspace</Button>
    : <Button size="lg" render={<Link to="/register" />} nativeButton={false}>Get started free</Button>;

  return (
    <div id="top">
      <Hero vendorsOn={vendorsOn} cta={cta} />
      <Paths vendorsOn={vendorsOn} />
      {vendorsOn && <Marketplace />}
      <Features />
      <HowItWorks />
      <EventDay />

      <section id="roles" className="scroll-mt-20 border-y bg-muted/50 py-20">
        <div className="mx-auto max-w-6xl px-5">
          <p className="text-xs font-semibold tracking-[0.18em] text-primary uppercase">Role-based experience</p>
          <h2 className="mt-2 max-w-2xl font-display text-3xl font-bold sm:text-4xl">Everyone sees exactly what they need.</h2>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {ROLES.map((r, i) => (
              <div key={r.who} className="ek-card-lift rounded-2xl border bg-card p-4">
                <span className={cn('grid size-9 place-items-center rounded-lg bg-gradient-to-br text-white', GRADIENTS[i % GRADIENTS.length])}><KeyRound className="size-4" /></span>
                <h3 className="mt-3 font-semibold">{r.who}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{r.what}</p>
              </div>
            ))}
          </div>
          <div className="mt-8 flex flex-wrap gap-6 text-sm text-muted-foreground">
            <span className="flex items-center gap-2"><ShieldCheck className="size-4 text-success" /> Permissions checked on the server</span>
            <span className="flex items-center gap-2"><Lock className="size-4 text-success" /> Organizations fully isolated</span>
            <span className="flex items-center gap-2"><KeyRound className="size-4 text-success" /> Custom roles, several per person</span>
          </div>
        </div>
      </section>

      <section id="verify" className="mx-auto max-w-3xl scroll-mt-20 px-5 py-20 text-center">
        <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-gradient-to-br from-ek-sun to-primary text-white shadow-md"><Award className="size-6" /></span>
        <h2 className="mt-4 font-display text-3xl font-bold">Verify a certificate</h2>
        <p className="mt-2 text-muted-foreground">Got a certificate issued through Event Karwalo? Enter its code to confirm it is genuine.</p>
        <VerifyBox />
      </section>

      <section id="faq" className="mx-auto max-w-3xl scroll-mt-20 px-5 pb-20">
        <h2 className="font-display text-3xl font-bold">Questions</h2>
        <div className="mt-6 divide-y rounded-2xl border bg-card shadow-sm">
          {FAQ.slice(0, 6).map((f) => (
            <details key={f.q} className="group p-5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium">{f.q}<span className="text-primary transition-transform group-open:rotate-45">+</span></summary>
              <p className="mt-2 text-sm text-muted-foreground">{f.a}</p>
            </details>
          ))}
        </div>
        <p className="mt-4 text-sm"><Link to="/faq" className="font-medium text-primary hover:underline">More questions →</Link></p>
      </section>

      <section className="ek-stage relative overflow-hidden">
        <div className="ek-dots absolute inset-0 opacity-50" aria-hidden />
        <Confetti className="absolute inset-0 h-full w-full opacity-40" />
        <div className="relative mx-auto max-w-4xl px-5 py-20 text-center">
          <h2 className="font-display text-3xl font-bold sm:text-5xl">Ready for your <span className="ek-gradient-text">next event?</span></h2>
          <p className="mx-auto mt-4 max-w-xl text-white/75">Set it up in about a minute. Turn on only what you need.</p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">{cta}{vendorsOn && <Button size="lg" variant="outline" className="border-white/30 bg-white/5 text-white hover:bg-white/10 hover:text-white" render={<Link to="/vendors" />} nativeButton={false}>Browse vendors</Button>}</div>
        </div>
      </section>
    </div>
  );
}
