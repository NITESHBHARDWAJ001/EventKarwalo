import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  DndContext, DragOverlay, KeyboardSensor, PointerSensor, closestCenter, useDraggable, useDroppable, useSensor, useSensors,
  type CollisionDetection, type DragEndEvent, type DragStartEvent,
} from '@dnd-kit/core';
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { AlertTriangle, ArrowLeft, Copy, Eye, GripVertical, Pencil, Plus, Rocket, Share2, Trash2 } from 'lucide-react';
import { ApiError } from '@/api/client';
import { ErrorState, ListSkeleton, PermissionDenied } from '@/components/states';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useOrg } from '@/hooks/useOrg';
import { PERMISSIONS } from '@/config/permissions';
import { cn } from '@/lib/utils';
import { FieldInput } from '../fields/FieldInput';
import { FormRenderer } from '../FormRenderer';
import { formDefinitionSchema, isLayoutType, type FormDefinition, type FormField } from '../engine/form-definition';
import { useForm, useFormAction, useSaveForm } from '../forms.api';
import { ShareFormDialog } from '../ShareFormDialog';
import { staffUploader } from '../upload';
import { FIELD_META, META_BY_TYPE, newField, uid, type FieldMeta } from './field-meta';
import { FieldProperties } from './PropertiesPanel';

/**
 * Prefer the question cards over the big canvas drop-zone; the canvas is only a fallback (empty step).
 * Otherwise closestCenter tends to pick the container itself and reordering silently does nothing.
 */
const collision: CollisionDetection = (args) => {
  const cards = closestCenter({ ...args, droppableContainers: args.droppableContainers.filter((c) => c.id !== 'canvas') });
  return cards.length ? cards : closestCenter(args);
};

const GROUPS = ['Basic', 'Choice', 'Advanced', 'Layout'] as const;

function PaletteItem({ meta, onAdd }: { meta: FieldMeta; onAdd: () => void }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: `new:${meta.type}` });
  const Icon = meta.icon;
  return (
    <button
      ref={setNodeRef} type="button" {...listeners} {...attributes} onClick={onAdd}
      className={cn('flex w-full items-center gap-2 rounded-lg border bg-card px-2.5 py-2 text-left text-sm transition-colors hover:border-primary/40 hover:bg-muted', isDragging && 'opacity-40')}
    >
      <Icon className="size-4 shrink-0 text-muted-foreground" />
      <span className="truncate">{meta.label}</span>
    </button>
  );
}

function SortableField({ field, selected, onSelect, onDuplicate, onDelete }: {
  field: FormField; selected: boolean; onSelect: () => void; onDuplicate: () => void; onDelete: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: field.id });
  const Icon = META_BY_TYPE[field.type].icon;
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      onClick={onSelect}
      className={cn(
        'group relative rounded-xl border bg-card p-4 pl-10 shadow-sm transition-colors',
        selected ? 'border-primary ring-2 ring-primary/20' : 'hover:border-primary/40',
        isDragging && 'z-10 opacity-60 shadow-lg',
      )}
    >
      <button type="button" aria-label={`Reorder ${field.label}`} {...attributes} {...listeners}
        className="absolute top-1/2 left-2 -translate-y-1/2 cursor-grab touch-none rounded p-1 text-muted-foreground hover:bg-muted active:cursor-grabbing">
        <GripVertical className="size-4" />
      </button>

      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Icon className="size-3.5" />
        {META_BY_TYPE[field.type].label}
        {field.required && <span className="text-destructive">Required</span>}
        {field.visibleWhen && <span className="rounded bg-info/15 px-1.5 py-0.5 text-info">Conditional</span>}
      </div>
      {/* Non-interactive rendering of the real field so the canvas matches what people will see. */}
      <div className="pointer-events-none mt-2" aria-hidden={!selected}>
        <FieldInput field={field} value={undefined} onChange={() => undefined} disabled />
      </div>

      <div className={cn('absolute top-2 right-2 flex gap-0.5 transition-opacity', selected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100')}>
        <Button type="button" variant="ghost" size="icon-sm" aria-label="Duplicate" onClick={(e) => { e.stopPropagation(); onDuplicate(); }}><Copy /></Button>
        <Button type="button" variant="ghost" size="icon-sm" aria-label="Delete" onClick={(e) => { e.stopPropagation(); onDelete(); }}><Trash2 /></Button>
      </div>
    </div>
  );
}

function CanvasDrop({ children, empty }: { children: React.ReactNode; empty: boolean }) {
  const { setNodeRef, isOver } = useDroppable({ id: 'canvas' });
  return (
    <div ref={setNodeRef} className={cn('min-h-64 space-y-3 rounded-2xl border-2 border-dashed p-3 transition-colors', isOver ? 'border-primary bg-primary/5' : 'border-transparent')}>
      {children}
      {empty && (
        <div className="grid min-h-52 place-items-center rounded-xl border border-dashed text-center text-sm text-muted-foreground">
          <p>Drag a question here, or click one on the left to add it.</p>
        </div>
      )}
    </div>
  );
}

/** Re-point (or remove) rules that reference a field whose key changed / that was deleted. */
function rewriteRules(fields: FormField[], oldKey: string, newKey: string | null): FormField[] {
  return fields.map((f) => {
    if (!f.visibleWhen?.rules.some((r) => r.field === oldKey)) return f;
    const rules = newKey
      ? f.visibleWhen.rules.map((r) => (r.field === oldKey ? { ...r, field: newKey } : r))
      : f.visibleWhen.rules.filter((r) => r.field !== oldKey);
    return { ...f, visibleWhen: rules.length ? { ...f.visibleWhen, rules } : undefined };
  });
}

export function FormBuilderPage() {
  const { eventId = '', formId = '' } = useParams();
  const { org, can } = useOrg();
  const { data: form, isPending, isError, error, refetch } = useForm(org.id, eventId, formId);
  const save = useSaveForm(org.id, eventId, formId);
  const publish = useFormAction(org.id, eventId, formId, 'publish');
  const unpublish = useFormAction(org.id, eventId, formId, 'unpublish');

  const [def, setDef] = useState<FormDefinition | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [dirty, setDirty] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [stepId, setStepId] = useState<string>('');
  const [preview, setPreview] = useState(false);
  const [previewSent, setPreviewSent] = useState(false);
  const [dragging, setDragging] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const [confirmStepDelete, setConfirmStepDelete] = useState(false);
  const [sharing, setSharing] = useState(false);

  useEffect(() => {
    if (form && !def) {
      setDef(form.definition);
      setName(form.name);
      setDescription(form.description ?? '');
      setStepId(form.definition.steps[0]!.id);
    }
  }, [form, def]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const issues = useMemo(() => {
    if (!def) return [];
    const r = formDefinitionSchema.safeParse(def);
    if (r.success) return [];
    return r.error.issues.map((i) => {
      const idx = i.path[0] === 'fields' && typeof i.path[1] === 'number' ? i.path[1] : null;
      return { message: i.message, fieldId: idx !== null ? def.fields[idx]?.id ?? null : null, label: idx !== null ? def.fields[idx]?.label : null };
    });
  }, [def]);

  if (!can(PERMISSIONS.FORM_UPDATE, eventId)) return <PermissionDenied />;
  if (isPending || !def) return <ListSkeleton rows={4} />;
  if (isError) return <ErrorState message={error.message} onRetry={() => void refetch()} />;

  const change = (next: FormDefinition) => { setDef(next); setDirty(true); setMessage(null); };
  const step = def.steps.find((s) => s.id === stepId) ?? def.steps[0]!;
  const firstStepId = def.steps[0]!.id;
  const stepFields = def.fields.filter((f) => (f.stepId ?? firstStepId) === step.id);
  const selected = def.fields.find((f) => f.id === selectedId) ?? null;

  const updateField = (id: string, patch: Partial<FormField>) => {
    const old = def.fields.find((f) => f.id === id);
    if (!old) return;
    let fields = def.fields.map((f) => (f.id === id ? { ...f, ...patch } : f));
    if (patch.key !== undefined && patch.key !== old.key) fields = rewriteRules(fields, old.key, patch.key);
    change({ ...def, fields });
  };

  const insertField = (type: FormField['type'], beforeId?: string, after = false) => {
    const f = newField(type, def, step.id);
    const fields = [...def.fields];
    const at = beforeId ? fields.findIndex((x) => x.id === beforeId) + (after ? 1 : 0) : -1;
    if (beforeId && at >= 0) fields.splice(at, 0, f);
    else {
      // append after the last field of this step
      const lastOfStep = fields.map((x, i) => ((x.stepId ?? firstStepId) === step.id ? i : -1)).filter((i) => i >= 0).pop();
      fields.splice(lastOfStep === undefined ? fields.length : lastOfStep + 1, 0, f);
    }
    change({ ...def, fields });
    setSelectedId(f.id);
  };

  const removeField = (id: string) => {
    const f = def.fields.find((x) => x.id === id);
    if (!f) return;
    change({ ...def, fields: rewriteRules(def.fields.filter((x) => x.id !== id), f.key, null) });
    if (selectedId === id) setSelectedId(null);
  };

  const duplicateField = (id: string) => {
    const i = def.fields.findIndex((x) => x.id === id);
    const src = def.fields[i];
    if (!src) return;
    const taken = new Set(def.fields.map((x) => x.key));
    let key = `${src.key}_copy`;
    for (let n = 2; taken.has(key); n++) key = `${src.key}_copy_${n}`;
    const copy: FormField = { ...structuredClone(src), id: uid(), key, label: `${src.label} (copy)` };
    const fields = [...def.fields];
    fields.splice(i + 1, 0, copy);
    change({ ...def, fields });
    setSelectedId(copy.id);
  };

  const onDragStart = (e: DragStartEvent) => setDragging(String(e.active.id));
  const onDragEnd = (e: DragEndEvent) => {
    setDragging(null);
    const { active, over } = e;
    if (!over) return;
    const activeId = String(active.id);
    const overId = String(over.id);
    if (activeId.startsWith('new:')) {
      // Dropped in the lower half of a card => insert after it, otherwise before it.
      const dragged = active.rect.current.translated;
      const below = dragged && over.rect ? dragged.top + dragged.height / 2 > over.rect.top + over.rect.height / 2 : false;
      insertField(activeId.slice(4) as FormField['type'], overId === 'canvas' ? undefined : overId, below);
    } else if (activeId !== overId && overId !== 'canvas') {
      const from = def.fields.findIndex((f) => f.id === activeId);
      const to = def.fields.findIndex((f) => f.id === overId);
      if (from >= 0 && to >= 0) change({ ...def, fields: arrayMove(def.fields, from, to) });
    }
  };

  const doSave = async (): Promise<boolean> => {
    try {
      await save.mutateAsync({ name: name.trim() || form.name, description: description.trim() || null, definition: def });
      setDirty(false);
      setMessage({ tone: 'ok', text: 'Saved' });
      return true;
    } catch (e) {
      setMessage({ tone: 'err', text: e instanceof ApiError ? e.message : 'Could not save' });
      return false;
    }
  };

  const doPublish = async () => {
    if (!(await doSave())) return;
    try {
      const updated = await publish.mutateAsync();
      setMessage({ tone: 'ok', text: `Published as version ${updated.version}` });
    } catch (e) {
      setMessage({ tone: 'err', text: e instanceof ApiError ? e.message : 'Could not publish' });
    }
  };

  const addStep = () => {
    const s = { id: uid(), title: `Step ${def.steps.length + 1}` };
    change({ ...def, steps: [...def.steps, s] });
    setStepId(s.id);
    setSelectedId(null);
  };

  const deleteStep = () => {
    if (def.steps.length <= 1) return;
    const remaining = def.steps.filter((s) => s.id !== step.id);
    const target = remaining[0]!.id;
    change({ ...def, steps: remaining, fields: def.fields.map((f) => ((f.stepId ?? firstStepId) === step.id ? { ...f, stepId: target } : f)) });
    setStepId(target);
    setConfirmStepDelete(false);
  };

  const updateStep = (patch: Partial<(typeof def.steps)[number]>) =>
    change({ ...def, steps: def.steps.map((s) => (s.id === step.id ? { ...s, ...patch } : s)) });

  const canPublish = can(PERMISSIONS.FORM_PUBLISH, eventId);
  const hasQuestions = def.fields.some((f) => !isLayoutType(f.type));
  const busy = save.isPending || publish.isPending || unpublish.isPending;
  const dragMeta = dragging?.startsWith('new:') ? META_BY_TYPE[dragging.slice(4) as FormField['type']] : null;

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="ghost" size="icon" aria-label="Back to forms" render={<Link to={`/o/${org.slug}/events/${eventId}/forms`} />} nativeButton={false}><ArrowLeft /></Button>
        <div className="min-w-0 flex-1 basis-56">
          <Input aria-label="Form name" className="h-10 border-transparent bg-transparent px-2 font-heading text-2xl font-semibold shadow-none hover:border-input focus-visible:border-ring"
            value={name} onChange={(e) => { setName(e.target.value); setDirty(true); }} />
        </div>
        <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-medium', form.status === 'PUBLISHED' ? 'bg-success/15 text-success' : 'bg-muted text-muted-foreground')}>
          {form.status === 'PUBLISHED' ? `Live · v${form.version}` : 'Draft'}
        </span>
        <Button variant="outline" onClick={() => { setPreview((p) => !p); setPreviewSent(false); }}>
          {preview ? <><Pencil /> Edit</> : <><Eye /> Preview</>}
        </Button>
        <Button variant="outline" onClick={() => void doSave()} disabled={!dirty || busy || issues.length > 0}>{save.isPending ? 'Saving…' : 'Save'}</Button>
        {canPublish && (
          <>
            <Button variant="outline" onClick={() => setSharing(true)}><Share2 /> Share{form.publicSettings?.enabled ? ' · on' : ''}</Button>
            {form.status === 'PUBLISHED' && <Button variant="ghost" onClick={() => unpublish.mutate()} disabled={busy}>Unpublish</Button>}
            <Button onClick={() => void doPublish()} disabled={busy || issues.length > 0 || !hasQuestions}>
              <Rocket /> {form.status === 'PUBLISHED' ? 'Publish changes' : 'Publish'}
            </Button>
          </>
        )}
      </div>

      {canPublish && <ShareFormDialog open={sharing} onOpenChange={setSharing} orgId={org.id} eventId={eventId} form={form} />}

      <div className="mt-1 h-6 px-2 text-sm" role="status" aria-live="polite">
        {message ? <span className={message.tone === 'ok' ? 'text-success' : 'text-destructive'}>{message.text}</span>
          : dirty ? <span className="text-muted-foreground">Unsaved changes</span> : null}
      </div>

      {issues.length > 0 && !preview && (
        <div role="alert" className="mt-2 rounded-xl border border-warning/40 bg-warning/10 p-3 text-sm">
          <p className="flex items-center gap-2 font-medium"><AlertTriangle className="size-4 text-warning" />Fix {issues.length === 1 ? 'this' : 'these'} before saving</p>
          <ul className="mt-1.5 space-y-0.5 pl-6">
            {issues.slice(0, 4).map((i, n) => (
              <li key={n} className="list-disc">
                {i.fieldId ? <button className="underline-offset-2 hover:underline" onClick={() => { const f = def.fields.find((x) => x.id === i.fieldId); if (f) { setStepId(f.stepId ?? firstStepId); setSelectedId(f.id); } }}>{i.label || 'A question'}: {i.message}</button> : i.message}
              </li>
            ))}
          </ul>
        </div>
      )}

      {preview ? (
        <div className="mx-auto mt-6 max-w-xl rounded-2xl border bg-card p-6 shadow-sm sm:p-8">
          <p className="mb-6 rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">Preview — nothing you enter here is saved.</p>
          {previewSent
            ? <div className="py-8 text-center"><h2 className="text-2xl font-semibold">{def.successMessage || 'Thank you!'}</h2><Button className="mt-6" variant="outline" onClick={() => setPreviewSent(false)}>Try again</Button></div>
            : <FormRenderer key={JSON.stringify(def)} definition={def} onSubmit={() => setPreviewSent(true)} upload={staffUploader(org.id, eventId)} />}
        </div>
      ) : (
        <DndContext sensors={sensors} collisionDetection={collision} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setDragging(null)}>
          <div className="mt-4 grid gap-6 lg:grid-cols-[12.5rem_minmax(0,1fr)_20rem]">
            {/* Palette */}
            <aside className="space-y-4 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:self-start lg:overflow-y-auto" aria-label="Question types">
              {GROUPS.map((g) => (
                <div key={g}>
                  <h3 className="mb-1.5 font-sans text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{g}</h3>
                  <div className="grid grid-cols-2 gap-1.5 lg:grid-cols-1">
                    {FIELD_META.filter((m) => m.group === g).map((m) => <PaletteItem key={m.type} meta={m} onAdd={() => insertField(m.type)} />)}
                  </div>
                </div>
              ))}
            </aside>

            {/* Canvas */}
            <section aria-label="Form canvas" className="min-w-0">
              <div className="mb-3 flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Steps">
                {def.steps.map((s) => (
                  <button key={s.id} role="tab" aria-selected={s.id === step.id} onClick={() => { setStepId(s.id); setSelectedId(null); }}
                    className={cn('rounded-full border px-3 py-1 text-sm transition-colors', s.id === step.id ? 'border-primary bg-primary/10 font-medium text-primary' : 'hover:bg-muted')}>
                    {s.title}
                  </button>
                ))}
                <Button variant="ghost" size="sm" onClick={addStep}><Plus /> Step</Button>
              </div>

              <SortableContext items={stepFields.map((f) => f.id)} strategy={verticalListSortingStrategy}>
                <CanvasDrop empty={stepFields.length === 0}>
                  {stepFields.map((f) => (
                    <SortableField key={f.id} field={f} selected={f.id === selectedId} onSelect={() => setSelectedId(f.id)}
                      onDuplicate={() => duplicateField(f.id)} onDelete={() => removeField(f.id)} />
                  ))}
                </CanvasDrop>
              </SortableContext>
            </section>

            {/* Properties */}
            <aside className="lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:self-start lg:overflow-y-auto" aria-label="Properties">
              <div className="rounded-xl border bg-card p-4 shadow-sm">
                {selected ? (
                  <FieldProperties field={selected} def={def} onChange={(patch) => updateField(selected.id, patch)} />
                ) : (
                  <div className="space-y-4">
                    <h2 className="text-lg font-semibold">Form settings</h2>
                    <div className="space-y-1.5"><Label className="text-xs text-muted-foreground" htmlFor="fs-desc">Description</Label>
                      <Textarea id="fs-desc" rows={3} value={description} onChange={(e) => { setDescription(e.target.value); setDirty(true); }} /></div>
                    <div className="space-y-1.5"><Label className="text-xs text-muted-foreground" htmlFor="fs-submit">Submit button</Label>
                      <Input id="fs-submit" value={def.submitLabel ?? ''} placeholder="Submit" onChange={(e) => change({ ...def, submitLabel: e.target.value || undefined })} /></div>
                    <div className="space-y-1.5"><Label className="text-xs text-muted-foreground" htmlFor="fs-ok">Thank-you message</Label>
                      <Textarea id="fs-ok" rows={2} value={def.successMessage ?? ''} onChange={(e) => change({ ...def, successMessage: e.target.value || undefined })} /></div>
                    <div className="space-y-1.5"><Label className="text-xs text-muted-foreground" htmlFor="fs-ptype">People who submit this become</Label>
                      <select id="fs-ptype" className="h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm" value={def.participantType ?? ''}
                        onChange={(e) => change({ ...def, participantType: (e.target.value || undefined) as FormDefinition['participantType'] })}>
                        <option value="">Nothing special (attendee)</option>
                        <option value="VOLUNTEER">Volunteers</option><option value="PERFORMER">Performers</option>
                        <option value="SPEAKER">Speakers</option><option value="JUDGE">Judges</option>
                      </select>
                      <p className="text-xs text-muted-foreground">For application forms. Once you approve someone, their portal shows what fits that role.</p></div>
                    <hr />
                    <h3 className="text-sm font-semibold">This step</h3>
                    <div className="space-y-1.5"><Label className="text-xs text-muted-foreground" htmlFor="fs-st">Title</Label>
                      <Input id="fs-st" value={step.title} onChange={(e) => updateStep({ title: e.target.value })} /></div>
                    <div className="space-y-1.5"><Label className="text-xs text-muted-foreground" htmlFor="fs-sd">Description</Label>
                      <Input id="fs-sd" value={step.description ?? ''} onChange={(e) => updateStep({ description: e.target.value || undefined })} /></div>
                    {def.steps.length > 1 && <Button variant="outline" size="sm" onClick={() => setConfirmStepDelete(true)}><Trash2 /> Delete step</Button>}
                    <p className="text-xs text-muted-foreground">Select a question to edit it.</p>
                  </div>
                )}
              </div>
            </aside>
          </div>

          <DragOverlay>
            {dragMeta && <div className="flex items-center gap-2 rounded-lg border bg-card px-3 py-2 text-sm shadow-lg"><dragMeta.icon className="size-4" />{dragMeta.label}</div>}
          </DragOverlay>
        </DndContext>
      )}

      <ConfirmDialog
        open={confirmStepDelete} onOpenChange={setConfirmStepDelete}
        title={`Delete "${step.title}"?`} confirmLabel="Delete step" onConfirm={deleteStep}
        description="Its questions move to the first remaining step — nothing is lost."
      />
    </div>
  );
}
