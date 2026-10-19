import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeftRight, CalendarCheck, ExternalLink, LayoutDashboard, LogOut, Store, UserRound } from 'lucide-react';
import { BrandMark } from '@/components/Brand';
import { ThemeMenu } from '@/components/ThemeMenu';
import { NotificationBell } from '@/features/notifications/NotificationViews';
import { useMarketplaceEnabled } from '@/features/vendors/vendors.api';
import { cn } from '@/lib/utils';
import { useSession } from '@/stores/session.store';

/** The signed-in person's menu: who they are, a way into each of their areas, and sign out. */
export function UserMenu({ className }: { className?: string }) {
  const me = useSession((s) => s.me);
  const logout = useSession((s) => s.logout);
  const vendorsOn = useMarketplaceEnabled().data === true;
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', away); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [open]);

  if (!me) return null;
  const signOut = async () => { setOpen(false); await logout(); qc.clear(); navigate('/login', { replace: true }); };
  const item = 'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm hover:bg-muted';
  const links: { to: string; label: string; icon: typeof UserRound; state?: unknown }[] = [
    { to: '/account', label: 'Your account', icon: UserRound },
    ...(me.organizations.length > 0 ? [{ to: '/select-org', label: 'Switch workspace', icon: ArrowLeftRight, state: { switching: true } }] : []),
    ...(vendorsOn ? [{ to: '/home', label: 'Hiring dashboard', icon: LayoutDashboard }, ...(me.vendor ? [{ to: '/vendor', label: 'Vendor dashboard', icon: Store }] : [])] : []),
    { to: '/me', label: 'My event registrations', icon: CalendarCheck },
    { to: '/', label: 'Public site', icon: ExternalLink },
  ];

  return (
    <div ref={box} className={cn('relative', className)}>
      <button type="button" aria-label="Account menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}
        className="grid size-9 place-items-center rounded-full bg-gradient-to-br from-ek-violet to-ek-pink text-sm font-semibold text-white ring-offset-background transition-shadow hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
        {me.user.name.charAt(0).toUpperCase()}
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-50 mt-2 w-64 overflow-hidden rounded-xl border bg-card p-1.5 shadow-lg">
          <div className="px-3 py-2.5">
            <p className="truncate text-sm font-semibold">{me.user.name}</p>
            <p className="truncate text-xs text-muted-foreground">{me.user.email}</p>
          </div>
          <div className="my-1 border-t" />
          {links.map(({ to, label, icon: Icon, state }) => (
            <Link key={to + label} to={to} state={state} role="menuitem" onClick={() => setOpen(false)} className={item}><Icon className="size-4 text-muted-foreground" />{label}</Link>
          ))}
          <div className="my-1 border-t" />
          <button type="button" role="menuitem" onClick={() => void signOut()} className={cn(item, 'text-destructive hover:bg-destructive/10')}><LogOut className="size-4" />Sign out</button>
        </div>
      )}
    </div>
  );
}

/**
 * The bar across the top of every dashboard. On a phone it carries the brand; on a desktop the sidebar does, so `leading` can say where you are.
 * Notifications and the account menu always live here, never in the sidebar.
 */
export function AppTopBar({ leading, actions, brandLabel, showBell = true }: { leading?: ReactNode; actions?: ReactNode; brandLabel?: string; showBell?: boolean }) {
  const vendorsOn = useMarketplaceEnabled().data === true;
  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b bg-background/85 px-4 backdrop-blur sm:px-8">
      <Link to="/" className="flex min-w-0 items-center gap-2.5 lg:hidden" aria-label="Event Karwalo home">
        <BrandMark className="size-7" />
        <span className="truncate font-heading font-semibold">{brandLabel ?? 'Event Karwalo'}</span>
      </Link>
      <div className="hidden min-w-0 flex-1 items-center gap-2 text-sm text-muted-foreground lg:flex">{leading}</div>
      <div className="ml-auto flex items-center gap-1.5">
        {actions}
        <ThemeMenu />
        {showBell && vendorsOn && <NotificationBell allUrl="/notifications" />}
        <UserMenu />
      </div>
    </header>
  );
}
