import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { BrandWordmark } from '@/components/Brand';
import { Confetti } from '@/components/art/Art';
import { AppearanceControls, ThemeMenu } from '@/components/ThemeMenu';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useSession } from '@/stores/session.store';
import { useQueryClient } from '@tanstack/react-query';
import { useMarketplaceEnabled } from '@/features/vendors/vendors.api';
import { useUnread } from '@/features/chat/chat.api';
import { NotificationBell } from '@/features/notifications/NotificationViews';

const NAV = [
  { to: '/features', label: 'Features' },
  { to: '/how-it-works', label: 'How it works' },
  { to: '/events', label: 'Events' },
  { to: '/organizations', label: 'Organizations' },
  { to: '/about', label: 'About' },
  { to: '/faq', label: 'FAQ' },
];

const FOOTER = [
  { title: 'Product', links: [['Features', '/features'], ['How it works', '/how-it-works'], ['Browse events', '/events'], ['Browse organizations', '/organizations'], ['Verify a certificate', '/#verify']] },
  { title: 'Company', links: [['About', '/about'], ['FAQ', '/faq']] },
  { title: 'Legal', links: [['Privacy', '/privacy'], ['Terms', '/terms']] },
  { title: 'Account', links: [['Sign in', '/login'], ['Create an account', '/register']] },
];

/** Header + footer shared by every marketing page. Event microsites (/e/:slug) deliberately don't use it: they carry the organizer's own theme. */
export function PublicLayout() {
  const authed = useSession((s) => s.status) === 'authed';
  const { pathname, hash } = useLocation();
  const [open, setOpen] = useState(false);
  const logout = useSession((s) => s.logout);
  const qc = useQueryClient();
  const vendorsOn = useMarketplaceEnabled().data === true;
  const unread = useUnread(vendorsOn && authed).data;
  const unreadTotal = (unread?.customer ?? 0) + (unread?.vendor ?? 0);
  // The marketplace link only exists while the module is switched on.
  const nav = vendorsOn ? [...NAV.slice(0, 4), { to: '/vendors', label: 'Vendors' }, ...NAV.slice(4)] : NAV;
  const footer = vendorsOn ? FOOTER.map((c) => (c.title === 'Product' ? { ...c, links: [...c.links, ['Find vendors', '/vendors'], ['Join as a vendor', '/vendors/join']] } : c)) : FOOTER;
  const signOut = async () => { await logout(); qc.clear(); };

  useEffect(() => {
    setOpen(false);
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
    else window.scrollTo(0, 0);
  }, [pathname, hash]);

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip bg-background text-foreground">
      <header className="sticky top-0 z-30 border-b bg-background/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-5">
          <Link to="/" aria-label="Event Karwalo home" className="shrink-0"><BrandWordmark className="whitespace-nowrap" /></Link>
          <nav className="hidden items-center gap-4 text-sm whitespace-nowrap lg:flex xl:gap-7" aria-label="Main">
            {nav.map((n) => (
              <NavLink key={n.to} to={n.to} className={({ isActive }) => cn('text-muted-foreground hover:text-foreground', isActive && 'font-medium text-foreground', ['/about', '/faq', '/features', '/how-it-works'].includes(n.to) && 'hidden 2xl:inline')}>{n.label}</NavLink>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            <ThemeMenu />
            {vendorsOn && <Button size="sm" variant="outline" className="hidden lg:inline-flex" render={<Link to="/requests/new" />} nativeButton={false}>Post a request</Button>}
            {!authed && <Button size="sm" variant="ghost" className="hidden lg:inline-flex" render={<Link to="/login" />} nativeButton={false}>Sign in</Button>}
            {authed && vendorsOn && <NotificationBell allUrl="/notifications" />}
            {authed && vendorsOn && (
              <Button size="sm" variant="ghost" className="hidden lg:inline-flex" render={<Link to="/home" />} nativeButton={false}>
                My dashboard{unreadTotal > 0 && <span className="ml-1 grid min-w-4.5 place-items-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground" aria-label={`${unreadTotal} unread`}>{unreadTotal}</span>}
              </Button>
            )}
            {authed && <Button size="sm" variant="ghost" className="hidden 2xl:inline-flex" onClick={() => void signOut()}>Sign out</Button>}
            <Button size="sm" render={<Link to={authed ? '/select-org' : '/register'} />} nativeButton={false}>{authed ? 'Open workspace' : 'Get started'}</Button>
            <button type="button" className="rounded-md p-2 text-muted-foreground hover:bg-muted lg:hidden" aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
              {open ? <X className="size-5" /> : <Menu className="size-5" />}
            </button>
          </div>
        </div>
        {open && (
          <nav className="border-t bg-background px-5 py-3 lg:hidden" aria-label="Mobile">
            {[...nav, ...(authed ? [] : [{ to: '/login', label: 'Sign in' }])].map((n) => (
              <NavLink key={n.to} to={n.to} className={({ isActive }) => cn('block rounded-md px-2 py-2.5 text-sm text-muted-foreground', isActive && 'bg-muted font-medium text-foreground')}>{n.label}</NavLink>
            ))}
            {vendorsOn && <NavLink to="/requests/new" className="block rounded-md px-2 py-2.5 text-sm font-medium text-primary">Post a request</NavLink>}
            {authed && vendorsOn && <NavLink to="/home" className="block rounded-md px-2 py-2.5 text-sm text-muted-foreground">My dashboard</NavLink>}
            {authed && vendorsOn && <NavLink to="/requests" className="block rounded-md px-2 py-2.5 text-sm text-muted-foreground">My requests</NavLink>}
            {authed && vendorsOn && <NavLink to="/bookings" className="block rounded-md px-2 py-2.5 text-sm text-muted-foreground">My bookings</NavLink>}
            {authed && vendorsOn && <NavLink to="/vendors/saved" className="block rounded-md px-2 py-2.5 text-sm text-muted-foreground">Saved vendors</NavLink>}
            {authed && vendorsOn && <NavLink to="/messages" className="block rounded-md px-2 py-2.5 text-sm text-muted-foreground">Messages{unreadTotal > 0 ? ` (${unreadTotal})` : ''}</NavLink>}
            <div className="mt-2 border-t pt-3"><AppearanceControls /></div>
            {authed && <button type="button" onClick={() => void signOut()} className="mt-2 block w-full rounded-md px-2 py-2.5 text-left text-sm text-destructive">Sign out</button>}
          </nav>
        )}
      </header>

      <main className="flex-1"><Outlet /></main>

      <footer className="relative overflow-hidden bg-ek-ink text-white/80">
        <div className="h-1 bg-gradient-to-r from-primary via-ek-pink to-ek-violet" aria-hidden />
        <div className="mx-auto grid max-w-6xl gap-10 px-5 py-14 sm:grid-cols-2 lg:grid-cols-[1.4fr_repeat(4,1fr)]">
          <div>
            <span className="text-white"><BrandWordmark /></span>
            <p className="mt-3 max-w-xs text-sm text-white/60">Plan. Organize. Manage. Done. Events, and everyone you need to run them, in one place.</p>
          </div>
          {footer.map((col) => (
            <div key={col.title}>
              <p className="text-xs font-semibold tracking-wide text-white/50 uppercase">{col.title}</p>
              <ul className="mt-3 space-y-2 text-sm">
                {col.links.map(([l, to]) => <li key={to}><Link to={to} className="text-white/70 transition-colors hover:text-white">{l}</Link></li>)}
              </ul>
            </div>
          ))}
        </div>
        <div className="border-t border-white/10">
          <p className="mx-auto max-w-6xl px-5 py-4 text-xs text-white/50">© {new Date().getFullYear()} Event Karwalo</p>
        </div>
      </footer>
    </div>
  );
}

/** Consistent page heading for the marketing pages. */
export function PageHero({ eyebrow, title, children }: { eyebrow: string; title: string; children?: React.ReactNode }) {
  return (
    <section className="ek-stage relative overflow-hidden">
      <div className="ek-dots absolute inset-0 opacity-50" aria-hidden />
      <Confetti className="absolute top-2 right-0 hidden h-72 w-[34rem] opacity-60 sm:block" />
      <div className="relative mx-auto max-w-6xl px-5 py-14 sm:py-20">
        <p className="inline-flex items-center gap-2 text-xs font-semibold tracking-[0.18em] text-ek-sun uppercase"><span className="h-px w-6 bg-ek-sun" aria-hidden />{eyebrow}</p>
        <h1 className="mt-3 max-w-3xl font-display text-4xl leading-[1.08] font-bold sm:text-5xl">{title}</h1>
        {children && <p className="mt-4 max-w-2xl text-lg text-white/75">{children}</p>}
      </div>
    </section>
  );
}
