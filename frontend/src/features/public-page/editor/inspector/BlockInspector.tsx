import { Eye, EyeOff } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { ALIGNS, BLOCK_META, SPACINGS, TONES, WIDTHS, isEventBlock } from '@/features/public-event/blocks/block-meta';
import type { BlockConfig } from '../../public-page.api';
import { DesignPicker, Field, Group, Segmented } from '../ui';
import { CountdownEditor, GalleryEditor, RichTextEditor, StatsEditor, VideoEditor } from './content-editors';
import type { InspectorCtx } from './context';
import { ContactEditor, FaqsEditor, FeedbackEditor, RegistrationEditor, SourceNote, SponsorsEditor, VenueEditor } from './event-editors';

function EventContent({ block, ctx }: { block: BlockConfig; ctx: InspectorCtx }) {
  const t = block.type;
  if (!isEventBlock(t)) return null;
  return (
    <>
      <SourceNote type={t} ctx={ctx} />
      {t === 'faqs' && <FaqsEditor ctx={ctx} />}
      {t === 'sponsors' && <SponsorsEditor ctx={ctx} />}
      {t === 'venue' && <VenueEditor ctx={ctx} />}
      {t === 'contact' && <ContactEditor ctx={ctx} />}
      {t === 'registration' && <RegistrationEditor ctx={ctx} />}
      {t === 'feedback' && <FeedbackEditor ctx={ctx} />}
    </>
  );
}

export function BlockInspector({ block, ctx }: { block: BlockConfig; ctx: InspectorCtx }) {
  const meta = BLOCK_META[block.type];
  const set = (patch: Partial<BlockConfig>, key?: string) => ctx.setBlock(block.id, patch, key);
  const style = block.style ?? {};
  const setStyle = (patch: Partial<NonNullable<BlockConfig['style']>>) => {
    const next = { ...style, ...patch };
    for (const k of Object.keys(next) as (keyof typeof next)[]) if (next[k] === undefined) delete next[k];
    set({ style: next });
  };
  const titleIsInside = (block.type === 'countdown' && block.variant === 'banner') || (block.type === 'video' && block.variant === 'card');

  return (
    <div>
      <div className="border-b px-4 py-3"><h2 className="text-base font-semibold">{meta.label}</h2><p className="text-xs text-muted-foreground">{meta.description}</p></div>

      {meta.variants.length > 1 && (
        <Group title="Design" hint="Same content, different look.">
          <DesignPicker label={`${meta.label} design`} value={block.variant ?? meta.variants[0]!.id} options={meta.variants} onChange={(variant) => set({ variant })} />
        </Group>
      )}

      <Group title="Heading" hint={titleIsInside ? 'In this design the title is shown inside the block.' : 'Leave blank to keep the standard heading.'}>
        <Field label="Small label above" htmlFor={`e-${block.id}`}><Input id={`e-${block.id}`} maxLength={40} value={block.eyebrow ?? ''} placeholder={isEventBlock(block.type) ? 'e.g. Programme' : ''} onChange={(e) => set({ eyebrow: e.target.value }, `eyebrow-${block.id}`)} /></Field>
        <Field label="Title" htmlFor={`t-${block.id}`}><Input id={`t-${block.id}`} maxLength={120} value={block.title ?? ''} onChange={(e) => set({ title: e.target.value }, `title-${block.id}`)} /></Field>
        <Field label="Intro text" htmlFor={`i-${block.id}`}><Textarea id={`i-${block.id}`} rows={2} maxLength={500} value={block.intro ?? ''} onChange={(e) => set({ intro: e.target.value }, `intro-${block.id}`)} /></Field>
      </Group>

      <Group title="Content">
        {block.type === 'richText' && <RichTextEditor block={block} ctx={ctx} />}
        {block.type === 'gallery' && <GalleryEditor block={block} ctx={ctx} />}
        {block.type === 'video' && <VideoEditor block={block} ctx={ctx} />}
        {block.type === 'countdown' && <CountdownEditor block={block} ctx={ctx} />}
        {block.type === 'stats' && <StatsEditor block={block} ctx={ctx} />}
        <EventContent block={block} ctx={ctx} />
      </Group>

      <Group title="Look" hint="Choices only, so the page always stays readable.">
        <Field label="Background">
          <Segmented label="Background" value={style.tone ?? 'auto'} options={[{ id: 'auto', label: 'Automatic' }, ...TONES]} onChange={(tone) => setStyle({ tone: tone === 'auto' ? undefined : tone })} />
        </Field>
        <Field label="Spacing"><Segmented label="Spacing" value={style.spacing ?? 'normal'} options={SPACINGS} onChange={(spacing) => setStyle({ spacing })} /></Field>
        <Field label="Width"><Segmented label="Width" value={style.width ?? 'normal'} options={WIDTHS} onChange={(width) => setStyle({ width })} /></Field>
        <Field label="Alignment"><Segmented label="Alignment" value={style.align ?? 'left'} options={ALIGNS} onChange={(align) => setStyle({ align })} /></Field>
      </Group>

      <Group title="Visibility">
        <div className="flex items-center justify-between gap-3">
          <label htmlFor={`h-${block.id}`} className="flex items-center gap-2 text-sm">{block.hidden ? <EyeOff className="size-4" /> : <Eye className="size-4" />}Show on the page</label>
          <Switch id={`h-${block.id}`} checked={!block.hidden} onCheckedChange={(on) => set({ hidden: on ? undefined : true })} />
        </div>
      </Group>
    </div>
  );
}
