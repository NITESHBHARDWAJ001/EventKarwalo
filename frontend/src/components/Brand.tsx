import { cn } from '@/lib/utils';

export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn('size-8', className)} aria-hidden>
      <rect width="32" height="32" rx="9" fill="var(--ek-primary)" />
      <path d="M9 12.5h14M9 12.5v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-10M9 12.5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2" fill="none" stroke="var(--ek-primary-fg)" strokeWidth="1.8" strokeLinecap="round" />
      <path d="m12.8 18 2.4 2.4 4.2-4.6" fill="none" stroke="var(--ek-primary-fg)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function BrandWordmark({ className }: { className?: string }) {
  return (
    <span className={cn('flex items-center gap-2.5', className)}>
      <BrandMark />
      <span className="font-heading text-lg font-semibold tracking-tight">Event Karwalo</span>
    </span>
  );
}
