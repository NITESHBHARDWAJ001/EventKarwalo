import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/api/client';
import type { FormField } from '@/features/forms/engine/form-definition';
import type { Paged } from '@/features/forms/forms.api';

export interface CollectionSummary {
  id: string;
  name: string;
  key: string;
  description: string | null;
  updatedAt: string;
  _count: { records: number };
}

export interface CollectionDetail extends Omit<CollectionSummary, '_count'> {
  fields: FormField[];
}

export interface DataRecord {
  id: string;
  data: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface RecordFilter { key: string; op: 'eq' | 'contains'; value: string }
export interface RecordQuery { q?: string; sort: string; dir: 'asc' | 'desc'; page: number; filters: RecordFilter[] }

export const PAGE_SIZE = 25;

const base = (o: string, e: string) => `/organizations/${o}/events/${e}/collections`;
export const collectionKeys = {
  list: (o: string, e: string) => ['collections', o, e] as const,
  detail: (o: string, e: string, c: string) => ['collection', o, e, c] as const,
  records: (o: string, e: string, c: string) => ['records', o, e, c] as const,
};

export const useCollections = (o: string, e: string, enabled = true) =>
  useQuery({ queryKey: collectionKeys.list(o, e), queryFn: () => api<{ collections: CollectionSummary[] }>(base(o, e)).then((r) => r.collections), enabled });

export const useCollection = (o: string, e: string, c: string) =>
  useQuery({ queryKey: collectionKeys.detail(o, e, c), queryFn: () => api<{ collection: CollectionDetail }>(`${base(o, e)}/${c}`).then((r) => r.collection) });

export function useCreateCollection(o: string, e: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { name: string; description?: string | null; fields: FormField[] }) =>
      api<{ collection: CollectionDetail }>(base(o, e), { method: 'POST', body: input }).then((r) => r.collection),
    onSuccess: () => qc.invalidateQueries({ queryKey: collectionKeys.list(o, e) }),
  });
}

export function useUpdateCollection(o: string, e: string, c: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { name?: string; description?: string | null; fields?: FormField[] }) =>
      api<{ collection: CollectionDetail }>(`${base(o, e)}/${c}`, { method: 'PUT', body: input }).then((r) => r.collection),
    onSuccess: (col) => {
      qc.setQueryData(collectionKeys.detail(o, e, c), col);
      void qc.invalidateQueries({ queryKey: collectionKeys.list(o, e) });
    },
  });
}

export function useDeleteCollection(o: string, e: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (c: string) => api(`${base(o, e)}/${c}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: collectionKeys.list(o, e) }),
  });
}

export const useRecords = (o: string, e: string, c: string, query: RecordQuery) =>
  useQuery({
    queryKey: [...collectionKeys.records(o, e, c), query],
    queryFn: () => {
      const p = new URLSearchParams({ sort: query.sort, dir: query.dir, page: String(query.page), pageSize: String(PAGE_SIZE) });
      if (query.q) p.set('q', query.q);
      if (query.filters.length) p.set('filters', JSON.stringify(query.filters));
      return api<Paged<DataRecord>>(`${base(o, e)}/${c}/records?${p}`);
    },
    placeholderData: keepPreviousData,
  });

/** Every record mutation refreshes the table and the collection counts. */
function useRecordMutation<TVars, TRes>(o: string, e: string, c: string, fn: (v: TVars) => Promise<TRes>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => Promise.all([
      qc.invalidateQueries({ queryKey: collectionKeys.records(o, e, c) }),
      qc.invalidateQueries({ queryKey: collectionKeys.list(o, e) }),
    ]),
  });
}

export const useSaveRecord = (o: string, e: string, c: string) =>
  useRecordMutation(o, e, c, ({ id, data }: { id?: string; data: Record<string, unknown> }) =>
    id ? api(`${base(o, e)}/${c}/records/${id}`, { method: 'PATCH', body: { data } })
       : api(`${base(o, e)}/${c}/records`, { method: 'POST', body: { data } }));

export const useBulk = (o: string, e: string, c: string) =>
  useRecordMutation(o, e, c, (body: { action: 'delete'; ids: string[] } | { action: 'set'; ids: string[]; key: string; value: unknown }) =>
    api<{ affected: number }>(`${base(o, e)}/${c}/records/bulk`, { method: 'POST', body }));

export interface ImportResult { created: number; failed: { row: number; errors: Record<string, string> }[] }
export const useImport = (o: string, e: string, c: string) =>
  useRecordMutation(o, e, c, (rows: Record<string, unknown>[]) =>
    api<ImportResult>(`${base(o, e)}/${c}/records/import`, { method: 'POST', body: { rows } }));

export const recordsExportUrl = (o: string, e: string, c: string) => `${base(o, e)}/${c}/records/export`;
