import { useState } from 'react';
import { AlertTriangle, Download } from 'lucide-react';
import { ErrorState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { downloadCsv } from '@/features/forms/forms.api';
import { HorizontalBars, StatTile, TrendColumns } from '@/features/analytics/charts';
import { cn } from '@/lib/utils';
import { rupees } from '../vendor-ui';
import { useMarketplaceAnalytics, type MarketplaceAnalytics } from '../vendors.api';

const PERIODS = [7, 30, 90] as const;
const STRIKE_LABEL: Record<string, string> = { IGNORED_BIDS: 'Customers who ignored bids', UNPAID_BOOKING: 'Unpaid bookings', VENDOR_CANCELLED: 'Vendors who cancelled paid jobs' };
const KIND_LABEL: Record<string, string> = { phone: 'Phone number', email: 'Email', link: 'Link', handle: 'Social handle', app: 'Chat app', payment: 'Payment details' };
const num = (n: number | null, suffix = '') => (n === null ? '–' : `${n.toLocaleString('en-IN')}${suffix}`);

function Panel({ title, hint, children, className }: { title: string; hint?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn('rounded-xl border bg-card p-5 shadow-sm', className)}>
      <h3 className="font-semibold">{title}</h3>
      {hint && <p className="mt-0.5 text-sm text-muted-foreground">{hint}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

const Empty = ({ children }: { children: React.ReactNode }) => <p className="text-sm text-muted-foreground">{children}</p>;

function Funnel({ a }: { a: MarketplaceAnalytics }) {
  const top = a.funnel[0]!.value;
  const rows = a.funnel.map((f) => ({ key: f.key, label: f.label, value: f.value, color: 'var(--ek-primary)' }));
  const steps = a.funnel.slice(1).map((f, i) => ({ label: f.label, pct: a.funnel[i]!.value > 0 ? Math.round((f.value / a.funnel[i]!.value) * 100) : null }));
  return (
    <Panel title="From request to paid work" hint="Follows the requests posted in this period. Each step shows how many of the step before it carried on.">
      {top === 0 ? <Empty>No requests were posted in this period.</Empty> : (
        <>
          <HorizontalBars rows={rows} />
          <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
            {steps.map((s) => <li key={s.label}>{s.label}: <strong className="text-foreground">{s.pct === null ? '–' : `${s.pct}%`}</strong></li>)}
          </ul>
          {a.unansweredRequests > 0 && <p className="mt-3 flex items-center gap-2 rounded-md bg-warning/10 px-3 py-2 text-sm"><AlertTriangle className="size-4 text-warning" />{a.unansweredRequests} request{a.unansweredRequests === 1 ? '' : 's'} ended with no bids at all. See the areas and services below that need vendors.</p>}
        </>
      )}
    </Panel>
  );
}

export function AnalyticsAdmin() {
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const { data: a, isPending, isError, refetch, isPlaceholderData } = useMarketplaceAnalytics(days);
  const [exportError, setExportError] = useState(false);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">How the marketplace is doing. Figures cover the last {days} days unless a label says otherwise.</p>
        <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" onClick={() => { setExportError(false); downloadCsv(`/platform/marketplace/analytics.csv?days=${days}`, `marketplace-analytics-${days}d.csv`).catch(() => setExportError(true)); }}><Download /> Download CSV</Button>
        <div className="flex gap-1.5" role="tablist" aria-label="Period">
          {PERIODS.map((p) => (
            <button key={p} type="button" role="tab" aria-selected={days === p} onClick={() => setDays(p)}
              className={cn('rounded-full border px-3 py-1 text-sm font-medium', days === p ? 'border-primary bg-primary text-primary-foreground' : 'bg-card hover:bg-muted')}>{p} days</button>
          ))}
        </div>
        </div>
      </div>

      {exportError && <p role="alert" className="text-sm text-destructive">The export failed. Please try again.</p>}
      {isPending && <div className="grid gap-4 sm:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-24 rounded-xl" />)}</div>}
      {isError && <ErrorState message="We couldn't load the analytics." onRetry={() => void refetch()} />}
      {a && (
        <div className={cn('space-y-6', isPlaceholderData && 'opacity-60')}>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatTile label="Requests" value={a.kpis.requests} sub={`${num(a.kpis.bidsPerRequest)} bids per request`} />
            <StatTile label="Bookings" value={a.kpis.bookings} sub={`Average ${rupees(a.kpis.avgBookingValue)}`} />
            <StatTile label="Money paid in" value={rupees(a.kpis.grossPaid)} sub={`${rupees(a.kpis.completedVolume)} of work completed`} />
            <StatTile label="Commission earned" value={rupees(a.kpis.commissionEarned)} sub="From completed bookings" tone="text-success" />
            <StatTile label="Active vendors" value={a.vendors.active} sub={`${a.vendors.new} new · ${a.vendors.pending} waiting for review`} />
            <StatTile label="Verified vendors" value={a.vendors.verified} sub={`${a.vendors.suspended + a.vendors.blocked} hidden or blocked`} />
            <StatTile label="Cancelled bookings" value={num(a.kpis.cancelRate, '%')} sub={`${num(a.kpis.disputeRate, '%')} disputed`} tone={a.kpis.cancelRate !== null && a.kpis.cancelRate > 25 ? 'text-destructive' : undefined} />
            <StatTile label="Average rating" value={a.kpis.avgRating === null ? '–' : a.kpis.avgRating.toFixed(1)} sub={`${a.kpis.reviewsInPeriod} new review${a.kpis.reviewsInPeriod === 1 ? '' : 's'}`} />
          </div>

          <Funnel a={a} />

          <div className="grid gap-4 md:grid-cols-2">
            <Panel title="Requests per day"><TrendColumns data={a.trends.requests} color="var(--ek-primary)" label="Requests per day" /></Panel>
            <Panel title="Bids per day"><TrendColumns data={a.trends.bids} color="var(--ek-secondary)" label="Bids per day" /></Panel>
            <Panel title="Bookings per day"><TrendColumns data={a.trends.bookings} color="var(--ek-info)" label="Bookings per day" /></Panel>
            <Panel title="Money paid in per day"><TrendColumns data={a.trends.gmv} color="var(--ek-success)" label="Money paid in per day" format={rupees} /></Panel>
          </div>

          <Panel title="Supply and demand by service" hint="Where people ask for help and where vendors are. A service with requests but few vendors, or many unanswered requests, needs recruiting.">
            {a.byCategory.length === 0 ? <Empty>No requests or vendors yet.</Empty> : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="border-b text-left text-xs text-muted-foreground"><th className="py-2 pr-3 font-medium">Service</th><th className="px-3 py-2 text-right font-medium">Vendors</th><th className="px-3 py-2 text-right font-medium">Requests</th><th className="px-3 py-2 text-right font-medium">Bids per request</th><th className="py-2 pl-3 text-right font-medium">Unanswered</th></tr></thead>
                  <tbody>
                    {a.byCategory.map((c) => (
                      <tr key={c.name} className="border-b last:border-0">
                        <td className="py-2 pr-3 font-medium">{c.name}</td>
                        <td className={cn('px-3 py-2 text-right tabular-nums', c.vendors === 0 && c.requests > 0 && 'font-semibold text-destructive')}>{c.vendors}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{c.requests}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{num(c.avgBidsPerRequest)}</td>
                        <td className={cn('py-2 pl-3 text-right tabular-nums', c.unanswered > 0 && 'font-semibold text-warning')}>{c.unanswered}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>

          <div className="grid gap-4 md:grid-cols-2">
            <Panel title="Areas that need vendors" hint="Pin-code areas (first 3 digits) where requests got fewer bids than requests.">
              {a.coverageGaps.length === 0 ? <Empty>Every area with requests has been answered.</Empty> : (
                <ul className="divide-y text-sm">
                  {a.coverageGaps.map((g) => (
                    <li key={g.prefix} className="flex items-center justify-between gap-3 py-2">
                      <span className="font-medium">{g.prefix}xxx</span>
                      <span className="text-xs text-muted-foreground">{g.requests} request{g.requests === 1 ? '' : 's'} · {g.bids} bid{g.bids === 1 ? '' : 's'}</span>
                      <span className={cn('rounded-full px-2 py-0.5 text-xs font-medium', g.vendors === 0 ? 'bg-destructive/10 text-destructive' : 'bg-muted text-muted-foreground')}>{g.vendors === 0 ? 'No vendors' : `${g.vendors} vendor${g.vendors === 1 ? '' : 's'}`}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
            <Panel title="Top vendors" hint="By completed work in this period.">
              {a.topVendors.length === 0 ? <Empty>No completed bookings in this period.</Empty> : (
                <ol className="divide-y text-sm">
                  {a.topVendors.map((t, i) => (
                    <li key={t.name + i} className="flex items-center justify-between gap-3 py-2">
                      <span className="min-w-0 truncate font-medium">{i + 1}. {t.name}</span>
                      <span className="shrink-0 text-xs text-muted-foreground">{t.bookings} job{t.bookings === 1 ? '' : 's'} · {rupees(t.volume)} · fee {rupees(t.commission)}</span>
                    </li>
                  ))}
                </ol>
              )}
            </Panel>
          </div>

          <Panel title="Watchlist: keeping deals on the platform" hint="Signs that someone may be trying to take a deal elsewhere. These are signals to look at, not proof.">
            <div className="grid gap-6 md:grid-cols-2">
              <div>
                <h4 className="text-sm font-medium">Contact details blocked in chat (last 30 days)</h4>
                {a.watchlist.contactAttempts.length === 0 ? <Empty>No one has tried.</Empty> : (
                  <ul className="mt-2 divide-y text-sm">
                    {a.watchlist.contactAttempts.map((c) => <li key={c.vendorId} className="flex items-center justify-between gap-3 py-1.5"><span className="min-w-0 truncate">{c.name}</span><span className={cn('shrink-0 text-xs font-medium', c.attempts >= 3 && 'text-destructive')}>{c.attempts} attempt{c.attempts === 1 ? '' : 's'}</span></li>)}
                  </ul>
                )}
                {a.watchlist.contactAttemptsByKind.length > 0 && <p className="mt-3 text-xs text-muted-foreground">{a.watchlist.contactAttemptsByKind.map((k) => `${KIND_LABEL[k.kind] ?? k.kind}: ${k.count}`).join(' · ')}</p>}
              </div>
              <div>
                <h4 className="text-sm font-medium">Busy chats that never became a booking</h4>
                {a.watchlist.quietChats.length === 0 ? <Empty>None. Chats lead to bookings.</Empty> : (
                  <ul className="mt-2 divide-y text-sm">
                    {a.watchlist.quietChats.map((q) => <li key={q.vendorId} className="flex items-center justify-between gap-3 py-1.5"><span className="min-w-0 truncate">{q.name}</span><span className="shrink-0 text-xs text-muted-foreground">{q.conversations} chats, 0 bookings</span></li>)}
                  </ul>
                )}
                <p className="mt-3 text-xs text-muted-foreground">Vendors with 5 or more chats older than two weeks and no booking at all.</p>
              </div>
            </div>
            {a.watchlist.strikes.length > 0 && (
              <div className="mt-6 border-t pt-4">
                <h4 className="text-sm font-medium">Strikes in the last 90 days</h4>
                <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">{a.watchlist.strikes.map((s) => <li key={s.kind}>{STRIKE_LABEL[s.kind] ?? s.kind}: <strong className="text-foreground">{s.count}</strong></li>)}</ul>
              </div>
            )}
          </Panel>
        </div>
      )}
    </div>
  );
}
