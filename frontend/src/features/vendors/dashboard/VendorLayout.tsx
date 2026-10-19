import { createContext, useContext } from 'react';
import { Navigate, Outlet, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { CalendarCheck, CalendarOff, ExternalLink, Eye, Images, Inbox, LayoutDashboard, MapPin, MessageSquare, Package, ShieldCheck, Star, UserRound, Wallet } from 'lucide-react';
import { BrandMark } from '@/components/Brand';
import { AppTopBar } from '@/components/AppTopBar';
import { SidebarFooter, SidebarHeader, SidebarLink, SidebarNav, SidebarShell } from '@/components/Sidebar';
import { ErrorState, FullScreenLoader } from '@/components/states';
import type { NavItem } from '@/config/navigation';
import { MobileTabBar } from '@/layouts/MobileTabBar';
import { useSession } from '@/stores/session.store';
import { useMarketplaceEnabled, useOwnVendor, type OwnVendor } from '../vendors.api';
import { StatusChip } from './vendor-dashboard-ui';

export const VENDOR_NAV: NavItem[] = [
  { id: 'overview', label: 'Overview', to: '/vendor', icon: LayoutDashboard },
  { id: 'leads', label: 'Leads', to: '/vendor/leads', icon: Inbox },
  { id: 'bookings', label: 'Bookings', to: '/vendor/bookings', icon: CalendarCheck },
  { id: 'messages', label: 'Messages', to: '/vendor/messages', icon: MessageSquare },
  { id: 'earnings', label: 'Earnings', to: '/vendor/earnings', icon: Wallet },
  { id: 'availability', label: 'Availability', short: 'Calendar', to: '/vendor/availability', icon: CalendarOff },
  { id: 'reviews', label: 'Reviews', to: '/vendor/reviews', icon: Star },
  { id: 'verification', label: 'Verification', short: 'Verify', to: '/vendor/verification', icon: ShieldCheck },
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
      <div className="ek-app min-h-screen lg:grid lg:grid-cols-[15.5rem_minmax(0,1fr)]">
        <SidebarShell>
          <SidebarHeader to="/vendor" logo={v.logoUrl ? <img src={v.logoUrl} alt="" className="size-9 rounded-lg object-cover" /> : <BrandMark className="size-9" />} title={v.businessName} subtitle="Vendor dashboard" />
          <div className="mt-3 px-1"><StatusChip status={v.status} /></div>
          <SidebarNav items={VENDOR_NAV} label="Vendor" end={(to) => to === '/vendor'} />
          <div className="mt-3 flex flex-col gap-1 border-t border-white/10 pt-3">
            <SidebarLink to="/vendor/preview" icon={Eye} label="Preview my page" accent />
            {v.status === 'ACTIVE' && <SidebarLink to={`/vendors/${v.slug}`} target="_blank" icon={ExternalLink} label="View public page" />}
          </div>
          <SidebarFooter name={me.user.name} email={me.user.email} onSignOut={() => void signOut()} />
        </SidebarShell>

        <div className="ek-canvas flex min-h-screen min-w-0 flex-col pb-[calc(4.5rem+env(safe-area-inset-bottom))] lg:pb-0">
          <AppTopBar brandLabel={v.businessName} leading={<><span className="font-medium text-foreground">{v.businessName}</span><span aria-hidden>·</span><span>Vendor dashboard</span></>} actions={<StatusChip status={v.status} />} />
          <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-8 lg:py-10"><Outlet /></main>
        </div>
        <MobileTabBar items={VENDOR_NAV} onSignOut={() => void signOut()} />
      </div>
    </VendorContext.Provider>
  );
}
