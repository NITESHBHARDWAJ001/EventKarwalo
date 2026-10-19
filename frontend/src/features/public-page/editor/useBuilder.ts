import { useCallback, useRef, useState } from 'react';
import type { Draft } from './model';

const MAX_HISTORY = 60;
/** Typing in one field counts as one undo step, not one per letter. */
const COALESCE_MS = 1200;

/**
 * The editor's working copy with undo and redo. `update` takes a pure function from the old draft to the new one;
 * edits with the same `coalesce` key in quick succession merge into a single history step.
 */
export function useBuilder(initial: Draft) {
  const current = useRef<Draft>(initial);
  const past = useRef<Draft[]>([]);
  const future = useRef<Draft[]>([]);
  const lastEdit = useRef<{ key: string; at: number } | null>(null);
  const [draft, setDraft] = useState<Draft>(initial);
  const [dirty, setDirty] = useState(false);

  const commit = (next: Draft) => { current.current = next; setDraft(next); };

  const update = useCallback((fn: (d: Draft) => Draft, opts?: { coalesce?: string }) => {
    const before = current.current;
    const next = fn(before);
    if (next === before) return;
    const now = Date.now();
    const last = lastEdit.current;
    const merge = Boolean(opts?.coalesce) && last !== null && last.key === opts!.coalesce && now - last.at < COALESCE_MS;
    if (!merge) { past.current.push(before); if (past.current.length > MAX_HISTORY) past.current.shift(); }
    lastEdit.current = opts?.coalesce ? { key: opts.coalesce, at: now } : null;
    future.current = [];
    commit(next);
    setDirty(true);
  }, []);

  const undo = useCallback(() => {
    const prev = past.current.pop();
    if (!prev) return;
    future.current.push(current.current);
    lastEdit.current = null;
    commit(prev); setDirty(true);
  }, []);

  const redo = useCallback(() => {
    const next = future.current.pop();
    if (!next) return;
    past.current.push(current.current);
    lastEdit.current = null;
    commit(next); setDirty(true);
  }, []);

  /** After a successful save or a reload of saved data. */
  const reset = useCallback((d: Draft) => { past.current = []; future.current = []; lastEdit.current = null; commit(d); setDirty(false); }, []);
  const markSaved = useCallback(() => setDirty(false), []);

  return { draft, update, undo, redo, reset, markSaved, dirty, canUndo: past.current.length > 0, canRedo: future.current.length > 0 };
}
