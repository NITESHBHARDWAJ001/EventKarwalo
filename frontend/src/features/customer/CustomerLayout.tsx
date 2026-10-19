import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Bell, CalendarCheck, FileText, Heart, LayoutDashboard, LogOut, MessageSquare, Plus, Store } from 'lucide-react';
import { BrandMark } from '@/components/Brand';
import { FullScreenLoader } from '@/components/states';
import { Button } from '@/components/ui/button';
import type { NavItem } from '@/config/navigation';
import { useUnread } from '@/features/chat/chat.api';
import { NotificationBell } from '@/features/notifications/NotificationViews';
import { useMarketplaceEnabled } from '@/features/vendors/vendors.api';
import { MobileTabBar } from '@/layouts/MobileTabBar';
import { cn } from '@/lib/utils';
import { useSession } from '@/stores/session.store';

/** The signed-in customer's own area: everything they asked for, were quoted, booked and said, in one place. */
export const CUSTOMER_NAV: NavItem[] = [
  { id: 'home', label: 'Overview', to: '/home', icon: LayoutDashboard },
  { id: 'requests', label: 'Requests & quotes', short: 'Requests', to: '/requests', icon: FileText },
  { id: 'bookings', label: 'Bookings', to: '/bookings', icon: CalendarCheck },
  { id: 'messages', label: 'Messages', to: '/messages', icon: MessageSquare },
  { id: 'saved', label: 'Saved vendors', short: 'Saved', to: '/vendors/saved', icon: Heart },
  { id: 'notifications', label: 'Notifications', short: 'Alerts', to: '/notifications', icon: Bell },
];

export function CustomerLayout() {
  const status = useSession((s) => s.status);
  const me = useSession((s) => s.me);
  const logout = useSession((s) => s.logout);
  const enabled = useMarketplaceEnabled();
  const unread = useUnread(status === 'authed').data?.customer ?? 0;
  const location = useLocation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const signOut = async () => { await logout(); qc.clear(); navigate('/login', { replace: true }); };

  if (status === 'loading') return <FullScreenLoader />;
  if (status === 'anon' || !me) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  if (enabled.isPending) return <FullScreenLoader />;
  if (enabled.data === false) return <Navigate to="/" replace />;

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-screen flex-col border-r bg-sidebar p-4 lg:flex">
        <Link to="/home" className="flex items-center gap-3 rounded-lg p-2 hover:bg-muted">
          <BrandMark className="size-8" />
          <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{me.user.name}</span><span className="block text-xs text-muted-foreground">My events and hiring</span></span>
        </Link>
        <div className="mt-3 flex items-center justify-between gap-2 px-1">
          <Button size="sm" render={<Link to="/requests/new" />} nativeButton={false}><Plus />Post a request</Button>
          <NotificationBell allUrl="/notifications" />
        </div>
        <nav className="mt-3 flex flex-1 flex-col gap-0.5" aria-label="Customer">
          {CUSTOMER_NAV.filter((n) => n.id !== 'notifications').map(({ id, label, to, icon: Icon }) => (
            <NavLink key={id} to={to} end={to === '/home' || to === '/requests' || to === '/bookings'}
              className={({ isActive }) => cn('flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground', isActive && 'bg-primary/10 text-primary hover:bg-primary/10 hover:text-primary')}>
              <Icon className="size-[18px]" />{label}
              {id === 'messages' && unread > 0 && <span className="ml-auto grid min-w-5 place-items-center rounded-full bg-primary px-1.5 text-[11px] font-semibold text-primary-foreground" aria-label={`${unread} unread`}>{unread}</span>}
            </NavLink>
          ))}
          <Link to="/vendors" className="mt-3 flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-primary hover:bg-muted"><Store className="size-[18px]" />Find vendors</Link>
          {me.vendor && <Link to="/vendor" className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground"><Store className="size-[18px]" />Vendor dashboard</Link>}
          {me.organizations.length > 0 && <Link to="/select-org" state={{ switching: true }} className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground"><LayoutDashboard className="size-[18px]" />Workspaces</Link>}
        </nav>
        <div className="flex items-center gap-3 border-t pt-4">
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-ek-secondary text-sm font-semibold text-white">{me.user.name.charAt(0)}</span>
          <Link to="/account" className="min-w-0 flex-1 rounded-md hover:text-primary" aria-label="Your account">
            <span className="block truncate text-sm font-medium">{me.user.name}</span><span className="block truncate text-xs text-muted-foreground">{me.user.email}</span>
          </Link>
          <button onClick={() => void signOut()} className="rounded-md p-2 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label="Sign out"><LogOut className="size-4" /></button>
        </div>
      </aside>

      <div className="flex min-h-screen min-w-0 flex-col pb-[calc(4.5rem+env(safe-area-inset-bottom))] lg:pb-0">
        <header className="flex items-center justify-between border-b px-4 py-3 lg:hidden">
          <Link to="/home" className="flex items-center gap-2.5"><BrandMark className="size-7" /><span className="font-heading font-semibold">Event Karwalo</span></Link>
          <span className="flex items-center gap-1"><Button size="sm" variant="ghost" render={<Link to="/vendors" />} nativeButton={false}>Vendors</Button><NotificationBell allUrl="/notifications" /><button onClick={() => void signOut()} className="rounded-md p-2 text-muted-foreground" aria-label="Sign out"><LogOut className="size-5" /></button></span>
        </header>
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-8 lg:py-10"><Outlet /></main>
      </div>
      <MobileTabBar items={CUSTOMER_NAV} onSignOut={() => void signOut()} />
    </div>
  );
}
