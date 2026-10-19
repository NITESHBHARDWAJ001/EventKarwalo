import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Confetti } from '@/components/art/Art';
import { SceneArt, type SceneName } from '@/components/art/Scenes';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useSession } from '@/stores/session.store';
import { useMarketplaceEnabled } from '@/features/vendors/vendors.api';

export const TINTS = ['a', 'v', 's', 'm'] as const;

/** The closing call to action on every explainer page. */
export function StartCta({ title = 'Ready to run your next event?' }: { title?: string }) {
  const authed = useSession((s) => s.status) === 'authed';
  const vendorsOn = useMarketplaceEnabled().data === true;
  return (
    <section className="ek-stage relative overflow-hidden">
      <div className="ek-dots absolute inset-0 opacity-50" aria-hidden />
      <Confetti className="absolute inset-0 h-full w-full opacity-40" />
      <div className="relative mx-auto max-w-4xl px-5 py-16 text-center">
        <h2 className="font-display text-3xl font-bold sm:text-4xl">{title}</h2>
        <p className="mx-auto mt-3 max-w-xl text-white/75">Set it up in about a minute. Turn on only what you need.</p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <Button size="lg" render={<Link to={authed ? '/select-org' : '/register'} />} nativeButton={false}>{authed ? 'Open your workspace' : 'Get started free'}</Button>
          {vendorsOn && <Button size="lg" variant="outline" className="border-white/30 bg-white/5 text-white hover:bg-white/10 hover:text-white" render={<Link to="/vendors" />} nativeButton={false}>Browse vendors</Button>}
        </div>
      </div>
    </section>
  );
}

/** A picture on one side and the words on the other; the picture swaps sides on every other row. */
export function ZigZag({ scene, tint, flip, children, className }: { scene: SceneName; tint?: (typeof TINTS)[number]; flip?: boolean; children: ReactNode; className?: string }) {
  return (
    <div className={cn('grid items-center gap-6 md:grid-cols-2 md:gap-12', className)}>
      <div className={cn('ek-card-lift rounded-3xl border bg-card p-3 shadow-sm', flip && 'md:order-2')}><SceneArt name={scene} tint={tint} className="rounded-2xl" /></div>
      <div className={cn(flip && 'md:order-1')}>{children}</div>
    </div>
  );
}

export function SectionHead({ eyebrow, title, children, className }: { eyebrow: string; title: string; children?: ReactNode; className?: string }) {
  return (
    <div className={className}>
      <p className="text-xs font-semibold tracking-[0.18em] text-primary uppercase">{eyebrow}</p>
      <h2 className="mt-2 max-w-2xl font-display text-3xl font-bold sm:text-4xl">{title}</h2>
      {children && <p className="mt-3 max-w-2xl text-muted-foreground">{children}</p>}
    </div>
  );
}

/** A row of filter chips with counts. */
export function Chips<T extends string>({ items, value, onChange, label }: { items: { id: T; label: string; count?: number }[]; value: T; onChange: (v: T) => void; label: string }) {
  return (
    <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label={label}>
      {items.map((c) => (
        <button key={c.id} type="button" role="tab" aria-selected={value === c.id} onClick={() => onChange(c.id)}
          className={cn('shrink-0 rounded-full border px-4 py-1.5 text-sm font-medium transition-colors', value === c.id ? 'border-primary bg-primary text-primary-foreground shadow-sm' : 'bg-card hover:bg-muted')}>
          {c.label}{c.count != null && <span className={cn('ml-1.5 text-xs', value === c.id ? 'text-primary-foreground' : 'text-muted-foreground')}>{c.count}</span>}
        </button>
      ))}
    </div>
  );
}
