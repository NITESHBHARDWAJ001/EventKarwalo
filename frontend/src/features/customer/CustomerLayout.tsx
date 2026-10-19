import { Link, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Bell, CalendarCheck, FileText, Heart, LayoutDashboard, MessageSquare, Plus, Store } from 'lucide-react';
import { BrandMark } from '@/components/Brand';
import { AppTopBar } from '@/components/AppTopBar';
import { SidebarFooter, SidebarHeader, SidebarLink, SidebarNav, SidebarShell } from '@/components/Sidebar';
import { FullScreenLoader } from '@/components/states';
import { Button } from '@/components/ui/button';
import type { NavItem } from '@/config/navigation';
import { useUnread } from '@/features/chat/chat.api';
import { useMarketplaceEnabled } from '@/features/vendors/vendors.api';
import { MobileTabBar } from '@/layouts/MobileTabBar';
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
    <div className="ek-app min-h-screen lg:grid lg:grid-cols-[15.5rem_minmax(0,1fr)]">
      <SidebarShell>
        <SidebarHeader to="/home" logo={<BrandMark className="size-9" />} title={me.user.name} subtitle="My events and hiring" />
        <div className="mt-3"><Button size="sm" className="w-full" render={<Link to="/requests/new" />} nativeButton={false}><Plus />Post a request</Button></div>
        <SidebarNav items={CUSTOMER_NAV.filter((n) => n.id !== 'notifications')} label="Customer" end={(to) => to === '/home' || to === '/requests' || to === '/bookings'} badges={{ messages: unread }} />
        <div className="mt-3 flex flex-col gap-1 border-t border-white/10 pt-3">
          <SidebarLink to="/vendors" icon={Store} label="Find vendors" accent />
          {me.vendor && <SidebarLink to="/vendor" icon={Store} label="Vendor dashboard" />}
          {me.organizations.length > 0 && <SidebarLink to="/select-org" state={{ switching: true }} icon={LayoutDashboard} label="Workspaces" />}
        </div>
        <SidebarFooter name={me.user.name} email={me.user.email} onSignOut={() => void signOut()} />
      </SidebarShell>

      <div className="ek-canvas flex min-h-screen min-w-0 flex-col pb-[calc(4.5rem+env(safe-area-inset-bottom))] lg:pb-0">
        <AppTopBar leading={<><span className="font-medium text-foreground">Hiring</span><span aria-hidden>·</span><span>Requests, quotes and bookings</span></>} actions={<Button size="sm" variant="ghost" render={<Link to="/vendors" />} nativeButton={false}>Vendors</Button>} />
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-8 lg:py-10"><Outlet /></main>
      </div>
      <MobileTabBar items={CUSTOMER_NAV} onSignOut={() => void signOut()} />
    </div>
  );
}
