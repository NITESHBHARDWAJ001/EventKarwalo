import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { LogOut, MoreHorizontal, RefreshCw, UserRound } from 'lucide-react';
import type { NavItem } from '@/config/navigation';
import { cn } from '@/lib/utils';

const MAIN_TABS = 4;

/**
 * Bottom tab bar for phones and the Android app. Up to four main destinations; anything beyond that
 * (plus account, switch organization and sign out) lives in a "More" sheet, so the bar never scrolls sideways.
 */
export function MobileTabBar({ items, onSignOut }: { items: NavItem[]; onSignOut: () => void }) {
  const [more, setMore] = useState(false);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const tabs = items.slice(0, MAIN_TABS);
  const overflow = items.slice(MAIN_TABS);

  useEffect(() => setMore(false), [pathname]);

  const tabClass = (active: boolean) => cn(
    'flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-lg px-1 py-1.5 text-[11px] font-medium text-muted-foreground transition-colors',
    active && 'text-primary',
  );

  return (
    <>
      {more && (
        <>
          <button type="button" aria-label="Close menu" className="fixed inset-0 z-30 bg-black/30 lg:hidden" onClick={() => setMore(false)} />
          <div role="dialog" aria-label="More" className="fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-40 rounded-t-2xl border-t bg-card p-3 shadow-[var(--ek-shadow-md)] lg:hidden">
            <ul className="grid grid-cols-3 gap-2">
              {overflow.map(({ id, label, to, icon: Icon }) => (
                <li key={id}>
                  <NavLink to={to} className={({ isActive }) => cn('flex flex-col items-center gap-1 rounded-xl border px-2 py-3 text-xs font-medium', isActive ? 'border-primary/40 bg-primary/5 text-primary' : 'text-foreground')}>
                    <Icon className="size-5" />{label}
                  </NavLink>
                </li>
              ))}
              <li>
                <Link to="/account" className="flex flex-col items-center gap-1 rounded-xl border px-2 py-3 text-xs font-medium"><UserRound className="size-5" />Account</Link>
              </li>
              <li>
                <button type="button" onClick={() => navigate('/select-org', { state: { switching: true } })} className="flex w-full flex-col items-center gap-1 rounded-xl border px-2 py-3 text-xs font-medium"><RefreshCw className="size-5" />Switch</button>
              </li>
              <li>
                <button type="button" onClick={onSignOut} className="flex w-full flex-col items-center gap-1 rounded-xl border px-2 py-3 text-xs font-medium text-destructive"><LogOut className="size-5" />Sign out</button>
              </li>
            </ul>
          </div>
        </>
      )}
      <nav className="fixed inset-x-0 bottom-0 z-40 flex items-stretch border-t bg-card px-1 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] lg:hidden" aria-label="Main">
        {tabs.map(({ id, label, short, to, icon: Icon }) => (
          <NavLink key={id} to={to} end={to === items[0]?.to} className={({ isActive }) => tabClass(isActive)}>
            {({ isActive }) => (
              <>
                <span className={cn('grid h-7 w-12 place-items-center rounded-full transition-colors', isActive && 'bg-gradient-to-br from-primary to-ek-pink text-white shadow-md')}><Icon className="size-5" /></span>
                <span className="w-full truncate text-center">{short ?? label}</span>
              </>
            )}
          </NavLink>
        ))}
        <button type="button" aria-expanded={more} onClick={() => setMore((m) => !m)} className={tabClass(more || overflow.some((o) => pathname.includes(`/${o.to}`)))}>
          <span className="grid h-7 w-12 place-items-center rounded-full"><MoreHorizontal className="size-5" /></span>
          More
        </button>
      </nav>
    </>
  );
}
