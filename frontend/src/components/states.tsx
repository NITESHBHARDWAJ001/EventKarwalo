import type { ReactNode } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { Scene, type SceneKind } from '@/components/art/Art';

type Tone = 'empty' | 'error' | 'denied' | 'offline';

/** Small custom illustrations in the Event Karwalo palette (no stock imagery). */
function Illustration({ tone }: { tone: Tone }) {
  const stroke = tone === 'error' ? 'var(--ek-danger)' : 'var(--ek-primary)';
  return (
    <svg viewBox="0 0 120 96" className="h-24 w-auto" aria-hidden>
      <ellipse cx="60" cy="86" rx="38" ry="5" fill="var(--ek-surface-muted)" />
      <rect x="22" y="18" width="76" height="62" rx="10" fill="var(--ek-surface)" stroke="var(--ek-border)" strokeWidth="2" />
      <path d="M22 34h76" stroke="var(--ek-border)" strokeWidth="2" />
      <rect x="34" y="8" width="6" height="16" rx="3" fill={stroke} />
      <rect x="80" y="8" width="6" height="16" rx="3" fill={stroke} />
      {tone === 'empty' && <path d="M60 46v24M48 58h24" stroke={stroke} strokeWidth="3" strokeLinecap="round" />}
      {tone === 'error' && <path d="M60 46v14M60 68v.5" stroke={stroke} strokeWidth="3.5" strokeLinecap="round" />}
      {tone === 'denied' && (
        <>
          <rect x="48" y="56" width="24" height="16" rx="3" fill={stroke} />
          <path d="M53 56v-5a7 7 0 0 1 14 0v5" fill="none" stroke={stroke} strokeWidth="3" />
        </>
      )}
      {tone === 'offline' && <path d="M46 60a20 20 0 0 1 28 0M52 66a11 11 0 0 1 16 0M60 72v.5" stroke={stroke} strokeWidth="3" strokeLinecap="round" fill="none" />}
    </svg>
  );
}

function StatePanel({ tone, title, children, action, art }: { tone: Tone; title: string; children?: ReactNode; action?: ReactNode; art?: SceneKind }) {
  return (
    <div className="mx-auto flex max-w-sm flex-col items-center px-4 py-14 text-center">
      {tone === 'empty' ? <Scene kind={art ?? 'generic'} /> : <Illustration tone={tone} />}
      <h2 className="mt-5 text-xl font-semibold">{title}</h2>
      {children && <p className="mt-1.5 text-sm text-muted-foreground">{children}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export const EmptyState = (p: { title: string; children?: ReactNode; action?: ReactNode; art?: SceneKind }) => <StatePanel tone="empty" {...p} />;

export const PermissionDenied = () => (
  <StatePanel tone="denied" title="This area isn't available to you">
    Your role doesn't include access here. If you think that's a mistake, ask an organization admin.
  </StatePanel>
);

export const ErrorState = ({ message, onRetry }: { message?: string; onRetry?: () => void }) => (
  <StatePanel
    tone="error"
    title="Something went wrong"
    action={onRetry && <Button variant="outline" onClick={onRetry}>Try again</Button>}
  >
    {message ?? 'We couldn’t load this. Please try again.'}
  </StatePanel>
);

export function ListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-3" role="status" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => <Skeleton key={i} className="h-16 w-full rounded-lg" />)}
    </div>
  );
}

export function FullScreenLoader() {
  return (
    <div className="grid min-h-screen place-items-center" role="status" aria-label="Loading">
      <div className="size-8 animate-spin rounded-full border-2 border-border border-t-primary" />
    </div>
  );
}
