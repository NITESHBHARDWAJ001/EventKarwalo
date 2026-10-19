import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, type LucideIcon } from 'lucide-react';
import { Confetti } from '@/components/art/Art';
import { cn } from '@/lib/utils';

export type Tone = 'coral' | 'violet' | 'sun' | 'mint' | 'pink' | 'sky';

const TONE: Record<Tone, string> = {
  coral: 'from-primary to-ek-pink', violet: 'from-ek-violet to-ek-sky', sun: 'from-ek-sun to-primary',
  mint: 'from-ek-mint to-ek-sky', pink: 'from-ek-pink to-ek-violet', sky: 'from-ek-sky to-ek-violet',
};

/** The top of a dashboard: a dark stage card with a greeting, one line of context and the main actions. */
export function WelcomeBanner({ eyebrow, title, children, actions, className }: { eyebrow?: string; title: ReactNode; children?: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <section className={cn('ek-stage relative overflow-hidden rounded-2xl p-6 shadow-lg sm:p-8', className)}>
      <div className="ek-dots absolute inset-0 opacity-40" aria-hidden />
      <Confetti className="absolute -top-4 right-0 hidden h-60 w-[26rem] opacity-60 sm:block" />
      <div className="relative max-w-2xl">
        {eyebrow && <p className="text-xs font-semibold tracking-[0.16em] text-ek-sun uppercase">{eyebrow}</p>}
        <h1 className="mt-1.5 font-display text-2xl leading-tight font-bold sm:text-4xl">{title}</h1>
        {children && <p className="mt-2 text-sm text-white/75 sm:text-base">{children}</p>}
        {actions && <div className="mt-5 flex flex-wrap gap-2.5">{actions}</div>}
      </div>
    </section>
  );
}

/** One number that matters, with a coloured icon. Becomes a link when `to` is given. */
export function StatTile({ icon: Icon, label, value, hint, tone = 'coral', to, loading }: { icon: LucideIcon; label: string; value: ReactNode; hint?: ReactNode; tone?: Tone; to?: string; loading?: boolean }) {
  const body = (
    <>
      <span className={cn('grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br text-white shadow-sm', TONE[tone])}><Icon className="size-5" /></span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm text-muted-foreground">{label}</p>
        <p className={cn('font-display text-2xl leading-tight font-bold tabular-nums', loading && 'text-muted-foreground')}>{loading ? '…' : value}</p>
        {hint && <p className="mt-0.5 truncate text-xs text-muted-foreground">{hint}</p>}
      </div>
      {to && <ArrowUpRight className="size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-primary" />}
    </>
  );
  const cls = 'group flex items-start gap-3.5 rounded-2xl border bg-card p-4 shadow-sm';
  return to ? <Link to={to} className={cn(cls, 'ek-card-lift')}>{body}</Link> : <div className={cls}>{body}</div>;
}

/** A row of shortcuts to the things people do most. */
export function QuickActions({ items }: { items: { to: string; icon: LucideIcon; label: string; tone?: Tone }[] }) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="Quick actions">
      {items.map(({ to, icon: Icon, label, tone = 'coral' }) => (
        <li key={label}>
          <Link to={to} className="ek-card-lift flex h-full items-center gap-3 rounded-2xl border bg-card p-3.5 text-sm font-medium shadow-sm">
            <span className={cn('grid size-9 shrink-0 place-items-center rounded-lg bg-gradient-to-br text-white', TONE[tone])}><Icon className="size-4" /></span>
            <span className="leading-tight">{label}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** A titled block with an optional "see all" link. */
export function Panel({ title, to, cta = 'See all', children, className }: { title: string; to?: string; cta?: string; children: ReactNode; className?: string }) {
  return (
    <section className={cn('min-w-0', className)}>
      <div className="mb-3 flex items-baseline justify-between gap-3"><h2 className="font-display text-lg font-bold">{title}</h2>{to && <Link to={to} className="text-sm font-medium text-primary hover:underline">{cta}</Link>}</div>
      {children}
    </section>
  );
}
