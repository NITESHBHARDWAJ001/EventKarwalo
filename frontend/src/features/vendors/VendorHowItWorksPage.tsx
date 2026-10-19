import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { SceneArt, type SceneName } from '@/components/art/Scenes';
import { Button } from '@/components/ui/button';
import { Chips, SectionHead, TINTS, ZigZag } from '@/features/marketing/ExplainerParts';
import { PageHero } from '@/features/marketing/PublicLayout';
import { cn } from '@/lib/utils';

interface Step { scene: SceneName; title: string; text: string }

const CUSTOMER: Step[] = [
  { scene: 'post', title: 'Post what you need', text: 'Say what you are planning, when, where and your budget. Or skip this and message a vendor you like straight from their profile.' },
  { scene: 'quotes', title: 'Compare prices', text: 'Vendors in your area send a price and a note. They can lower it until you decide, and you see every quote side by side with ratings and reviews.' },
  { scene: 'chat', title: 'Chat on the platform', text: 'Ask questions and agree the details in our chat. Phone numbers, links and payment IDs are blocked so nobody gets pulled away.' },
  { scene: 'pay', title: 'Pay safely', text: 'You pay Event Karwalo, not the vendor. Your money is held until the work is done.' },
  { scene: 'done', title: 'Event day, then release', text: 'Once the work is done you confirm it and the vendor is paid. A problem? Raise it and our team decides fairly.' },
];

const VENDOR: Step[] = [
  { scene: 'join', title: 'Create your profile', text: 'Add your work, rates, packages and the areas you serve. A platform admin checks every new profile before it goes live.' },
  { scene: 'leads', title: 'Get leads that match', text: 'Requests for your service in your area appear in your dashboard. Days you block off never show up as leads.' },
  { scene: 'quotes', title: 'Send your price', text: 'Bid with a price and a short note. You can lower it until the customer decides. You only see how many others bid, never who.' },
  { scene: 'chat', title: 'Agree the details', text: 'Chat on the platform and send an offer for the exact date and price. Customers accept and pay there.' },
  { scene: 'pay', title: 'Do the job, get paid', text: 'The customer confirms the work and your share is released, minus a small platform fee. Add your UPI or bank details once, securely.' },
];

const FAQ = [
  ['Why can I not share a phone number?', 'Everything in one place means both sides are protected: there is a record of what was agreed, the money is held safely, and reviews come only from real jobs.'],
  ['What does it cost?', 'It is free to browse, post a request and chat. Vendors pay a small percentage only when they are paid for a job. The exact fee is shown on every offer.'],
  ['What if a vendor asks me to pay outside?', 'Please report them from their profile. Vendors who take payment outside the platform are removed.'],
  ['What if the vendor cancels?', 'You are refunded in full. If you cancel, you get your money back when the event is more than 3 days away.'],
  ['How do vendors get paid?', 'After you confirm the work is done, the platform releases the vendor share minus the fee to the UPI or bank account they added.'],
];

export function VendorHowItWorksPage() {
  const [who, setWho] = useState<'customer' | 'vendor'>('customer');
  const steps = who === 'customer' ? CUSTOMER : VENDOR;
  return (
    <>
      <PageHero eyebrow="Vendors" title="How hiring a vendor works">Find the right DJ, caterer or photographer, agree everything in one place, and pay only when you are happy.</PageHero>

      <section className="mx-auto max-w-5xl px-5 py-12">
        <div className="flex justify-center">
          <Chips label="Who is this for" value={who} onChange={setWho} items={[{ id: 'customer', label: 'I am hiring' }, { id: 'vendor', label: 'I am a vendor' }]} />
        </div>
        <ol className="mt-12 space-y-14">
          {steps.map((s, i) => (
            <li key={who + s.title}>
              <ZigZag scene={s.scene} tint={TINTS[i % TINTS.length]} flip={i % 2 === 1}>
                <span className="inline-grid size-10 place-items-center rounded-xl bg-gradient-to-br from-primary to-ek-pink font-display text-lg font-extrabold text-white shadow-md">{i + 1}</span>
                <h2 className="mt-3 font-display text-2xl font-bold">{s.title}</h2>
                <p className="mt-2 text-muted-foreground">{s.text}</p>
              </ZigZag>
            </li>
          ))}
        </ol>
        <div className="mt-14 flex flex-wrap justify-center gap-3">
          {who === 'customer'
            ? <><Button size="lg" render={<Link to="/vendors" />} nativeButton={false}>Browse vendors</Button><Button size="lg" variant="outline" render={<Link to="/requests/new" />} nativeButton={false}>Post a request</Button></>
            : <Button size="lg" render={<Link to="/vendors/join" />} nativeButton={false}>Join as a vendor</Button>}
        </div>
      </section>

      <section className="border-y bg-muted/40">
        <div className="mx-auto grid max-w-5xl items-start gap-10 px-5 py-16 lg:grid-cols-[1fr_1.3fr]">
          <div>
            <SectionHead eyebrow="Good to know" title="Common questions" />
            <div className="mt-6 hidden max-w-xs lg:block"><SceneArt name="faq" tint="v" /></div>
          </div>
          <dl className="divide-y rounded-2xl border bg-card shadow-sm">
            {FAQ.map(([q, a]) => <div key={q} className="px-5 py-4"><dt className="font-medium">{q}</dt><dd className="mt-1 text-sm text-muted-foreground">{a}</dd></div>)}
          </dl>
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-5 py-14">
        <div className={cn('ek-stage relative overflow-hidden rounded-3xl p-8 text-center sm:p-12')}>
          <div className="ek-dots absolute inset-0 opacity-40" aria-hidden />
          <div className="relative">
            <ShieldCheck className="mx-auto size-8 text-ek-mint" />
            <h2 className="mt-3 font-display text-2xl font-bold sm:text-3xl">Chat, quotes and payment stay on Event Karwalo.</h2>
            <p className="mx-auto mt-2 max-w-xl text-white/75">That is what keeps both sides protected, and your money safe until the job is done.</p>
          </div>
        </div>
      </section>
    </>
  );
}
