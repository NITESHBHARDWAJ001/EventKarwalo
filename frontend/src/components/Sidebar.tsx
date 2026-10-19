import type { ReactNode } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { LogOut, type LucideIcon } from 'lucide-react';
import type { NavItem } from '@/config/navigation';
import { cn } from '@/lib/utils';

/*
 * The desktop sidebar shared by every dashboard: a dark panel with coloured light, a coloured icon tile per item
 * and a lit-up active row. It is dark in light mode and in dark mode, so it always anchors the page.
 */

const TONES = ['from-primary to-ek-pink', 'from-ek-violet to-ek-sky', 'from-ek-sun to-primary', 'from-ek-mint to-ek-sky', 'from-ek-pink to-ek-violet', 'from-ek-sky to-ek-violet'];

export function SidebarShell({ children }: { children: ReactNode }) {
  return (
    <aside className="sticky top-0 hidden h-screen flex-col overflow-hidden border-r border-white/10 bg-ek-ink p-4 text-white lg:flex">
      <div className="ek-dots pointer-events-none absolute inset-0 opacity-30" aria-hidden />
      <div className="pointer-events-none absolute -top-24 -left-20 size-64 rounded-full bg-primary/35 blur-3xl" aria-hidden />
      <div className="pointer-events-none absolute -right-24 bottom-10 size-64 rounded-full bg-ek-violet/35 blur-3xl" aria-hidden />
      <div className="relative flex min-h-0 flex-1 flex-col">{children}</div>
    </aside>
  );
}

export function SidebarHeader({ logo, title, subtitle, to, onClick, trailing }: { logo: ReactNode; title: string; subtitle: string; to?: string; onClick?: () => void; trailing?: ReactNode }) {
  const body = (
    <>
      {logo}
      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{title}</span><span className="block text-xs text-white/55">{subtitle}</span></span>
      {trailing}
    </>
  );
  const cls = 'ek-glass flex w-full items-center gap-3 rounded-xl p-2.5 text-left transition-colors hover:bg-white/15';
  return to ? <Link to={to} className={cls}>{body}</Link> : <button type="button" onClick={onClick} className={cls}>{body}</button>;
}

export function SidebarNav({ items, label, end, badges }: { items: NavItem[]; label: string; end?: (to: string) => boolean; badges?: Record<string, number> }) {
  return (
    <nav className="mt-5 flex flex-col gap-1" aria-label={label}>
      {items.map(({ id, label: text, to, icon: Icon }, i) => (
        <NavLink key={id} to={to} end={end?.(to)}
          className={({ isActive }) => cn('group relative flex items-center gap-3 rounded-xl px-2 py-1.5 text-sm font-medium transition-colors', isActive ? 'bg-white/12 text-white' : 'text-white/70 hover:bg-white/8 hover:text-white')}>
          {({ isActive }) => (
            <>
              {isActive && <span className="absolute top-2 bottom-2 -left-4 w-1 rounded-r-full bg-gradient-to-b from-primary to-ek-pink" aria-hidden />}
              <span className={cn('grid size-8 shrink-0 place-items-center rounded-lg transition-all', isActive ? `bg-gradient-to-br ${TONES[i % TONES.length]} text-white shadow-lg` : 'bg-white/8 text-white/70 group-hover:bg-white/14')}><Icon className="size-[17px]" /></span>
              <span className="truncate">{text}</span>
              {!!badges?.[id] && <span className="ml-auto grid min-w-5 place-items-center rounded-full bg-primary px-1.5 text-[11px] font-semibold text-primary-foreground" aria-label={`${badges[id]} unread`}>{badges[id]}</span>}
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );
}

export function SidebarLink({ to, icon: Icon, label, state, target, accent }: { to: string; icon: LucideIcon; label: string; state?: unknown; target?: string; accent?: boolean }) {
  return (
    <Link to={to} state={state} target={target} className={cn('flex items-center gap-3 rounded-xl px-2 py-1.5 text-sm font-medium transition-colors hover:bg-white/8', accent ? 'text-ek-sun hover:text-ek-sun' : 'text-white/70 hover:text-white')}>
      <span className="grid size-8 place-items-center rounded-lg bg-white/8"><Icon className="size-[17px]" /></span>{label}
    </Link>
  );
}

export function SidebarFooter({ name, email, onSignOut }: { name: string; email: string; onSignOut: () => void }) {
  return (
    <div className="mt-auto flex items-center gap-3 border-t border-white/10 pt-4">
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-ek-violet to-ek-pink text-sm font-semibold">{name.charAt(0).toUpperCase()}</span>
      <Link to="/account" className="min-w-0 flex-1 rounded-md hover:text-ek-sun" aria-label="Your account">
        <span className="block truncate text-sm font-medium">{name}</span>
        <span className="block truncate text-xs text-white/55">{email}</span>
      </Link>
      <button onClick={onSignOut} className="rounded-md p-2 text-white/60 hover:bg-white/10 hover:text-white" aria-label="Sign out"><LogOut className="size-4" /></button>
    </div>
  );
}
