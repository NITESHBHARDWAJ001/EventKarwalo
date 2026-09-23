import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowDown, ArrowLeft, ArrowUp, Bookmark, Columns3, Download, Pencil, Plus, Search, Settings2, Trash2, Upload, X } from 'lucide-react';
import { ApiError } from '@/api/client';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EmptyState, ErrorState, ListSkeleton, PermissionDenied } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useOrg } from '@/hooks/useOrg';
import { useDebounce } from '@/hooks/useDebounce';
import { PERMISSIONS } from '@/config/permissions';
import { cn } from '@/lib/utils';
import { answerText } from '@/features/forms/answers';
import { downloadCsv } from '@/features/forms/forms.api';
import type { FormField } from '@/features/forms/engine/form-definition';
import {
  PAGE_SIZE, recordsExportUrl, useBulk, useCollection, useDeleteCollection, useRecords,
  type DataRecord, type RecordFilter,
} from './collections.api';
import { FieldsDialog, ImportDialog, RecordDialog } from './CollectionDialogs';

const selectClass = 'h-9 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50';
const NOT_SORTABLE = ['multiselect', 'address', 'file', 'image', 'signature'];
const DEFAULT_VISIBLE = 6;

interface SavedView { name: string; q: string; sort: string; dir: 'asc' | 'desc'; filters: Record<string, string>; hidden: string[] }

/** Saved views are a per-user convenience, so they live in localStorage (never the source of truth). */
function useSavedViews(collectionId: string) {
  const key = `ek:views:${collectionId}`;
  const read = (): SavedView[] => { try { return JSON.parse(localStorage.getItem(key) ?? '[]') as SavedView[]; } catch { return []; } };
  const [views, setViews] = useState<SavedView[]>(read);
  const persist = (next: SavedView[]) => { setViews(next); try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* storage unavailable */ } };
  return { views, save: (v: SavedView) => persist([...views.filter((x) => x.name !== v.name), v]), remove: (name: string) => persist(views.filter((x) => x.name !== name)) };
}

function Menu({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <details className="group relative">
      <summary className="inline-flex h-9 cursor-pointer list-none items-center gap-2 rounded-lg border bg-background px-3 text-sm font-medium transition-colors hover:bg-muted [&::-webkit-details-marker]:hidden">
        {icon}{label}
      </summary>
      <div className="absolute right-0 z-20 mt-2 w-64 rounded-xl border bg-popover p-3 shadow-md sm:left-0 sm:right-auto">{children}</div>
    </details>
  );
}

export function CollectionTablePage() {
  const { eventId = '', collectionId = '' } = useParams();
  const { org, can } = useOrg();
  const navigate = useNavigate();
  const col = useCollection(org.id, eventId, collectionId);
  const del = useDeleteCollection(org.id, eventId);
  const bulk = useBulk(org.id, eventId, collectionId);
  const { views, save: saveView, remove: removeView } = useSavedViews(collectionId);

  const [search, setSearch] = useState('');
  const q = useDebounce(search.trim(), 300);
  const [sort, setSort] = useState('createdAt');
  const [dir, setDir] = useState<'asc' | 'desc'>('desc');
  const [filterMap, setFilterMap] = useState<Record<string, string>>({});
  const [page, setPage] = useState(1);
  const [hidden, setHidden] = useState<Set<string> | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [recordOpen, setRecordOpen] = useState<DataRecord | 'new' | null>(null);
  const [importing, setImporting] = useState(false);
  const [editingFields, setEditingFields] = useState(false);
  const [confirm, setConfirm] = useState<null | { kind: 'records'; ids: string[] } | { kind: 'collection' }>(null);
  const [bulkKey, setBulkKey] = useState('');
  const [bulkValue, setBulkValue] = useState('');
  const [viewName, setViewName] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  const fields = col.data?.fields ?? [];
  useEffect(() => { if (col.data && hidden === null) setHidden(new Set(col.data.fields.slice(DEFAULT_VISIBLE).map((f) => f.key))); }, [col.data, hidden]);

  const filters: RecordFilter[] = useMemo(
    () => Object.entries(filterMap).filter(([, v]) => v).map(([key, value]) => ({ key, op: 'eq' as const, value })),
    [filterMap],
  );
  const records = useRecords(org.id, eventId, collectionId, { q: q || undefined, sort, dir, page, filters });
  useEffect(() => setSelected(new Set()), [q, sort, dir, page, filterMap]);

  const allowed = can(PERMISSIONS.COLLECTION_VIEW, eventId);
  if (!allowed) return <PermissionDenied />;
  if (col.isPending) return <ListSkeleton />;
  if (col.isError) return <ErrorState message={col.error.message} onRetry={() => void col.refetch()} />;

  const canEdit = can(PERMISSIONS.COLLECTION_UPDATE, eventId);
  const canDelete = can(PERMISSIONS.COLLECTION_DELETE, eventId);
  const canExport = can(PERMISSIONS.COLLECTION_EXPORT, eventId);
  const hiddenSet = hidden ?? new Set<string>();
  const visible = fields.filter((f) => !hiddenSet.has(f.key));
  const choiceFields = fields.filter((f) => f.type === 'dropdown' || f.type === 'radio');
  const bulkField = choiceFields.find((f) => f.key === bulkKey);
  const items = records.data?.items ?? [];
  const totalPages = records.data ? Math.max(1, Math.ceil(records.data.total / PAGE_SIZE)) : 1;
  const allChecked = items.length > 0 && items.every((r) => selected.has(r.id));
  const ctx = { orgId: org.id, eventId, collectionId, fields };
  const hasQuery = Boolean(q || filters.length);

  const toggleSort = (key: string) => {
    setPage(1);
    if (sort !== key) { setSort(key); setDir('asc'); }
    else if (dir === 'asc') setDir('desc');
    else { setSort('createdAt'); setDir('desc'); }
  };

  const applyView = (v: SavedView) => {
    setSearch(v.q); setSort(v.sort); setDir(v.dir); setFilterMap(v.filters); setHidden(new Set(v.hidden)); setPage(1);
  };

  const runBulkSet = () => {
    if (!bulkField || !bulkValue) return;
    bulk.mutate({ action: 'set', ids: [...selected], key: bulkField.key, value: bulkValue }, {
      onSuccess: (r) => { setNotice(`Updated ${r.affected} ${r.affected === 1 ? 'record' : 'records'}`); setSelected(new Set()); },
      onError: (e) => setNotice(e instanceof ApiError ? e.message : 'Bulk update failed'),
    });
  };

  // A plain render function (not a component): a nested component would remount every render and drop focus.
  const renderHeader = (f: FormField) => {
    const sortable = !NOT_SORTABLE.includes(f.type);
    const active = sort === f.key;
    return (
      <th key={f.key} scope="col" aria-sort={active ? (dir === 'asc' ? 'ascending' : 'descending') : undefined} className="px-4 py-3 text-left font-medium whitespace-nowrap">
        {sortable ? (
          <button className="inline-flex items-center gap-1 uppercase hover:text-foreground" onClick={() => toggleSort(f.key)}>
            {f.label}{active && (dir === 'asc' ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />)}
          </button>
        ) : f.label}
      </th>
    );
  };

  return (
    <div>
      <Link to=".." relative="path" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> All collections</Link>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold">{col.data.name}</h2>
          {col.data.description && <p className="mt-1 text-sm text-muted-foreground">{col.data.description}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {canEdit && <Button onClick={() => setRecordOpen('new')}><Plus /> Add record</Button>}
          {canEdit && <Button variant="outline" onClick={() => setImporting(true)}><Upload /> Import</Button>}
          {canExport && (
            <Button variant="outline" onClick={() => downloadCsv(recordsExportUrl(org.id, eventId, collectionId), `${col.data.key}.csv`).catch(() => setNotice('Export failed. Please try again.'))}>
              <Download /> Export
            </Button>
          )}
          {canEdit && <Button variant="ghost" size="icon" aria-label="Edit fields" onClick={() => setEditingFields(true)}><Settings2 /></Button>}
          {canDelete && <Button variant="ghost" size="icon" aria-label="Delete collection" onClick={() => setConfirm({ kind: 'collection' })}><Trash2 /></Button>}
        </div>
      </div>

      {/* Toolbar */}
      <div className="mt-6 flex flex-wrap items-center gap-2">
        <div className="relative min-w-52 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input aria-label="Search records" className="pl-8" placeholder="Search" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        </div>
        {choiceFields.slice(0, 3).map((f) => (
          <select key={f.key} aria-label={`Filter by ${f.label}`} className={cn(selectClass, filterMap[f.key] && 'border-primary text-primary')}
            value={filterMap[f.key] ?? ''} onChange={(e) => { setFilterMap((m) => ({ ...m, [f.key]: e.target.value })); setPage(1); }}>
            <option value="">{f.label}: all</option>
            {f.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        ))}
        {hasQuery && <Button variant="ghost" size="sm" onClick={() => { setSearch(''); setFilterMap({}); setPage(1); }}><X /> Clear</Button>}

        <div className="ml-auto flex gap-2">
          <Menu icon={<Bookmark className="size-4" />} label="Views">
            <div className="space-y-2">
              {views.length === 0 && <p className="text-xs text-muted-foreground">No saved views yet.</p>}
              {views.map((v) => (
                <div key={v.name} className="flex items-center justify-between gap-2">
                  <button className="truncate text-sm hover:text-primary" onClick={() => applyView(v)}>{v.name}</button>
                  <Button variant="ghost" size="icon-sm" aria-label={`Delete view ${v.name}`} onClick={() => removeView(v.name)}><X /></Button>
                </div>
              ))}
              <form className="flex gap-1.5 border-t pt-2" onSubmit={(e) => {
                e.preventDefault();
                if (!viewName.trim()) return;
                saveView({ name: viewName.trim(), q: search, sort, dir, filters: filterMap, hidden: [...hiddenSet] });
                setViewName('');
              }}>
                <Input className="h-8" aria-label="View name" placeholder="Save current as…" value={viewName} onChange={(e) => setViewName(e.target.value)} />
                <Button type="submit" size="sm">Save</Button>
              </form>
            </div>
          </Menu>
          <Menu icon={<Columns3 className="size-4" />} label="Columns">
            <ul className="max-h-64 space-y-1.5 overflow-y-auto">
              {fields.map((f) => (
                <li key={f.key}>
                  <label className="flex cursor-pointer items-center gap-2 text-sm">
                    <input type="checkbox" className="accent-[var(--ek-primary)]" checked={!hiddenSet.has(f.key)} disabled={!hiddenSet.has(f.key) && visible.length <= 1}
                      onChange={(e) => setHidden((h) => { const n = new Set(h ?? []); if (e.target.checked) n.delete(f.key); else n.add(f.key); return n; })} />
                    {f.label}
                  </label>
                </li>
              ))}
            </ul>
          </Menu>
        </div>
      </div>

      {/* Bulk bar */}
      {selected.size > 0 && (canEdit || canDelete) && (
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-primary/30 bg-primary/5 px-4 py-2.5 text-sm" role="region" aria-label="Bulk actions">
          <span className="font-medium">{selected.size} selected</span>
          {canEdit && choiceFields.length > 0 && (
            <>
              <select aria-label="Field to set" className={selectClass} value={bulkKey} onChange={(e) => { setBulkKey(e.target.value); setBulkValue(''); }}>
                <option value="">Set field…</option>
                {choiceFields.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
              </select>
              {bulkField && (
                <select aria-label="New value" className={selectClass} value={bulkValue} onChange={(e) => setBulkValue(e.target.value)}>
                  <option value="">to…</option>
                  {bulkField.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              )}
              <Button size="sm" disabled={!bulkField || !bulkValue || bulk.isPending} onClick={runBulkSet}>Apply</Button>
            </>
          )}
          {canDelete && <Button size="sm" variant="destructive" onClick={() => setConfirm({ kind: 'records', ids: [...selected] })}><Trash2 /> Delete</Button>}
          <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setSelected(new Set())}>Clear selection</Button>
        </div>
      )}
      {notice && <p role="status" className="mt-2 text-sm text-muted-foreground">{notice}</p>}

      {/* Table */}
      <div className="mt-4">
        {records.isPending && <ListSkeleton />}
        {records.isError && <ErrorState message={records.error.message} onRetry={() => void records.refetch()} />}
        {records.data && records.data.total === 0 && (
          <div className="rounded-xl border bg-card shadow-sm">
            <EmptyState
              title={hasQuery ? 'No matching records' : `No ${col.data.name.toLowerCase()} yet`}
              action={!hasQuery && canEdit ? <Button onClick={() => setRecordOpen('new')}><Plus /> Add the first record</Button> : undefined}
            >
              {hasQuery ? 'Try a different search or clear the filters.' : 'Add records one by one, or import a CSV to get started quickly.'}
            </EmptyState>
          </div>
        )}
        {records.data && records.data.total > 0 && (
          <div className={cn('overflow-x-auto rounded-xl border bg-card shadow-sm transition-opacity', records.isFetching && 'opacity-70')}>
            <table className="w-full min-w-[40rem] text-sm">
              <thead>
                <tr className="border-b text-xs tracking-wide text-muted-foreground uppercase">
                  {(canEdit || canDelete) && (
                    <th className="w-10 px-4 py-3">
                      <input type="checkbox" aria-label="Select all on this page" className="accent-[var(--ek-primary)]" checked={allChecked}
                        onChange={(e) => setSelected(e.target.checked ? new Set(items.map((r) => r.id)) : new Set())} />
                    </th>
                  )}
                  {visible.map((f) => renderHeader(f))}
                  <th className="w-10" />
                </tr>
              </thead>
              <tbody className="divide-y">
                {items.map((r) => (
                  <tr key={r.id} tabIndex={0} className={cn('cursor-pointer hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none', selected.has(r.id) && 'bg-primary/5')}
                    onClick={() => setRecordOpen(r)} onKeyDown={(e) => e.key === 'Enter' && setRecordOpen(r)}>
                    {(canEdit || canDelete) && (
                      <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                        <input type="checkbox" aria-label="Select record" className="accent-[var(--ek-primary)]" checked={selected.has(r.id)}
                          onChange={(e) => setSelected((s) => { const n = new Set(s); if (e.target.checked) n.add(r.id); else n.delete(r.id); return n; })} />
                      </td>
                    )}
                    {visible.map((f) => {
                      const text = answerText(f, r.data[f.key]);
                      return (
                        <td key={f.key} className="max-w-64 truncate px-4 py-3">
                          {!text ? <span className="text-muted-foreground">—</span>
                            : f.type === 'dropdown' || f.type === 'radio' ? <span className="rounded-md bg-muted px-2 py-0.5 text-xs">{text}</span> : text}
                        </td>
                      );
                    })}
                    <td className="px-2 text-muted-foreground"><Pencil className="size-3.5" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {records.data && records.data.total > 0 && (
          <div className="mt-3 flex items-center justify-between text-sm text-muted-foreground">
            <span className="tabular-nums">{records.data.total.toLocaleString('en-IN')} {records.data.total === 1 ? 'record' : 'records'}</span>
            {totalPages > 1 && (
              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
                <span className="tabular-nums">{page} / {totalPages}</span>
                <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>Next</Button>
              </div>
            )}
          </div>
        )}
      </div>

      <RecordDialog ctx={ctx} record={recordOpen} open={recordOpen !== null} onOpenChange={(o) => !o && setRecordOpen(null)} canEdit={canEdit}
        onDelete={canDelete && recordOpen && recordOpen !== 'new' ? () => { setConfirm({ kind: 'records', ids: [recordOpen.id] }); setRecordOpen(null); } : undefined} />
      {canEdit && <ImportDialog ctx={ctx} open={importing} onOpenChange={setImporting} />}
      {canEdit && <FieldsDialog key={editingFields ? 'open' : 'closed'} ctx={ctx} open={editingFields} onOpenChange={setEditingFields} />}

      <ConfirmDialog
        open={confirm !== null} onOpenChange={(o) => !o && setConfirm(null)}
        title={confirm?.kind === 'collection' ? `Delete ${col.data.name}?` : `Delete ${confirm?.kind === 'records' ? confirm.ids.length : 0} ${confirm?.kind === 'records' && confirm.ids.length === 1 ? 'record' : 'records'}?`}
        description={confirm?.kind === 'collection' ? 'The collection and all its records will be permanently deleted.' : 'This permanently deletes the selected records.'}
        confirmLabel="Delete" pending={del.isPending || bulk.isPending}
        onConfirm={() => {
          if (confirm?.kind === 'collection') del.mutate(collectionId, { onSuccess: () => navigate('..', { relative: 'path' }) });
          else if (confirm?.kind === 'records') bulk.mutate({ action: 'delete', ids: confirm.ids }, { onSuccess: (r) => { setConfirm(null); setSelected(new Set()); setNotice(`Deleted ${r.affected}`); } });
        }}
      />
    </div>
  );
}
