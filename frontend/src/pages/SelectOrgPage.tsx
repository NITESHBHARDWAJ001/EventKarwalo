import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Plus } from 'lucide-react';
import { BrandWordmark } from '@/components/Brand';
import { EmptyState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { CreateOrgDialog } from '@/features/organizations/CreateOrgDialog';
import { useParticipations } from '@/features/portal/portal.api';
import { useMarketplaceEnabled } from '@/features/vendors/vendors.api';
import { useSession } from '@/stores/session.store';

export function SelectOrgPage() {
  const me = useSession((s) => s.me)!;
  const orgs = me.organizations;
  const [creating, setCreating] = useState(false);
  const logout = useSession((s) => s.logout);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const signOut = async () => { await logout(); qc.clear(); navigate('/login', { replace: true }); };

  // A person with no organization but with registrations belongs in their own area, not an empty picker.
  // Skip the picker when there's nothing to pick — but only on first landing, not when switching.
  const switching = (useLocation().state as { switching?: boolean } | null)?.switching;
  const mine = useParticipations();
  const vendor = me.vendor ?? null;
  const vendorsOn = useMarketplaceEnabled().data === true;
  // A vendor with no organization lands on their dashboard, not an empty workspace picker.
  if (orgs.length === 0 && vendor && vendorsOn && !switching) return <Navigate to="/vendor" replace />;
  if (orgs.length === 0 && mine.data && mine.data.length > 0 && !switching) return <Navigate to="/me" replace />;
  // Someone using the marketplace as a customer (no organization, not a vendor, no event registrations) lands on their dashboard.
  if (orgs.length === 0 && !vendor && vendorsOn && mine.data && mine.data.length === 0 && !switching) return <Navigate to="/home" replace />;
  if (orgs.length === 1 && !switching) {
    return <Navigate to={`/o/${orgs[0]!.slug}/dashboard`} replace />;
  }

  return (
    <div className="mx-auto max-w-xl px-6 py-16">
      <BrandWordmark />
      <div className="mt-12 flex items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold">Choose a workspace</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">Signed in as {me.user.email} · <Link to="/account" className="text-primary hover:underline">Your account</Link></p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" render={<Link to="/me" />} nativeButton={false}>My events</Button>
          {vendorsOn && <Button variant="outline" render={<Link to="/home" />} nativeButton={false}>Hiring</Button>}
          {vendorsOn && <Button variant="outline" render={<Link to={vendor ? '/vendor' : '/vendors/join'} />} nativeButton={false}>{vendor ? 'Vendor dashboard' : 'Become a vendor'}</Button>}
          {orgs.length > 0 && <Button variant="outline" onClick={() => setCreating(true)}><Plus /> New</Button>}
        </div>
      </div>

      {orgs.length === 0 ? (
        <EmptyState
          title="Let's set up your organization"
          action={<Button onClick={() => setCreating(true)}><Plus /> Create an organization</Button>}
        >
          Create one to start planning events, or ask an organization admin to add you to theirs.
        </EmptyState>
      ) : (
        <ul className="mt-8 space-y-3">
          {orgs.map((o) => (
            <li key={o.id}>
              <Link
                to={`/o/${o.slug}/dashboard`}
                className="group flex items-center gap-4 rounded-xl border bg-card p-4 shadow-sm transition-all hover:border-primary/40 hover:shadow-md"
              >
                {o.logoUrl
                  ? <img src={o.logoUrl} alt="" className="size-11 rounded-lg object-cover" />
                  : <span className="grid size-11 place-items-center rounded-lg bg-ek-secondary font-heading text-lg font-semibold text-white">{o.name.charAt(0)}</span>}
                <span className="flex-1">
                  <span className="block font-semibold">{o.name}</span>
                  <span className="block text-xs text-muted-foreground capitalize">{o.type.toLowerCase().replace('_', ' ')}</span>
                </span>
                <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
              </Link>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-10 border-t pt-4"><Button variant="ghost" size="sm" onClick={() => void signOut()}>Sign out</Button></div>
      <CreateOrgDialog open={creating} onOpenChange={setCreating} />
    </div>
  );
}
