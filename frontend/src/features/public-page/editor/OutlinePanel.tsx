import { useState } from 'react';
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Copy, Eye, EyeOff, GripVertical, LayoutTemplate, Plus, Sparkles, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { BLOCK_META, CONTENT_BLOCK_TYPES, type BlockType } from '@/features/public-event/blocks/block-meta';
import type { PublicEvent, SectionKey } from '@/features/public-event/public.api';
import { cn } from '@/lib/utils';
import type { BlockConfig } from '../public-page.api';
import { missingSections, type Selection } from './model';

const SECTION_TYPES: SectionKey[] = ['about', 'announcements', 'schedule', 'subEvents', 'speakers', 'venue', 'registration', 'forms', 'feedback', 'sponsors', 'faqs', 'contact'];

const label = (b: BlockConfig) => b.title?.trim() || BLOCK_META[b.type].label;
const designLabel = (b: BlockConfig) => {
  const m = BLOCK_META[b.type];
  const v = m.variants.find((x) => x.id === (b.variant ?? m.variants[0]!.id));
  return m.variants.length > 1 && v ? v.label : null;
};

/** Why a block would not show to visitors right now, in plain words. */
function emptyReason(b: BlockConfig, presence: PublicEvent['presence'] | undefined): string | null {
  if (b.hidden) return null;
  if (presence && b.type in presence && presence[b.type as keyof typeof presence] === false) return 'Nothing to show yet';
  const d = (b.data ?? {}) as Record<string, unknown>;
  if (b.type === 'richText' && !(typeof d.body === 'string' && d.body.trim())) return 'Write some text to show it';
  if (b.type === 'gallery' && !(Array.isArray(d.images) && d.images.length)) return 'Add photos to show it';
  if (b.type === 'video' && !d.url) return 'Add a video link to show it';
  if (b.type === 'stats' && !(Array.isArray(d.items) && d.items.some((i: { value?: string; label?: string }) => i.value && i.label))) return 'Add numbers to show it';
  return null;
}

function Row({ block, selected, presence, onSelect, onToggle, onDuplicate, onRemove }: {
  block: BlockConfig; selected: boolean; presence: PublicEvent['presence'] | undefined;
  onSelect: () => void; onToggle: () => void; onDuplicate: () => void; onRemove: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: block.id });
  const reason = emptyReason(block, presence);
  const design = designLabel(block);
  const canDuplicate = (CONTENT_BLOCK_TYPES as string[]).includes(block.type);
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={cn('group rounded-lg border bg-card', selected && 'border-primary ring-1 ring-primary', isDragging && 'z-10 opacity-70 shadow-lg', block.hidden && 'opacity-60')}>
      <div className="flex items-center gap-1 pr-1">
        <button type="button" aria-label={`Move ${label(block)}. Press space, then use the arrow keys.`} className="cursor-grab touch-none rounded-md p-2 text-muted-foreground hover:text-foreground active:cursor-grabbing" {...attributes} {...listeners}><GripVertical className="size-4" /></button>
        <button type="button" onClick={onSelect} aria-current={selected ? 'true' : undefined} className="min-w-0 flex-1 py-2 text-left">
          <span className="block truncate text-sm font-medium">{label(block)}</span>
          <span className="block truncate text-xs text-muted-foreground">{block.hidden ? 'Hidden' : reason ?? design ?? BLOCK_META[block.type].description}</span>
        </button>
        <div className="flex shrink-0 opacity-100 sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100">
          <button type="button" aria-label={block.hidden ? `Show ${label(block)}` : `Hide ${label(block)}`} title={block.hidden ? 'Show on the page' : 'Hide from the page'} onClick={onToggle} className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground">{block.hidden ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</button>
          {canDuplicate && <button type="button" aria-label={`Duplicate ${label(block)}`} title="Duplicate" onClick={onDuplicate} className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"><Copy className="size-4" /></button>}
          <button type="button" aria-label={`Remove ${label(block)}`} title="Remove" onClick={onRemove} className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"><Trash2 className="size-4" /></button>
        </div>
      </div>
    </li>
  );
}

/** What can be added: your own blocks, and any of the event's sections that are not on the page. */
function AddDialog({ blocks, open, onClose, onAdd }: { blocks: BlockConfig[]; open: boolean; onClose: () => void; onAdd: (t: BlockType) => void }) {
  const missing = missingSections(blocks, SECTION_TYPES);
  const Card = ({ t }: { t: BlockType }) => (
    <li><button type="button" onClick={() => { onAdd(t); onClose(); }} className="flex h-full w-full flex-col rounded-xl border bg-card p-3 text-left transition-colors hover:border-primary focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"><span className="text-sm font-medium">{BLOCK_META[t].label}</span><span className="mt-0.5 text-xs text-muted-foreground">{BLOCK_META[t].description}</span></button></li>
  );
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader><DialogTitle>Add a block</DialogTitle><DialogDescription>It goes below the one you have selected. You can move it afterwards.</DialogDescription></DialogHeader>
        <div className="max-h-[65vh] space-y-6 overflow-y-auto pr-1">
          <section><h3 className="mb-2 text-sm font-semibold">Your own content</h3><ul className="grid gap-2 sm:grid-cols-2">{CONTENT_BLOCK_TYPES.map((t) => <Card key={t} t={t} />)}</ul></section>
          <section>
            <h3 className="mb-2 text-sm font-semibold">Sections from your event</h3>
            {missing.length === 0 ? <p className="text-sm text-muted-foreground">All of them are already on the page.</p> : <ul className="grid gap-2 sm:grid-cols-2">{missing.map((t) => <Card key={t} t={t} />)}</ul>}
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function OutlinePanel({ blocks, selection, presence, onSelect, onReorder, onToggle, onDuplicate, onRemove, onAdd }: {
  blocks: BlockConfig[]; selection: Selection; presence: PublicEvent['presence'] | undefined;
  onSelect: (s: Selection) => void; onReorder: (blocks: BlockConfig[]) => void;
  onToggle: (id: string) => void; onDuplicate: (id: string) => void; onRemove: (id: string) => void; onAdd: (t: BlockType) => void;
}) {
  const [adding, setAdding] = useState(false);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    const from = blocks.findIndex((b) => b.id === e.active.id), to = blocks.findIndex((b) => b.id === e.over!.id);
    if (from >= 0 && to >= 0) onReorder(arrayMove(blocks, from, to));
  };
  const top = (kind: 'page' | 'hero', icon: React.ReactNode, title: string, hint: string) => (
    <button type="button" onClick={() => onSelect({ kind })} aria-current={selection.kind === kind ? 'true' : undefined}
      className={cn('flex w-full items-center gap-3 rounded-lg border bg-card px-3 py-2.5 text-left', selection.kind === kind ? 'border-primary ring-1 ring-primary' : 'hover:border-primary/50')}>
      <span className="text-muted-foreground">{icon}</span><span className="min-w-0"><span className="block text-sm font-medium">{title}</span><span className="block truncate text-xs text-muted-foreground">{hint}</span></span>
    </button>
  );
  return (
    <div className="flex h-full flex-col">
      <div className="space-y-2 border-b p-3">
        {top('page', <LayoutTemplate className="size-4" />, 'Page', 'Templates, colours, fonts, layout')}
        {top('hero', <Sparkles className="size-4" />, 'Top of the page', 'Headline, button and design')}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        <p className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">Blocks · {blocks.length}</p>
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={blocks.map((b) => b.id)} strategy={verticalListSortingStrategy}>
            <ul className="space-y-1.5">
              {blocks.map((b) => (
                <Row key={b.id} block={b} presence={presence} selected={selection.kind === 'block' && selection.id === b.id}
                  onSelect={() => onSelect({ kind: 'block', id: b.id })} onToggle={() => onToggle(b.id)} onDuplicate={() => onDuplicate(b.id)} onRemove={() => onRemove(b.id)} />
              ))}
            </ul>
          </SortableContext>
        </DndContext>
        {blocks.length === 0 && <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">The page has no blocks yet. Add one, or pick a template under Page.</p>}
      </div>
      <div className="border-t p-3"><Button className="w-full" variant="outline" onClick={() => setAdding(true)}><Plus /> Add a block</Button></div>
      <AddDialog blocks={blocks} open={adding} onClose={() => setAdding(false)} onAdd={onAdd} />
    </div>
  );
}
