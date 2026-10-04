import { useState } from 'react';
import { Star } from 'lucide-react';
import { cn } from '@/lib/utils';

/** Read-only stars, rounded to whole stars for the fill. */
export function Stars({ value, className }: { value: number; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-0.5', className)} role="img" aria-label={`${value} out of 5`}>
      {[1, 2, 3, 4, 5].map((n) => <Star key={n} className={cn('size-4', n <= Math.round(value) ? 'fill-warning text-warning' : 'text-muted-foreground/40')} />)}
    </span>
  );
}

/** "★ 4.5 (12)", or nothing when there are no reviews yet. */
export function RatingBadge({ average, count, className }: { average: number | null; count: number; className?: string }) {
  if (!count || average == null) return null;
  return <span className={cn('inline-flex items-center gap-1 text-xs font-medium', className)}><Star className="size-3.5 fill-warning text-warning" />{average.toFixed(1)}<span className="font-normal text-muted-foreground">({count})</span></span>;
}

const WORDS = ['', 'Poor', 'Fair', 'Good', 'Very good', 'Excellent'];

/** Five clickable stars. Keyboard: arrow keys move, like a radio group. */
export function StarPicker({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const [hover, setHover] = useState(0);
  const shown = hover || value;
  return (
    <div>
      <div role="radiogroup" aria-label="Rating" className="flex gap-1" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} star${n === 1 ? '' : 's'}`} tabIndex={value === n || (value === 0 && n === 1) ? 0 : -1}
            onClick={() => onChange(n)} onMouseEnter={() => setHover(n)}
            onKeyDown={(e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowUp') onChange(Math.min(5, value + 1 || 1)); if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') onChange(Math.max(1, value - 1)); }}
            className="rounded p-0.5 focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <Star className={cn('size-8', n <= shown ? 'fill-warning text-warning' : 'text-muted-foreground/40')} />
          </button>
        ))}
      </div>
      <p className="mt-1 h-4 text-xs text-muted-foreground">{WORDS[shown] ?? ''}</p>
    </div>
  );
}
