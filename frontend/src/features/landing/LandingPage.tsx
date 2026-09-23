import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ClipboardList, Award, KeyRound, Lock, QrCode, ShieldCheck, Sparkles, Users, WifiOff, type LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useSession } from '@/stores/session.store';
import { FAQ, FEATURES, ROLES, STEPS } from '@/features/marketing/content';

function HeroVisual() {
  return (
    <div className="relative mx-auto w-full max-w-md" aria-hidden>
      <div className="absolute -inset-6 -z-10 rounded-[2rem] bg-[var(--ek-surface-muted)]" />
      <div className="rounded-2xl border bg-card p-5 shadow-[var(--ek-shadow-md)]">
        <div className="flex items-center justify-between">
          <div>
            <p className="font-heading text-lg font-semibold">SIET Tech Fest</p>
            <p className="text-xs text-muted-foreground">12–13 Nov · Main Auditorium</p>
          </div>
          <span className="rounded-full bg-success/15 px-2.5 py-0.5 text-xs font-medium text-success">Published</span>
        </div>
        <div className="mt-5 grid grid-cols-3 gap-3 text-center">
          {[['248', 'Registered'], ['186', 'Approved'], ['142', 'Checked in']].map(([v, l]) => (
            <div key={l} className="rounded-xl bg-muted px-2 py-3">
              <p className="font-heading text-2xl font-semibold">{v}</p>
              <p className="text-[11px] text-muted-foreground">{l}</p>
            </div>
          ))}
        </div>
        <div className="mt-5 space-y-2.5">
          {[['Opening keynote', 92, 'var(--ek-primary)'], ['Robotics workshop', 64, 'var(--ek-primary)'], ['Hackathon round 1', 38, 'var(--ek-primary)']].map(([l, p, c]) => (
            <div key={l as string}>
              <div className="flex justify-between text-xs"><span>{l}</span><span className="text-muted-foreground">{p}%</span></div>
              <div className="mt-1 h-1.5 rounded-full bg-muted"><div className="h-full rounded-full" style={{ width: `${p}%`, background: c as string }} /></div>
            </div>
          ))}
        </div>
      </div>
      <div className="absolute right-2 -bottom-8 w-32 rotate-3 rounded-xl border bg-card p-3 shadow-[var(--ek-shadow-md)] sm:right-0">
        <svg viewBox="0 0 10 10" className="w-full" shapeRendering="crispEdges">
          {Array.from({ length: 100 }, (_, i) => {
            const x = i % 10, y = Math.floor(i / 10);
            const corner = (x < 3 && y < 3) || (x > 6 && y < 3) || (x < 3 && y > 6);
            return (corner || (x * 7 + y * 13 + x * y) % 3 === 0) ? <rect key={i} x={x} y={y} width="1" height="1" fill="var(--ek-secondary)" /> : null;
          })}
        </svg>
        <p className="mt-1.5 text-center text-[11px] font-medium">Entry pass</p>
      </div>
    </div>
  );
}

function VerifyBox() {
  const [code, setCode] = useState('');
  const navigate = useNavigate();
  return (
    <form
      onSubmit={(e) => { e.preventDefault(); if (code.trim()) navigate(`/verify/${encodeURIComponent(code.trim().toUpperCase())}`); }}
      className="mx-auto mt-6 flex max-w-md gap-2"
    >
      <Input aria-label="Certificate code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="XXXX-XXXX-XXXX" className="font-mono" />
      <Button type="submit">Verify</Button>
    </form>
  );
}

export function LandingPage() {
  const authed = useSession((s) => s.status) === 'authed';
  const cta = authed
    ? <Button size="lg" render={<Link to="/select-org" />} nativeButton={false}>Open your workspace</Button>
    : <Button size="lg" render={<Link to="/register" />} nativeButton={false}>Create your account</Button>;

  return (
    <>
      <div id="top">
        <section className="mx-auto grid max-w-6xl items-center gap-14 px-5 py-16 sm:py-24 lg:grid-cols-[1.1fr_1fr]">
          <div>
            <p className="inline-flex items-center gap-1.5 rounded-full border bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
              <Sparkles className="size-3.5 text-primary" /> The operating system for events
            </p>
            <h1 className="mt-5 font-heading text-5xl leading-[1.05] font-semibold tracking-tight sm:text-6xl">
              Plan. Organize.<br />Manage. <span className="text-primary">Done.</span>
            </h1>
            <p className="mt-5 max-w-xl text-lg text-muted-foreground">
              Registration, forms, tasks, schedules, QR check-in, certificates and analytics in one calm place, from the first sign-up to the last certificate. Built for colleges, fests and conferences.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              {cta}
              <Button size="lg" variant="outline" render={<Link to="/how-it-works" />} nativeButton={false}>See how it works</Button>
            </div>
            <p className="mt-4 text-xs text-muted-foreground">Participants never need an account: they register from a public link.</p>
          </div>
          <HeroVisual />
        </section>

        <section className="border-y bg-muted/50">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-x-10 gap-y-3 px-5 py-6 text-sm text-muted-foreground">
            <span className="font-medium text-foreground">Made for</span>
            {['Colleges & universities', 'Companies', 'Event companies', 'NGOs', 'Communities'].map((t) => <span key={t}>{t}</span>)}
          </div>
        </section>

        <section id="features" className="mx-auto max-w-6xl scroll-mt-20 px-5 py-20">
          <p className="text-xs font-semibold tracking-[0.18em] text-primary uppercase">Everything in one place</p>
          <h2 className="mt-2 max-w-2xl font-heading text-3xl font-semibold sm:text-4xl">Every part of an event, without a pile of spreadsheets.</h2>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.slice(0, 6).map(({ icon: Icon, title, body }) => (
              <div key={title} className="rounded-xl border bg-card p-5 shadow-sm">
                <span className="grid size-10 place-items-center rounded-lg bg-primary/10 text-primary"><Icon className="size-5" /></span>
                <h3 className="mt-4 font-semibold">{title}</h3>
                <p className="mt-1.5 text-sm text-muted-foreground">{body}</p>
              </div>
            ))}
          </div>
          <div className="mt-8"><Button variant="outline" render={<Link to="/features" />} nativeButton={false}>See all features</Button></div>
        </section>

        <section id="how" className="scroll-mt-20 bg-secondary/60 py-20">
          <div className="mx-auto max-w-6xl px-5">
            <p className="text-xs font-semibold tracking-[0.18em] text-primary uppercase">How it works</p>
            <h2 className="mt-2 max-w-2xl font-heading text-3xl font-semibold sm:text-4xl">From idea to certificate in four steps.</h2>
            <ol className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {STEPS.map((s) => (
                <li key={s.n} className="rounded-xl border bg-card p-5">
                  <span className="grid size-9 place-items-center rounded-full bg-primary font-semibold text-primary-foreground">{s.n}</span>
                  <h3 className="mt-4 font-semibold">{s.title}</h3>
                  <p className="mt-1.5 text-sm text-muted-foreground">{s.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-20 lg:grid-cols-2">
          <div>
            <p className="text-xs font-semibold tracking-[0.18em] text-primary uppercase">Event-day ready</p>
            <h2 className="mt-2 font-heading text-3xl font-semibold sm:text-4xl">Venue Wi-Fi down? Keep scanning.</h2>
            <p className="mt-4 text-muted-foreground">
              The check-in screen loads a roster onto the device. Every scan is checked locally, saved, and queued. When the connection is back, it syncs by itself. If two devices scan the same person, the earliest scan wins. Passes that were revoked in the meantime are flagged, never silently accepted.
            </p>
          </div>
          <ul className="space-y-3">
            {[
              [WifiOff, 'Works with zero network after the first load'],
              [QrCode, 'Passes are opaque tokens: no personal data inside the QR'],
              [ClipboardList, 'A live dashboard shows check-ins, sessions and open tasks'],
            ].map(([Icon, t]) => {
              const I = Icon as LucideIcon;
              return <li key={t as string} className="flex items-center gap-3 rounded-xl border bg-card p-4"><I className="size-5 shrink-0 text-primary" /><span className="text-sm">{t as string}</span></li>;
            })}
          </ul>
        </section>

        <section id="roles" className="scroll-mt-20 border-y bg-muted/50 py-20">
          <div className="mx-auto max-w-6xl px-5">
            <p className="text-xs font-semibold tracking-[0.18em] text-primary uppercase">Role-based experience</p>
            <h2 className="mt-2 max-w-2xl font-heading text-3xl font-semibold sm:text-4xl">Everyone sees exactly what they need.</h2>
            <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              {ROLES.map((r) => (
                <div key={r.who} className="rounded-xl border bg-card p-4">
                  <Users className="size-5 text-primary" />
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
          <Award className="mx-auto size-8 text-primary" />
          <h2 className="mt-3 font-heading text-3xl font-semibold">Verify a certificate</h2>
          <p className="mt-2 text-muted-foreground">Got a certificate issued through Event Karwalo? Enter its code to confirm it is genuine.</p>
          <VerifyBox />
        </section>

        <section id="faq" className="mx-auto max-w-3xl scroll-mt-20 px-5 pb-20">
          <h2 className="font-heading text-3xl font-semibold">Questions</h2>
          <div className="mt-6 divide-y rounded-xl border bg-card">
            {FAQ.slice(0, 6).map((f) => (
              <details key={f.q} className="group p-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium">
                  {f.q}<span className="text-primary transition-transform group-open:rotate-45">+</span>
                </summary>
                <p className="mt-2 text-sm text-muted-foreground">{f.a}</p>
              </details>
            ))}
          </div>
          <p className="mt-4 text-sm"><Link to="/faq" className="font-medium text-primary hover:underline">More questions →</Link></p>
        </section>

        <section className="bg-secondary text-[var(--ek-secondary-fg)]">
          <div className="mx-auto max-w-4xl px-5 py-16 text-center">
            <h2 className="font-heading text-3xl font-semibold sm:text-4xl">Ready to run your next event?</h2>
            <p className="mt-3 opacity-80">Set it up in about a minute. Turn on only what you need.</p>
            <div className="mt-7">{cta}</div>
          </div>
        </section>
      </div>

    </>
  );
}
