import { Check, Minus } from 'lucide-react';
import { fmtDate } from '@/features/requests/request-ui';
import { rupees } from '@/features/vendors/vendor-ui';
import { fmtDue, planAmounts, UNIT_LABEL, type QuoteDetails } from './quotes.api';

/** How a quotation's payments fall due, with amounts worked out for the total. */
export function PaymentPlan({ schedule, total, eventDate }: { schedule: QuoteDetails['schedule']; total: number; eventDate?: string }) {
  const amounts = planAmounts(total, schedule.map((s) => s.percent));
  return (
    <ol className="divide-y rounded-lg border text-sm">
      {schedule.map((s, i) => {
        const when = s.daysBeforeEvent == null ? 'When you accept' : eventDate ? `By ${fmtDate(new Date(new Date(eventDate).getTime() - s.daysBeforeEvent * 86_400_000).toISOString())}` : fmtDue(s.daysBeforeEvent);
        return (
          <li key={i} className="flex items-center justify-between gap-3 px-3 py-2">
            <span><span className="font-medium">{s.label}</span> <span className="text-muted-foreground">· {s.percent}% · {when}</span></span>
            <span className="font-medium tabular-nums">{rupees(amounts[i] ?? 0)}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** A quotation laid out to read: each item, the total, what is and is not included, the terms, and the payment plan. */
export function QuoteView({ details, amount, eventDate, showPlan = true, plain }: { details: QuoteDetails; amount: number; eventDate?: string; showPlan?: boolean; plain?: boolean }) {
  return (
    <div className="space-y-4 text-sm">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[18rem] text-left">
          <thead className="text-xs text-muted-foreground"><tr><th scope="col" className="pb-1 font-medium">Item</th><th scope="col" className="pb-1 text-right font-medium">Price</th></tr></thead>
          <tbody className="divide-y">
            {details.items.map((i, n) => (
              <tr key={n}>
                <td className="py-1.5 pr-3">
                  <span className="font-medium">{i.name}</span>
                  {i.description && <span className="block text-xs text-muted-foreground">{i.description}</span>}
                  <span className="block text-xs text-muted-foreground">{i.unit === 'FIXED' && i.quantity === 1 ? 'Fixed price' : `${i.quantity} × ${rupees(i.unitPrice)} ${UNIT_LABEL[i.unit]}`}</span>
                </td>
                <td className="py-1.5 text-right tabular-nums">{rupees(i.lineTotal)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot className="text-sm">
            {details.discount > 0 && <tr><td className="pt-2 text-muted-foreground">Discount</td><td className="pt-2 text-right tabular-nums text-muted-foreground">− {rupees(details.discount)}</td></tr>}
            <tr className="font-semibold"><td className="pt-2">Total</td><td className="pt-2 text-right tabular-nums">{rupees(amount)}</td></tr>
          </tfoot>
        </table>
      </div>

      {(details.inclusions.length > 0 || details.exclusions.length > 0) && (
        <div className={plain ? 'space-y-3' : 'grid gap-4 sm:grid-cols-2'}>
          {details.inclusions.length > 0 && (
            <div><h4 className="mb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Included</h4>
              <ul className="space-y-1">{details.inclusions.map((x, i) => <li key={i} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />{x}</li>)}</ul></div>
          )}
          {details.exclusions.length > 0 && (
            <div><h4 className="mb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Not included</h4>
              <ul className="space-y-1">{details.exclusions.map((x, i) => <li key={i} className="flex gap-2"><Minus className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />{x}</li>)}</ul></div>
          )}
        </div>
      )}
      {details.terms && <div><h4 className="mb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Terms</h4><p className="whitespace-pre-line text-muted-foreground">{details.terms}</p></div>}
      {showPlan && details.schedule.length > 0 && <div><h4 className="mb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">How payment works</h4><PaymentPlan schedule={details.schedule} total={amount} eventDate={eventDate} /></div>}
      {details.validUntil && <p className="text-xs text-muted-foreground">Valid until {new Date(details.validUntil).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}.</p>}
    </div>
  );
}
