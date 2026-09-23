import { X } from 'lucide-react';
import { initials, type Person } from '@/features/assignments/people.api';
import { cn } from '@/lib/utils';

interface Props {
  people: Person[];
  value: string[];
  onChange: (ids: string[]) => void;
  label: string;
  max?: number;
  disabled?: boolean;
}

/** Chips for who's selected + a native select to add more. Works with a keyboard and on phones. */
export function PeoplePicker({ people, value, onChange, label, max = 20, disabled }: Props) {
  const byId = new Map(people.map((p) => [p.id, p]));
  const available = people.filter((p) => !value.includes(p.id));

  return (
    <div className="space-y-2">
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label={`${label}: selected`}>
          {value.map((id) => {
            const p = byId.get(id);
            return (
              <li key={id} className="flex items-center gap-1.5 rounded-full border bg-muted/50 py-0.5 pr-1 pl-0.5 text-xs">
                <span className="grid size-5 place-items-center rounded-full bg-ek-secondary text-[10px] font-semibold text-white">{initials(p?.name ?? '?')}</span>
                {p?.name ?? 'Unknown person'}
                {!disabled && (
                  <button type="button" aria-label={`Remove ${p?.name ?? 'person'}`} onClick={() => onChange(value.filter((x) => x !== id))}
                    className="rounded-full p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"><X className="size-3" /></button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {!disabled && value.length < max && (
        <select
          aria-label={`Add to ${label}`} value="" disabled={available.length === 0}
          className={cn('h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50')}
          onChange={(e) => e.target.value && onChange([...value, e.target.value])}
        >
          <option value="">{available.length === 0 ? 'Everyone is added' : `Add ${label.toLowerCase()}…`}</option>
          {available.map((p) => <option key={p.id} value={p.id}>{p.name}{p.roles[0] ? ` — ${p.roles[0]}` : ''}</option>)}
        </select>
      )}
    </div>
  );
}
