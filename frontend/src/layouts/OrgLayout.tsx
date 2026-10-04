import { useEffect, useMemo } from 'react';
import { Link, NavLink, Navigate, Outlet, useNavigate, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { ChevronsUpDown, LogOut } from 'lucide-react';
import { BrandMark } from '@/components/Brand';
import { ErrorState, FullScreenLoader, PermissionDenied } from '@/components/states';
import { OrgProvider, useOrg } from '@/hooks/useOrg';
import { NAV_ITEMS } from '@/config/navigation';
import { ApiError } from '@/api/client';
import { useSession } from '@/stores/session.store';
import { useOrgContext } from '@/stores/org.store';
import { applyTheme, DEFAULT_THEME } from '@/theme/theme-engine';
import { cn } from '@/lib/utils';
import { MobileTabBar } from './MobileTabBar';
import { NotificationBell } from '@/features/notifications/NotificationViews';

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
    <div className="min-h-screen lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-screen flex-col border-r bg-sidebar p-4 lg:flex">
        <button
          onClick={() => navigate('/select-org', { state: { switching: true } })}
          className="flex items-center gap-3 rounded-lg p-2 text-left transition-colors hover:bg-muted"
          aria-label="Switch organization"
        >
          {org.logoUrl ? <img src={org.logoUrl} alt="" className="size-8 rounded-lg object-cover" /> : <BrandMark />}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold">{org.name}</span>
            <span className="block text-xs text-muted-foreground">Workspace</span>
          </span>
          <ChevronsUpDown className="size-4 text-muted-foreground" />
        </button>

        <nav className="mt-6 flex flex-1 flex-col gap-0.5" aria-label="Main">
          {nav.map(({ id, label, to, icon: Icon }) => (
            <NavLink
              key={id}
              to={to}
              className={({ isActive }) => cn(
                'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground',
                isActive && 'bg-primary/10 text-primary hover:bg-primary/10 hover:text-primary',
              )}
            >
              <Icon className="size-[18px]" />
              {label}
            </NavLink>
          ))}
        </nav>

        <div className="flex items-center gap-3 border-t pt-4">
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-ek-secondary text-sm font-semibold text-white">
            {me.user.name.charAt(0)}
          </span>
          <Link to="/account" className="min-w-0 flex-1 rounded-md hover:text-primary" aria-label="Your account">
            <span className="block truncate text-sm font-medium">{me.user.name}</span>
            <span className="block truncate text-xs text-muted-foreground">{me.user.email}</span>
          </Link>
          {me.isSuperAdmin && <NotificationBell allUrl="/notifications" className="[&>div]:bottom-full [&>div]:mb-2 [&>div]:mt-0 [&>div]:left-0 [&>div]:right-auto" />}
          <button onClick={() => void signOut()} className="rounded-md p-2 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label="Sign out">
            <LogOut className="size-4" />
          </button>
        </div>
      </aside>

      <div className="flex min-h-screen flex-col pb-[calc(4.5rem+env(safe-area-inset-bottom))] lg:pb-0">
        <header className="flex items-center justify-between border-b px-4 py-3 lg:hidden">
          <span className="flex items-center gap-2.5"><BrandMark className="size-7" /><span className="font-heading font-semibold">{org.name}</span></span>
          <button onClick={() => void signOut()} className="rounded-md p-2 text-muted-foreground" aria-label="Sign out"><LogOut className="size-5" /></button>
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-8 lg:py-10">
          <Outlet />
        </main>
      </div>

      <MobileTabBar items={nav} onSignOut={() => void signOut()} />
    </div>
  );
}
