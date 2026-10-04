import { cn } from '@/lib/utils';
import { rupees } from '@/features/vendors/vendor-ui';
import { STATUS_LABEL, type BidStatus, type RequirementStatus } from './requests.api';

export const fmtDate = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
export const fmtDateTime = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

export const budgetText = (min: number | null, max: number | null) =>
  min != null && max != null ? (min === max ? rupees(min) : `${rupees(min)} – ${rupees(max)}`) : min != null ? `From ${rupees(min)}` : max != null ? `Up to ${rupees(max)}` : 'Not stated';

/** "2 days left", "5 hours left", "Ended". */
export function timeLeft(iso: string, now = Date.now()): string {
  const ms = new Date(iso).getTime() - now;
  if (ms <= 0) return 'Bidding ended';
  const h = Math.floor(ms / 3_600_000);
  if (h < 1) return `${Math.max(1, Math.floor(ms / 60_000))} min left`;
  if (h < 48) return `${h} hour${h === 1 ? '' : 's'} left`;
  return `${Math.floor(h / 24)} days left`;
}

const REQ_STYLE: Record<RequirementStatus, string> = { OPEN: 'bg-success/15 text-success', AWARDED: 'bg-info/12 text-info', CLOSED: 'bg-muted text-muted-foreground', EXPIRED: 'bg-muted text-muted-foreground' };
export const RequestStatusChip = ({ status }: { status: RequirementStatus }) => <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-medium', REQ_STYLE[status])}>{STATUS_LABEL[status]}</span>;

const BID_LABEL: Record<BidStatus, string> = { ACTIVE: 'Submitted', WITHDRAWN: 'Withdrawn', ACCEPTED: 'Accepted', REJECTED: 'Not chosen' };
const BID_STYLE: Record<BidStatus, string> = { ACTIVE: 'bg-warning/15 text-warning', WITHDRAWN: 'bg-muted text-muted-foreground', ACCEPTED: 'bg-success/15 text-success', REJECTED: 'bg-muted text-muted-foreground' };
export const BidStatusChip = ({ status }: { status: BidStatus }) => <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-medium', BID_STYLE[status])}>{BID_LABEL[status]}</span>;
