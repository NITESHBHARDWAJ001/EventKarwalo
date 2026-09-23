import { Link } from 'react-router-dom';
import { Check, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useSession } from '@/stores/session.store';
import { FAQ, FEATURES, PRINCIPLES, ROLES, STEPS } from './content';
import { PageHero } from './PublicLayout';

function StartCta({ title = 'Ready to run your next event?' }: { title?: string }) {
  const authed = useSession((s) => s.status) === 'authed';
  return (
    <section className="bg-secondary text-[var(--ek-secondary-fg)]">
      <div className="mx-auto max-w-4xl px-5 py-14 text-center">
        <h2 className="font-heading text-3xl font-semibold">{title}</h2>
        <p className="mt-2 opacity-80">Set it up in about a minute. Turn on only what you need.</p>
        <div className="mt-6"><Button size="lg" render={<Link to={authed ? '/select-org' : '/register'} />} nativeButton={false}>{authed ? 'Open your workspace' : 'Create your account'}</Button></div>
      </div>
    </section>
  );
}

export function FeaturesPage() {
  return (
    <>
      <PageHero eyebrow="Features" title="Everything an event needs, in one place.">Twelve connected modules. Turn on the ones you need; the rest stay out of the way.</PageHero>
      <section className="mx-auto max-w-6xl px-5 py-16">
        <div className="grid gap-6 md:grid-cols-2">
          {FEATURES.map(({ icon: Icon, title, body, details }) => (
            <article key={title} className="rounded-xl border bg-card p-6 shadow-sm">
              <span className="grid size-11 place-items-center rounded-lg bg-primary/10 text-primary"><Icon className="size-5" /></span>
              <h2 className="mt-4 text-lg font-semibold">{title}</h2>
              <p className="mt-1.5 text-sm text-muted-foreground">{body}</p>
              <ul className="mt-4 space-y-2 text-sm">
                {details.map((d) => <li key={d} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-success" />{d}</li>)}
              </ul>
            </article>
          ))}
        </div>
      </section>
      <StartCta />
    </>
  );
}

export function HowItWorksPage() {
  return (
    <>
      <PageHero eyebrow="How it works" title="From idea to certificate in four steps.">One flow, whether it is a 30-person workshop or a 3,000-person fest.</PageHero>
      <section className="mx-auto max-w-4xl px-5 py-16">
        <ol className="space-y-6">
          {STEPS.map((s) => (
            <li key={s.n} className="flex gap-5 rounded-xl border bg-card p-6 shadow-sm">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary font-semibold text-primary-foreground">{s.n}</span>
              <div>
                <h2 className="text-xl font-semibold">{s.title}</h2>
                <p className="mt-1.5 text-muted-foreground">{s.body}</p>
                <p className="mt-3 text-sm">{s.more}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>
      <section className="border-y bg-muted/40">
        <div className="mx-auto max-w-6xl px-5 py-16">
          <h2 className="font-heading text-3xl font-semibold">Everyone sees exactly what they need.</h2>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {ROLES.map((r) => (
              <div key={r.who} className="rounded-xl border bg-card p-4">
                <Users className="size-5 text-primary" />
                <h3 className="mt-3 font-semibold">{r.who}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{r.what}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
      <StartCta />
    </>
  );
}

export function AboutPage() {
  return (
    <>
      <PageHero eyebrow="About" title="Events run better when the tools get out of the way.">
        Event Karwalo started from a simple frustration: registrations in one spreadsheet, tasks in a chat group, check-in on paper. We wanted one calm place that covers the whole event, before, during and after.
      </PageHero>
      <section className="mx-auto max-w-6xl px-5 py-16">
        <h2 className="font-heading text-3xl font-semibold">What we believe</h2>
        <div className="mt-8 grid gap-5 sm:grid-cols-2">
          {PRINCIPLES.map((p) => (
            <div key={p.title} className="rounded-xl border bg-card p-6 shadow-sm">
              <h3 className="font-semibold">{p.title}</h3>
              <p className="mt-1.5 text-sm text-muted-foreground">{p.body}</p>
            </div>
          ))}
        </div>
      </section>
      <section className="border-t bg-muted/40">
        <div className="mx-auto max-w-3xl px-5 py-16">
          <h2 className="font-heading text-3xl font-semibold">Who uses it</h2>
          <p className="mt-4 text-muted-foreground">
            Colleges and universities running fests, hackathons and workshops; companies running conferences and internal events; event companies running events for clients; NGOs and communities running drives, meet-ups and camps.
          </p>
          <p className="mt-4 text-muted-foreground">
            The same product covers all of them because nothing about an “event type” is hard-coded. You decide the sub-events, the forms, the roles and the modules.
          </p>
        </div>
      </section>
      <StartCta title="See if it fits your event." />
    </>
  );
}

export function FaqPage() {
  return (
    <>
      <PageHero eyebrow="FAQ" title="Questions, answered." />
      <section className="mx-auto max-w-3xl px-5 py-14">
        <div className="divide-y rounded-xl border bg-card">
          {FAQ.map((f) => (
            <details key={f.q} className="group p-5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium">
                {f.q}<span className="text-primary transition-transform group-open:rotate-45">+</span>
              </summary>
              <p className="mt-2 text-sm text-muted-foreground">{f.a}</p>
            </details>
          ))}
        </div>
      </section>
      <StartCta />
    </>
  );
}

function Legal({ eyebrow, title, updated, sections }: { eyebrow: string; title: string; updated: string; sections: { h: string; p: string[] }[] }) {
  return (
    <>
      <PageHero eyebrow={eyebrow} title={title}>Last updated {updated}.</PageHero>
      <article className="mx-auto max-w-3xl space-y-8 px-5 py-14">
        {sections.map((s) => (
          <section key={s.h}>
            <h2 className="text-xl font-semibold">{s.h}</h2>
            {s.p.map((t) => <p key={t} className="mt-2 text-muted-foreground">{t}</p>)}
          </section>
        ))}
      </article>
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
