import { useEffect, useMemo } from 'react';
import { Navigate, Outlet, useNavigate, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { ChevronsUpDown } from 'lucide-react';
import { AppTopBar } from '@/components/AppTopBar';
import { SidebarFooter, SidebarHeader, SidebarNav, SidebarShell } from '@/components/Sidebar';
import { BrandMark } from '@/components/Brand';
import { ErrorState, FullScreenLoader, PermissionDenied } from '@/components/states';
import { OrgProvider, useOrg } from '@/hooks/useOrg';
import { NAV_ITEMS } from '@/config/navigation';
import { ApiError } from '@/api/client';
import { useSession } from '@/stores/session.store';
import { useOrgContext } from '@/stores/org.store';
import { applyTheme, DEFAULT_THEME } from '@/theme/theme-engine';
import { MobileTabBar } from './MobileTabBar';

export function OrgLayout() {
  const { orgSlug } = useParams();
  const me = useSession((s) => s.me);
  const org = me?.organizations.find((o) => o.slug === orgSlug);
  const ctx = useOrgContext(org?.id);
  const theme = ctx.data?.theme;

  // Organization branding → CSS variables. Restored to the platform default when leaving the workspace.
  useEffect(() => {
    if (theme) applyTheme(theme);
    return () => applyTheme(DEFAULT_THEME);
  }, [theme]);

  if (!org) return <Navigate to="/select-org" replace />;
  if (ctx.isPending) return <FullScreenLoader />;
  if (ctx.isError) {
    return ctx.error instanceof ApiError && ctx.error.status === 403
      ? <PermissionDenied />
      : <ErrorState message={ctx.error.message} onRetry={() => void ctx.refetch()} />;
  }

  return (
    <OrgProvider org={org} permissions={ctx.data.permissions} flags={ctx.data.featureFlags}>
      <Shell />
    </OrgProvider>
  );
}

function useVisibleNav() {
  const { can, canAny, hasFeature } = useOrg();
  return useMemo(
    () => NAV_ITEMS.filter((i) => (!i.permission || (i.anyScope ? canAny(i.permission) : can(i.permission))) && (!i.flag || hasFeature(i.flag))),
    [can, canAny, hasFeature],
  );
}

function Shell() {
  const { org } = useOrg();
  const nav = useVisibleNav();
  const me = useSession((s) => s.me)!;
  const logout = useSession((s) => s.logout);
  const navigate = useNavigate();
  const qc = useQueryClient();

  const signOut = async () => {
    await logout();
    qc.clear();
    navigate('/login', { replace: true });
  };

  return (
    <div className="ek-app min-h-screen lg:grid lg:grid-cols-[15.5rem_minmax(0,1fr)]">
      <SidebarShell>
        <SidebarHeader onClick={() => navigate('/select-org', { state: { switching: true } })} logo={org.logoUrl ? <img src={org.logoUrl} alt="" className="size-9 rounded-lg object-cover" /> : <BrandMark className="size-9" />} title={org.name} subtitle="Workspace · switch" trailing={<ChevronsUpDown className="size-4 text-white/50" />} />
        <SidebarNav items={nav} label="Main" />
        <SidebarFooter name={me.user.name} email={me.user.email} onSignOut={() => void signOut()} />
      </SidebarShell>

      <div className="ek-canvas flex min-h-screen min-w-0 flex-col pb-[calc(4.5rem+env(safe-area-inset-bottom))] lg:pb-0">
        <AppTopBar brandLabel={org.name} leading={<><span className="font-medium text-foreground">{org.name}</span><span aria-hidden>·</span><span>Workspace</span></>} />
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-8 lg:py-10">
          <Outlet />
        </main>
      </div>

      <MobileTabBar items={nav} onSignOut={() => void signOut()} />
    </div>
  );
}
