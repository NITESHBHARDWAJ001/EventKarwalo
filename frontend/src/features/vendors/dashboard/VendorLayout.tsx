import { createContext, useContext } from 'react';
import { Link, NavLink, Navigate, Outlet, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { CalendarCheck, CalendarOff, ExternalLink, Eye, Images, Inbox, LayoutDashboard, LogOut, MapPin, MessageSquare, Package, Star, UserRound, Wallet } from 'lucide-react';
import { BrandMark } from '@/components/Brand';
import { ErrorState, FullScreenLoader } from '@/components/states';
import type { NavItem } from '@/config/navigation';
import { MobileTabBar } from '@/layouts/MobileTabBar';
import { cn } from '@/lib/utils';
import { useSession } from '@/stores/session.store';
import { useMarketplaceEnabled, useOwnVendor, type OwnVendor } from '../vendors.api';
import { StatusChip } from './vendor-dashboard-ui';
import { NotificationBell } from '@/features/notifications/NotificationViews';

export const VENDOR_NAV: NavItem[] = [
  { id: 'overview', label: 'Overview', to: '/vendor', icon: LayoutDashboard },
  { id: 'leads', label: 'Leads', to: '/vendor/leads', icon: Inbox },
  { id: 'bookings', label: 'Bookings', to: '/vendor/bookings', icon: CalendarCheck },
  { id: 'messages', label: 'Messages', to: '/vendor/messages', icon: MessageSquare },
  { id: 'earnings', label: 'Earnings', to: '/vendor/earnings', icon: Wallet },
  { id: 'availability', label: 'Availability', short: 'Calendar', to: '/vendor/availability', icon: CalendarOff },
  { id: 'reviews', label: 'Reviews', to: '/vendor/reviews', icon: Star },
  { id: 'profile', label: 'Profile', to: '/vendor/profile', icon: UserRound },
  { id: 'photos', label: 'Photos', to: '/vendor/photos', icon: Images },
  { id: 'packages', label: 'Packages', to: '/vendor/packages', icon: Package },
  { id: 'areas', label: 'Service areas', short: 'Areas', to: '/vendor/areas', icon: MapPin },
];

const VendorContext = createContext<OwnVendor | null>(null);
export const useVendor = () => {
  const v = useContext(VendorContext);
  if (!v) throw new Error('useVendor outside VendorLayout');
  return v;
};

export function VendorLayout() {
  const enabled = useMarketplaceEnabled();
  const own = useOwnVendor();
  const me = useSession((s) => s.me)!;
  const logout = useSession((s) => s.logout);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const signOut = async () => { await logout(); qc.clear(); navigate('/login', { replace: true }); };

  if (enabled.isPending || own.isPending) return <FullScreenLoader />;
  if (enabled.data === false) return <Navigate to="/vendors" replace />;
  if (own.isError) return <ErrorState message={own.error.message} onRetry={() => void own.refetch()} />;
  if (!own.data) return <Navigate to="/vendors/join" replace />;
  const v = own.data;

  return (
    <VendorContext.Provider value={v}>
      <div className="min-h-screen lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
        <aside className="sticky top-0 hidden h-screen flex-col border-r bg-sidebar p-4 lg:flex">
          <Link to="/vendor" className="flex items-center gap-3 rounded-lg p-2 hover:bg-muted">
            {v.logoUrl ? <img src={v.logoUrl} alt="" className="size-8 rounded-lg object-cover" /> : <BrandMark />}
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold">{v.businessName}</span>
              <span className="block text-xs text-muted-foreground">Vendor dashboard</span>
            </span>
          </Link>
          <div className="mt-3 flex items-center justify-between px-1"><StatusChip status={v.status} /><NotificationBell allUrl="/vendor/notifications" /></div>
          <nav className="mt-3 flex flex-1 flex-col gap-0.5" aria-label="Vendor">
            {VENDOR_NAV.map(({ id, label, to, icon: Icon }) => (
              <NavLink key={id} to={to} end={to === '/vendor'}
                className={({ isActive }) => cn('flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground', isActive && 'bg-primary/10 text-primary hover:bg-primary/10 hover:text-primary')}>
                <Icon className="size-[18px]" />{label}
              </NavLink>
            ))}
            <Link to="/vendor/preview" className="mt-3 flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-primary hover:bg-muted"><Eye className="size-[18px]" />Preview my page</Link>
            {v.status === 'ACTIVE' && (
              <Link to={`/vendors/${v.slug}`} target="_blank" className="mt-3 flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-primary hover:bg-muted"><ExternalLink className="size-[18px]" />View public page</Link>
            )}
          </nav>
          <div className="flex items-center gap-3 border-t pt-4">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-ek-secondary text-sm font-semibold text-white">{me.user.name.charAt(0)}</span>
            <Link to="/account" className="min-w-0 flex-1 rounded-md hover:text-primary" aria-label="Your account">
              <span className="block truncate text-sm font-medium">{me.user.name}</span>
              <span className="block truncate text-xs text-muted-foreground">{me.user.email}</span>
            </Link>
            <button onClick={() => void signOut()} className="rounded-md p-2 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label="Sign out"><LogOut className="size-4" /></button>
          </div>
        </aside>

        <div className="flex min-h-screen flex-col pb-[calc(4.5rem+env(safe-area-inset-bottom))] lg:pb-0">
          <header className="flex items-center justify-between border-b px-4 py-3 lg:hidden">
            <span className="flex items-center gap-2.5"><BrandMark className="size-7" /><span className="font-heading font-semibold">{v.businessName}</span></span>
            <span className="flex items-center gap-1"><StatusChip status={v.status} /><NotificationBell allUrl="/vendor/notifications" /><button onClick={() => void signOut()} className="rounded-md p-2 text-muted-foreground" aria-label="Sign out"><LogOut className="size-5" /></button></span>
          </header>
          <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-8 lg:py-10"><Outlet /></main>
        </div>
        <MobileTabBar items={VENDOR_NAV} onSignOut={() => void signOut()} />
      </div>
    </VendorContext.Provider>
  );
}
