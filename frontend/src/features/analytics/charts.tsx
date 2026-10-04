import { cn } from '@/lib/utils';

/** A horizontal bar rounded only on its "far" end (the data-end), square at the baseline — per the mark spec. */
function roundedEndPath(x: number, y: number, w: number, h: number, r: number): string {
  if (w <= 0) return '';
  const rr = Math.min(r, h / 2, w);
  return [
    `M${x},${y}`, `h${w - rr}`, `a${rr},${rr} 0 0 1 ${rr},${rr}`,
    `v${h - 2 * rr}`, `a${rr},${rr} 0 0 1 ${-rr},${rr}`, `h${-(w - rr)}`, 'z',
  ].join(' ');
}

/** A vertical column rounded only on its top edge, square at the baseline. */
function roundedTopPath(x: number, yTop: number, w: number, h: number, r: number): string {
  if (h <= 0) return '';
  const rr = Math.min(r, w / 2, h);
  const yBottom = yTop + h;
  return `M${x},${yBottom} v${-(h - rr)} a${rr},${rr} 0 0 1 ${rr},${-rr} h${w - 2 * rr} a${rr},${rr} 0 0 1 ${rr},${rr} v${h - rr} z`;
}

export interface BarRow { key: string; label: string; value: number; color: string; hint?: string }

/**
 * Horizontal bar list. One measure across categories: bars are a single hue per row (status tokens when the
 * row IS a status; one brand hue when it's plain magnitude), never a rainbow. Value labelled at the tip when
 * it fits, otherwise just outside the bar — the axis/track never clips it.
 */
export function HorizontalBars({ rows, unit = '' }: { rows: BarRow[]; unit?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  const w = 100; // track width, in the same units as bar width % below

  if (rows.length === 0) return <p className="text-sm text-muted-foreground">Nothing to show yet.</p>;

  return (
    <ul className="space-y-2.5" role="list">
      {rows.map((r) => {
        const pct = (r.value / max) * w;
        const labelFits = pct > 22;
        return (
          <li key={r.key} className="flex items-center gap-3 text-sm">
            <span className="w-28 shrink-0 truncate text-muted-foreground" title={r.label}>{r.label}</span>
            <span className="relative h-5 min-w-0 flex-1">
              <svg viewBox={`0 0 ${w} 20`} preserveAspectRatio="none" className="absolute inset-0 h-5 w-full overflow-visible" aria-hidden>
                <path d={roundedEndPath(0, 2, Math.max(pct, 1.5), 16, 4)} fill={r.color} />
              </svg>
              {labelFits && (
                <span className="absolute inset-y-0 flex items-center pl-2 text-xs font-medium text-white" style={{ width: `${pct}%` }}>
                  {r.value.toLocaleString('en-IN')}{unit}
                </span>
              )}
            </span>
            {!labelFits && <span className="w-12 shrink-0 text-right text-xs font-medium tabular-nums">{r.value.toLocaleString('en-IN')}{unit}</span>}
            {r.hint && <span className="sr-only">{r.hint}</span>}
          </li>
        );
      })}
    </ul>
  );
}

/** Compact day-by-day columns for a short trend (registrations over the last ~30 days). One brand hue: magnitude only, no identity to encode. */
export function TrendColumns({ data, color, label = 'Registrations', format }: { data: { date: string; count: number }[]; color: string; label?: string; format?: (n: number) => string }) {
  if (data.length === 0) return <p className="text-sm text-muted-foreground">No activity yet.</p>;
  const max = Math.max(1, ...data.map((d) => d.count));
  const W = 600, H = 120, gap = 3;
  const bw = Math.max(2, (W - gap * (data.length - 1)) / data.length);
  const fmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' });
  const last = data[data.length - 1]!;
  const first = data[0]!;

  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-28 w-full overflow-visible" role="img" aria-label={`${label} from ${fmt.format(new Date(first.date))} to ${fmt.format(new Date(last.date))}`}>
        <line x1={0} y1={H - 0.5} x2={W} y2={H - 0.5} stroke="var(--ek-border)" strokeWidth={1} />
        {data.map((d, i) => {
          const h = Math.max(2, (d.count / max) * (H - 8));
          const x = i * (bw + gap);
          return (
            <path key={d.date} d={roundedTopPath(x, H - h, bw, h, 3)} fill={color} opacity={i === data.length - 1 ? 1 : 0.75}>
              <title>{`${fmt.format(new Date(d.date))}: ${format ? format(d.count) : d.count}`}</title>
            </path>
          );
        })}
      </svg>
      <div className="mt-1.5 flex justify-between text-xs text-muted-foreground">
        <span>{fmt.format(new Date(first.date))}</span>
        <span>{fmt.format(new Date(last.date))}</span>
      </div>
    </div>
  );
}

export function StatTile({ label, value, sub, tone }: { label: string; value: string | number; sub?: string; tone?: string }) {
  return (
    <div className="rounded-xl border bg-card p-5 shadow-sm">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className={cn('mt-1 font-sans text-3xl font-semibold', tone)}>{value}</p>
      {sub && <p className="mt-1 text-xs text-muted-foreground">{sub}</p>}
    </div>
  );
}
