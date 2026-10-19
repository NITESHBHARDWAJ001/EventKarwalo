import { Link } from 'react-router-dom';
import { CalendarCheck, FileText, Gavel, MessageSquare, ShieldCheck, Wallet } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { PageHero } from '@/features/marketing/PublicLayout';

const STEPS = [
  { icon: FileText, title: 'Find or post', text: 'Browse vendors near you and message the ones you like, or post what you need once and let matching vendors come to you.' },
  { icon: Gavel, title: 'Compare prices', text: 'Vendors in your area send a price. They can lower it until you decide, and you see every bid side by side.' },
  { icon: MessageSquare, title: 'Chat on the platform', text: 'Ask questions and agree the details in our chat. Phone numbers, links and payment IDs are blocked so nobody gets pulled away.' },
  { icon: Wallet, title: 'Pay safely', text: 'You pay Event Karwalo, not the vendor. Your money is held until the work is done.' },
  { icon: CalendarCheck, title: 'Event day, then release', text: 'Once the work is done you confirm it, and the vendor is paid. A problem? Raise it and our team decides fairly.' },
];

const FAQ = [
  ['Why can I not share a phone number?', 'Everything in one place means both sides are protected: there is a record of what was agreed, the money is held safely, and reviews come only from real jobs.'],
  ['What does it cost?', 'It is free to browse, post a request and chat. Vendors pay a small percentage only when they are paid for a job. The exact fee is shown on every offer.'],
  ['What if a vendor asks me to pay outside?', 'Please report them from their profile. Vendors who take payment outside the platform are removed.'],
  ['What if the vendor cancels?', 'You are refunded in full. If you cancel, you get your money back when the event is more than 3 days away.'],
  ['How do vendors get paid?', 'After you confirm the work is done, the platform releases the vendor share minus the fee to the UPI or bank account they added.'],
];

export function VendorHowItWorksPage() {
  return (
    <>
      <PageHero eyebrow="Vendors" title="How hiring a vendor works">Find the right DJ, caterer or photographer, agree everything in one place, and pay only when you are happy.</PageHero>
      <section className="mx-auto max-w-4xl px-5 py-12">
        <ol className="space-y-6">
          {STEPS.map((s, i) => (
            <li key={s.title} className="flex gap-4">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><s.icon className="size-5" /></span>
              <div><h2 className="font-semibold">{i + 1}. {s.title}</h2><p className="mt-1 text-sm text-muted-foreground">{s.text}</p></div>
            </li>
          ))}
        </ol>
        <div className="mt-10 flex flex-wrap gap-3">
          <Button render={<Link to="/vendors" />} nativeButton={false}>Browse vendors</Button>
          <Button variant="outline" render={<Link to="/requests/new" />} nativeButton={false}>Post a request</Button>
        </div>

        <h2 className="mt-16 flex items-center gap-2 font-heading text-2xl font-semibold"><ShieldCheck className="size-6 text-primary" />Common questions</h2>
        <dl className="mt-5 divide-y rounded-xl border bg-card">
          {FAQ.map(([q, a]) => <div key={q} className="px-5 py-4"><dt className="font-medium">{q}</dt><dd className="mt-1 text-sm text-muted-foreground">{a}</dd></div>)}
        </dl>

        <aside className="mt-12 rounded-xl border bg-muted/40 p-6">
          <h2 className="font-heading text-xl font-semibold">Are you a vendor?</h2>
          <p className="mt-1 text-sm text-muted-foreground">Create a free profile, set your areas, get requests that match, and send your price. You are paid through the platform after each job, minus a small fee.</p>
          <Button className="mt-4" render={<Link to="/vendors/join" />} nativeButton={false}>Join as a vendor</Button>
        </aside>
      </section>
    </>
  );
}
