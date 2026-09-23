import { useState } from 'react';
import { ErrorState, EmptyState, ListSkeleton, PermissionDenied } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PERMISSIONS } from '@/config/permissions';
import { useAudit, type AuditItem } from '@/features/organizations/organizations.api';
import { useOrg } from '@/hooks/useOrg';
import { formatDateTime } from '@/utils/format';

const selectClass = 'h-9 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50';

const humanize = (s: string) => s.replace(/[._]/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2');
const sentence = (action: string) => {
  const [entity, verb] = action.split('.') as [string, string | undefined];
  const e = humanize(entity);
  return verb ? `${humanize(verb)} · ${e}` : e;
};

/** A short, safe summary of what an entry touched: only well-known descriptive keys, never raw JSON. */
function detail(a: AuditItem): string {
  const m = a.metadata ?? {};
  const bits = [m.name, m.email, m.role, m.key, m.title].filter((v): v is string => typeof v === 'string' && v.length > 0);
  if (Array.isArray(m.fields)) bits.push(`changed ${(m.fields as string[]).join(', ')}`);
  return bits.join(' · ');
}

export function ActivityPage() {
  const { org, can } = useOrg();
  const allowed = can(PERMISSIONS.AUDIT_VIEW);
  const [page, setPage] = useState(1);
  const [entity, setEntity] = useState('');
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const { data, isPending, isError, error, refetch, isPlaceholderData } = useAudit(org.id, { page, entity, q }, allowed);

  if (!allowed) return <PermissionDenied />;
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <div>
      <h1 className="text-3xl font-semibold">Activity</h1>
      <p className="mt-1 text-sm text-muted-foreground">A record of who changed what in {org.name}.</p>

      <form className="mt-6 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); setPage(1); setQ(text.trim()); }}>
        <Input aria-label="Search activity" className="max-w-xs" placeholder="Search actions, e.g. deleted" value={text} onChange={(e) => setText(e.target.value)} />
        <select aria-label="Filter by type" className={selectClass} value={entity} onChange={(e) => { setPage(1); setEntity(e.target.value); }}>
          <option value="">Everything</option>
          {data?.entities.map((en) => <option key={en} value={en}>{humanize(en)}</option>)}
        </select>
        <Button type="submit" variant="outline">Search</Button>
      </form>

      <div className="mt-6">
        {isPending && <ListSkeleton />}
        {isError && <ErrorState message={error.message} onRetry={() => void refetch()} />}
        {data && data.items.length === 0 && <div className="rounded-xl border bg-card"><EmptyState title="Nothing here yet">Changes made in this organization will be listed here.</EmptyState></div>}
        {data && data.items.length > 0 && (
          <ul className={`divide-y rounded-xl border bg-card shadow-sm ${isPlaceholderData ? 'opacity-60' : ''}`}>
            {data.items.map((a) => (
              <li key={a.id} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-1 p-4">
                <div className="min-w-0">
                  <p className="text-sm font-medium capitalize">{sentence(a.action)}</p>
                  {detail(a) && <p className="truncate text-sm text-muted-foreground">{detail(a)}</p>}
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {a.actor ? `${a.actor.name} (${a.actor.email})` : 'Public visitor / system'}{a.eventName && ` · ${a.eventName}`}
                  </p>
                </div>
                <time dateTime={a.createdAt} className="shrink-0 text-xs text-muted-foreground">{formatDateTime(a.createdAt)}</time>
              </li>
            ))}
          </ul>
        )}
        {data && data.total > data.pageSize && (
          <div className="mt-4 flex items-center justify-between text-sm text-muted-foreground">
            <span>{data.total} entries</span>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
              <span>{page} / {pages}</span>
              <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>Next</Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
