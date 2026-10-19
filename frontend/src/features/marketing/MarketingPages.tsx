import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Briefcase, Building2, Check, GraduationCap, HeartHandshake, Search, ShieldCheck, Sparkles, SlidersHorizontal, WifiOff, type LucideIcon } from 'lucide-react';
import { SceneArt, type SceneName } from '@/components/art/Scenes';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useMarketplaceEnabled } from '@/features/vendors/vendors.api';
import { FAQ, FEATURES, PRINCIPLES, ROLES, STEPS } from './content';
import { Chips, SectionHead, StartCta, TINTS, ZigZag } from './ExplainerParts';
import { PageHero } from './PublicLayout';

// ------------------------------------------------------------------ features

const FEATURE_SCENE: Record<string, { scene: SceneName; group: 'plan' | 'collect' | 'run' | 'follow' | 'control' }> = {
  'Guided event setup': { scene: 'setup', group: 'plan' }, 'Form builder': { scene: 'form', group: 'collect' }, 'Data collections': { scene: 'data', group: 'collect' },
  'Tasks & assignments': { scene: 'tasks', group: 'plan' }, 'Schedule with conflicts': { scene: 'schedule', group: 'plan' }, 'Public event page': { scene: 'page', group: 'collect' },
  'QR passes & check-in': { scene: 'qr', group: 'run' }, 'Works offline': { scene: 'offline', group: 'run' }, 'Verifiable certificates': { scene: 'certificate', group: 'follow' },
  'Feedback & analytics': { scene: 'analytics', group: 'follow' }, 'Roles & permissions': { scene: 'roles', group: 'control' }, 'Clone an event': { scene: 'clone', group: 'plan' },
};
const GROUPS = [['all', 'All'], ['plan', 'Plan'], ['collect', 'Collect'], ['run', 'Run the day'], ['follow', 'Follow up'], ['control', 'Control']] as const;

export function FeaturesPage() {
  const [group, setGroup] = useState<(typeof GROUPS)[number][0]>('all');
  const shown = FEATURES.filter((f) => group === 'all' || FEATURE_SCENE[f.title]?.group === group);
  return (
    <>
      <PageHero eyebrow="Features" title="Everything an event needs, in one place.">Twelve connected modules. Turn on the ones you need; the rest stay out of the way.</PageHero>
      <section className="mx-auto max-w-6xl px-5 py-12">
        <div className="sticky top-16 z-20 -mx-5 border-b bg-background/90 px-5 py-3 backdrop-blur">
          <Chips label="Filter features" value={group} onChange={setGroup} items={GROUPS.map(([id, label]) => ({ id, label, count: id === 'all' ? FEATURES.length : FEATURES.filter((f) => FEATURE_SCENE[f.title]?.group === id).length }))} />
        </div>
        <div className="mt-8 grid gap-6 md:grid-cols-2">
          {shown.map(({ title, body, details }, i) => (
            <article key={title} className="ek-card-lift overflow-hidden rounded-3xl border bg-card shadow-sm">
              <div className="p-3 pb-0"><SceneArt name={FEATURE_SCENE[title]?.scene ?? 'setup'} tint={TINTS[i % TINTS.length]} className="rounded-2xl" /></div>
              <div className="p-6">
                <h2 className="font-display text-xl font-bold">{title}</h2>
                <p className="mt-1.5 text-sm text-muted-foreground">{body}</p>
                <ul className="mt-4 space-y-2 text-sm">
                  {details.map((d) => <li key={d} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-success" />{d}</li>)}
                </ul>
              </div>
            </article>
          ))}
        </div>
      </section>
      <StartCta />
    </>
  );
}

// ------------------------------------------------------------------ how it works

const STEP_SCENE: SceneName[] = ['setup', 'form', 'qr', 'certificate'];

export function HowItWorksPage() {
  const vendorsOn = useMarketplaceEnabled().data === true;
  return (
    <>
      <PageHero eyebrow="How it works" title="From idea to certificate in four steps.">One flow, whether it is a 30-person workshop or a 3,000-person fest.</PageHero>

      <section className="mx-auto max-w-5xl px-5 py-16">
        <ol className="relative space-y-14">
          <div className="absolute top-6 bottom-6 left-[1.45rem] hidden w-0.5 bg-gradient-to-b from-primary via-ek-pink to-ek-violet opacity-30 md:block" aria-hidden />
          {STEPS.map((st, i) => (
            <li key={st.n} className="relative md:pl-16">
              <span className="absolute top-0 left-0 hidden size-12 place-items-center rounded-2xl bg-gradient-to-br from-primary to-ek-pink font-display text-xl font-extrabold text-white shadow-lg md:grid">{st.n}</span>
              <ZigZag scene={STEP_SCENE[i] ?? 'setup'} tint={TINTS[i % TINTS.length]} flip={i % 2 === 1}>
                <p className="text-xs font-semibold tracking-[0.18em] text-primary uppercase md:hidden">Step {st.n}</p>
                <h2 className="font-display text-2xl font-bold">{st.title}</h2>
                <p className="mt-2 text-muted-foreground">{st.body}</p>
                <p className="mt-3 rounded-xl bg-muted/70 p-4 text-sm">{st.more}</p>
              </ZigZag>
            </li>
          ))}
        </ol>
      </section>

      <section className="border-y bg-muted/40">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-16 lg:grid-cols-[1fr_1.4fr]">
          <div>
            <SectionHead eyebrow="Roles" title="Everyone sees exactly what they need.">Permissions are checked on the server, so hiding a screen is never the only protection.</SectionHead>
            <div className="mt-6 max-w-sm"><SceneArt name="roles" tint="v" /></div>
          </div>
          <ul className="grid gap-3 sm:grid-cols-2">
            {ROLES.map((r, i) => (
              <li key={r.who} className={cn('ek-card-lift rounded-2xl border bg-card p-4 shadow-sm', i === 0 && 'sm:col-span-2')}>
                <span className="grid size-9 place-items-center rounded-lg bg-gradient-to-br from-ek-violet to-ek-sky text-white"><ShieldCheck className="size-4" /></span>
                <h3 className="mt-3 font-semibold">{r.who}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{r.what}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {vendorsOn && (
        <section className="mx-auto max-w-5xl px-5 py-16">
          <ZigZag scene="quotes" tint="a">
            <p className="text-xs font-semibold tracking-[0.18em] text-primary uppercase">Need vendors too?</p>
            <h2 className="mt-2 font-display text-2xl font-bold sm:text-3xl">Hire DJs, caterers and photographers in the same place.</h2>
            <p className="mt-3 text-muted-foreground">Post what you need and compare prices from vendors near you, or message them directly. Chat, quotes and payment stay on the platform.</p>
            <div className="mt-5 flex flex-wrap gap-3"><Button render={<Link to="/vendors/how-it-works" />} nativeButton={false}>See how hiring works</Button><Button variant="outline" render={<Link to="/vendors" />} nativeButton={false}>Browse vendors</Button></div>
          </ZigZag>
        </section>
      )}
      <StartCta />
    </>
  );
}

// ------------------------------------------------------------------ about

const PRINCIPLE_ICON: LucideIcon[] = [SlidersHorizontal, Sparkles, WifiOff, ShieldCheck];
const AUDIENCE: { icon: LucideIcon; title: string; text: string; tone: string }[] = [
  { icon: GraduationCap, title: 'Colleges and universities', text: 'Fests, hackathons, workshops and club events.', tone: 'from-ek-violet to-ek-sky' },
  { icon: Building2, title: 'Companies', text: 'Conferences, offsites and internal events.', tone: 'from-primary to-ek-pink' },
  { icon: Briefcase, title: 'Event companies', text: 'Running events for clients, each in its own space.', tone: 'from-ek-sun to-primary' },
  { icon: HeartHandshake, title: 'NGOs and communities', text: 'Drives, meet-ups, camps and volunteer days.', tone: 'from-ek-mint to-ek-sky' },
];

export function AboutPage() {
  return (
    <>
      <PageHero eyebrow="About" title="Events run better when the tools get out of the way.">
        Event Karwalo started from a simple frustration: registrations in one spreadsheet, tasks in a chat group, check-in on paper. We wanted one calm place that covers the whole event, before, during and after.
      </PageHero>

      <section className="mx-auto max-w-6xl px-5 py-16">
        <SectionHead eyebrow="Principles" title="What we believe" />
        <div className="mt-10 grid gap-5 sm:grid-cols-2">
          {PRINCIPLES.map((p, i) => {
            const Icon = PRINCIPLE_ICON[i % PRINCIPLE_ICON.length]!;
            return (
              <div key={p.title} className="ek-card-lift flex gap-4 rounded-3xl border bg-card p-6 shadow-sm">
                <span className={cn('grid size-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br text-white shadow-md', AUDIENCE[i % AUDIENCE.length]!.tone)}><Icon className="size-6" /></span>
                <div><h3 className="font-display text-lg font-bold">{p.title}</h3><p className="mt-1.5 text-sm text-muted-foreground">{p.body}</p></div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="border-y bg-muted/40">
        <div className="mx-auto max-w-6xl px-5 py-16">
          <SectionHead eyebrow="Who it is for" title="One product, many kinds of events">Nothing about an "event type" is hard-coded. You decide the sub-events, the forms, the roles and the modules.</SectionHead>
          <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {AUDIENCE.map((a) => (
              <li key={a.title} className="ek-card-lift rounded-2xl border bg-card p-5 shadow-sm">
                <span className={cn('grid size-11 place-items-center rounded-xl bg-gradient-to-br text-white', a.tone)}><a.icon className="size-5" /></span>
                <h3 className="mt-4 font-semibold">{a.title}</h3><p className="mt-1 text-sm text-muted-foreground">{a.text}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>
      <StartCta title="See if it fits your event." />
    </>
  );
}

// ------------------------------------------------------------------ faq

export function FaqPage() {
  const [q, setQ] = useState('');
  const hits = useMemo(() => FAQ.filter((f) => !q.trim() || (f.q + ' ' + f.a).toLowerCase().includes(q.trim().toLowerCase())), [q]);
  return (
    <>
      <PageHero eyebrow="FAQ" title="Questions, answered.">Short answers to the things people ask first.</PageHero>
      <section className="mx-auto grid max-w-6xl gap-10 px-5 py-14 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div>
          <div className="relative">
            <Search className="pointer-events-none absolute top-3 left-3.5 size-4 text-muted-foreground" />
            <input aria-label="Search questions" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search the questions" className="h-11 w-full rounded-xl border border-input bg-card pr-4 pl-10 text-sm shadow-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50" />
          </div>
          <p className="mt-3 text-sm text-muted-foreground" aria-live="polite">{q.trim() ? `${hits.length} of ${FAQ.length} questions` : `${FAQ.length} questions`}</p>
          {hits.length === 0
            ? <div className="mt-6 rounded-2xl border bg-card p-10 text-center"><SceneArt name="faq" tint="v" className="mx-auto max-w-[14rem]" /><p className="mt-3 font-medium">Nothing matches “{q}”.</p><p className="text-sm text-muted-foreground">Try a single word, like “offline” or “account”.</p></div>
            : (
              <div className="mt-4 divide-y rounded-2xl border bg-card shadow-sm">
                {hits.map((f) => (
                  <details key={f.q} className="group p-5" open={!!q.trim()}>
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium">{f.q}<span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary/10 text-primary transition-transform group-open:rotate-45">+</span></summary>
                    <p className="mt-3 text-sm text-muted-foreground">{f.a}</p>
                  </details>
                ))}
              </div>
            )}
        </div>
        <aside className="hidden lg:block">
          <div className="sticky top-28 rounded-3xl border bg-card p-4 shadow-sm">
            <SceneArt name="faq" tint="v" className="rounded-2xl" />
            <p className="mt-4 font-display font-bold">Still deciding?</p>
            <p className="mt-1 text-sm text-muted-foreground">See the whole flow in four short steps.</p>
            <Button className="mt-4 w-full" variant="outline" render={<Link to="/how-it-works" />} nativeButton={false}>How it works</Button>
          </div>
        </aside>
      </section>
      <StartCta />
    </>
  );
}

const slug = (h: string) => h.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function Legal({ eyebrow, title, updated, sections }: { eyebrow: string; title: string; updated: string; sections: { h: string; p: string[] }[] }) {
  return (
    <>
      <PageHero eyebrow={eyebrow} title={title}>Last updated {updated}.</PageHero>
      <div className="mx-auto grid max-w-5xl gap-10 px-5 py-14 lg:grid-cols-[14rem_minmax(0,1fr)]">
        <nav aria-label="On this page" className="hidden lg:block">
          <div className="sticky top-28">
            <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">On this page</p>
            <ul className="mt-3 space-y-1 border-l">
              {sections.map((s) => <li key={s.h}><a href={`#${slug(s.h)}`} className="-ml-px block border-l-2 border-transparent py-1 pl-3 text-sm text-muted-foreground hover:border-primary hover:text-foreground">{s.h}</a></li>)}
            </ul>
          </div>
        </nav>
        <article className="space-y-10">
          {sections.map((s, i) => (
            <section key={s.h} id={slug(s.h)} className="scroll-mt-28">
              <h2 className="flex items-center gap-3 font-display text-xl font-bold"><span className="grid size-7 place-items-center rounded-lg bg-gradient-to-br from-primary to-ek-pink text-xs font-extrabold text-white">{i + 1}</span>{s.h}</h2>
              {s.p.map((t) => <p key={t} className="mt-3 text-muted-foreground">{t}</p>)}
            </section>
          ))}
        </article>
      </div>
    </>
  );
}

export function PrivacyPage() {
  return (
    <Legal eyebrow="Legal" title="Privacy" updated="23 September 2026" sections={[
      { h: 'Who is responsible for what', p: ['Event Karwalo provides the software. When an organizer collects registrations, feedback or other responses through it, the organizer decides what is collected and why, and is responsible for that data. We store and process it on their behalf.'] },
      { h: 'What we collect', p: ['Account data: your name, email address and a hashed password.', 'Organization data: the events, forms, tasks, people and files that organizers add.', 'Participant data: whatever an organizer’s forms ask for, such as name, email and phone. Registrants do not need an account.', 'Activity records: a log of changes made inside an organization, visible to its administrators.'] },
      { h: 'Cookies and storage', p: ['We use one httpOnly cookie to keep you signed in, and browser storage to keep the app working offline (for example a cached check-in roster). We do not use advertising or third-party tracking cookies.'] },
      { h: 'Who else handles data', p: ['Uploaded images and files are stored with our media provider, Cloudinary. Data is otherwise kept in our database and is not sold or shared for marketing.'] },
      { h: 'Separation between organizations', p: ['Each organization’s data is isolated. Access is checked on the server for every request, and public pages show only what an organizer has chosen to publish.'] },
      { h: 'Your choices', p: ['You can change your name and password from your account page. To ask for access to, correction of, or deletion of data held about you, contact the organizer who collected it, or us for account data.'] },
    ]} />
  );
}

export function TermsPage() {
  return (
    <Legal eyebrow="Legal" title="Terms of use" updated="23 September 2026" sections={[
      { h: 'Using Event Karwalo', p: ['By creating an account or using the service you agree to these terms. You must be able to enter a binding agreement and give accurate information.'] },
      { h: 'Your account', p: ['Keep your password secret and tell us if you think your account was accessed without permission. You are responsible for activity under your account and for the people you give access to.'] },
      { h: 'Your content and data', p: ['You own the content and data you put into the service. You are responsible for having the right to collect it, for telling participants how it will be used, and for complying with the laws that apply to your event.'] },
      { h: 'Acceptable use', p: ['Do not use the service to break the law, send spam, harm others, attempt to access other organizations’ data, or disrupt the platform.'] },
      { h: 'Certificates', p: ['Certificates you issue can be verified publicly by their code. You are responsible for who you issue them to, and may revoke them at any time.'] },
      { h: 'Availability', p: ['We work to keep the service reliable but provide it “as is”, without a guarantee of uninterrupted operation. Offline check-in is designed to keep working through connectivity loss, but you should keep a fallback for critical events.'] },
      { h: 'Changes', p: ['We may update these terms and will change the date above when we do. Continuing to use the service means you accept the updated terms.'] },
    ]} />
  );
}
