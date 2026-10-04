import { useState } from 'react';
import { cn } from '@/lib/utils';
import type { OwnVendor, VendorStatus } from '../vendors.api';

export const selectClass = 'h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50';

const STATUS: Record<VendorStatus, { label: string; cls: string }> = {
  PENDING: { label: 'In review', cls: 'bg-warning/15 text-warning' },
  ACTIVE: { label: 'Live', cls: 'bg-success/15 text-success' },
  SUSPENDED: { label: 'Hidden', cls: 'bg-muted text-muted-foreground' },
  BLOCKED: { label: 'Blocked', cls: 'bg-destructive/10 text-destructive' },
};

export const StatusChip = ({ status, className }: { status: VendorStatus; className?: string }) => (
  <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-medium', STATUS[status].cls, className)}>{STATUS[status].label}</span>
);

/** The short list of what makes a profile worth opening. Drives the overview checklist. */
export function completeness(v: OwnVendor) {
  const steps = [
    { key: 'about', label: 'Write an about section', to: '/vendor/profile', done: Boolean(v.about && v.about.length >= 40) },
    { key: 'logo', label: 'Add a logo and cover photo', to: '/vendor/profile', done: Boolean(v.logoUrl && v.coverUrl) },
    { key: 'photos', label: 'Upload at least 3 photos of your work', to: '/vendor/photos', done: v.portfolio.length >= 3 },
    { key: 'rates', label: 'Set your rates or add a package', to: '/vendor/packages', done: v.priceFrom != null || v.packages.length > 0 },
    { key: 'areas', label: 'List the areas you serve', to: '/vendor/areas', done: v.areas.length > 0 },
  ];
  return { steps, done: steps.filter((s) => s.done).length, total: steps.length };
}

/** A "Saved" flash that clears itself. */
export function useSavedFlash() {
  const [saved, setSaved] = useState(false);
  return [saved, () => { setSaved(true); setTimeout(() => setSaved(false), 2000); }] as const;
}
