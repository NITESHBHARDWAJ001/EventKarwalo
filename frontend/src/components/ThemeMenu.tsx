import { useEffect, useRef, useState } from 'react';
import { Check, Monitor, Moon, Sun } from 'lucide-react';
import { cn } from '@/lib/utils';
import { PALETTES, useAppearance, type Mode } from '@/stores/appearance.store';

const MODES: { id: Mode; label: string; icon: typeof Sun }[] = [
  { id: 'light', label: 'Light', icon: Sun },
  { id: 'dark', label: 'Dark', icon: Moon },
  { id: 'system', label: 'System', icon: Monitor },
];

/** The choices themselves: a mode (light, dark, or follow the device) and an accent palette. */
export function AppearanceControls({ className }: { className?: string }) {
  const { mode, palette, setMode, setPalette } = useAppearance();
  return (
    <div className={cn('space-y-4', className)}>
      <div>
        <p className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Mode</p>
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-muted p-1" role="radiogroup" aria-label="Colour mode">
          {MODES.map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" role="radio" aria-checked={mode === id} onClick={() => setMode(id)}
              className={cn('flex flex-col items-center gap-1 rounded-lg px-2 py-2 text-xs font-medium transition-all', mode === id ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}>
              <Icon className="size-4" />{label}
            </button>
          ))}
        </div>
      </div>
      <div>
        <p className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Accent colour</p>
        <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Accent colour">
          {PALETTES.map((p) => (
            <button key={p.key} type="button" role="radio" aria-checked={palette === p.key} aria-label={p.label} onClick={() => setPalette(p.key)}
              className={cn('flex flex-col items-center gap-1.5 rounded-xl border p-2 text-[11px] font-medium transition-colors', palette === p.key ? 'border-primary bg-primary/5' : 'hover:bg-muted')}>
              <span className="relative grid size-8 place-items-center rounded-full ring-2 ring-offset-2 ring-offset-card" style={{ background: `linear-gradient(135deg, ${p.primary}, ${p.accent})`, ['--tw-ring-color' as string]: palette === p.key ? p.primary : 'transparent' }}>
                {palette === p.key && <Check className="size-4 text-white" />}
              </span>
              {p.label}
            </button>
          ))}
        </div>
        <p className="mt-2 text-[11px] text-muted-foreground">Event pages keep their organizer's own look.</p>
      </div>
    </div>
  );
}

/** A small button that opens the appearance choices. */
export function ThemeMenu({ className, onDark = false }: { className?: string; onDark?: boolean }) {
  const mode = useAppearance((s) => s.mode);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const isDark = mode === 'dark' || (mode === 'system' && typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', away); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [open]);

  return (
    <div ref={box} className={cn('relative', className)}>
      <button type="button" aria-label="Appearance: light, dark and colours" aria-expanded={open} onClick={() => setOpen((o) => !o)}
        className={cn('grid size-9 place-items-center rounded-full transition-colors', onDark ? 'text-white/80 hover:bg-white/10 hover:text-white' : 'text-muted-foreground hover:bg-muted hover:text-foreground')}>
        {isDark ? <Moon className="size-[18px]" /> : <Sun className="size-[18px]" />}
      </button>
      {open && (
        <div role="dialog" aria-label="Appearance" className="absolute right-0 z-50 mt-2 w-[min(19rem,calc(100vw-2rem))] rounded-2xl border bg-card p-4 text-card-foreground shadow-xl">
          <AppearanceControls />
        </div>
      )}
    </div>
  );
}
