import { NavLink, Outlet, useParams, Link } from 'react-router-dom';
import { ArrowLeft, CalendarDays, MapPin } from 'lucide-react';
import { ApiError } from '@/api/client';
import { Confetti } from '@/components/art/Art';
import { ErrorState, ListSkeleton, PermissionDenied } from '@/components/states';
import { useOrg } from '@/hooks/useOrg';
import { PERMISSIONS } from '@/config/permissions';
import { cn } from '@/lib/utils';
import { formatDateRange } from '@/utils/format';
import { useEvent } from './events.api';
import { StatusBadge } from './EventCard';

export function EventLayout() {
  const { eventId = '' } = useParams();
  const { org, can, assignedOnly } = useOrg();
  const { data, isPending, isError, error, refetch } = useEvent(org.id, eventId);

  if (isPending) return <ListSkeleton rows={3} />;
  if (isError) {
    return error instanceof ApiError && (error.status === 403 || error.status === 404)
      ? <PermissionDenied />
      : <ErrorState message={error.message} onRetry={() => void refetch()} />;
  }

  const { event } = data;
  const base = `/o/${org.slug}/events/${event.id}`;
  const tabs = [
    { to: 'overview', label: 'Overview' },
    { to: 'structure', label: 'Structure' },
    ...(event.status === 'LIVE' && data.features.attendance_enabled && can(PERMISSIONS.ATTENDANCE_VIEW, event.id) ? [{ to: 'live', label: 'Live' }] : []),
    ...(data.features.schedule_enabled && can(PERMISSIONS.SCHEDULE_VIEW, event.id) ? [{ to: 'schedule', label: 'Schedule' }] : []),
    ...(data.features.tasks_enabled && can(PERMISSIONS.TASK_VIEW, event.id) ? [{ to: 'tasks', label: assignedOnly(PERMISSIONS.TASK_VIEW, event.id) ? 'My tasks' : 'Tasks' }] : []),
    ...(data.features.tasks_enabled && can(PERMISSIONS.TASK_VIEW, event.id) && !assignedOnly(PERMISSIONS.TASK_VIEW, event.id) ? [{ to: 'shifts', label: 'Shifts' }] : []),
    ...(can(PERMISSIONS.JUDGING_MANAGE, event.id) ? [{ to: 'teams', label: 'Teams' }, { to: 'judging', label: 'Judging' }] : []),
    ...(can(PERMISSIONS.EVENT_UPDATE, event.id) ? [{ to: 'portal', label: 'Portal' }] : []),
    ...(data.features.announcements_enabled && can(PERMISSIONS.EVENT_VIEW, event.id) ? [{ to: 'announcements', label: 'Announcements' }] : []),
    ...(data.features.qr_enabled && data.features.attendance_enabled && can(PERMISSIONS.QR_SCAN, event.id) ? [{ to: 'check-in', label: 'Check-in' }] : []),
    ...(data.features.attendance_enabled && can(PERMISSIONS.ATTENDANCE_VIEW, event.id) ? [{ to: 'attendance', label: 'Attendance' }] : []),
    ...(data.features.forms_enabled && can(PERMISSIONS.FORM_VIEW, event.id) ? [{ to: 'forms', label: 'Forms' }] : []),
    ...(data.features.forms_enabled && can(PERMISSIONS.SUBMISSION_VIEW, event.id) ? [{ to: 'responses', label: 'Responses' }] : []),
    ...(can(PERMISSIONS.COLLECTION_VIEW, event.id) ? [{ to: 'data', label: 'Data' }] : []),
    ...(data.features.public_page_enabled && can(PERMISSIONS.EVENT_UPDATE, event.id) ? [{ to: 'public-page', label: 'Public page' }] : []),
    ...(data.features.certificates_enabled && can(PERMISSIONS.CERTIFICATE_GENERATE, event.id) ? [{ to: 'certificates', label: 'Certificates' }] : []),
    ...(can(PERMISSIONS.ANALYTICS_VIEW, event.id) ? [{ to: 'analytics', label: 'Analytics' }] : []),
    ...(can(PERMISSIONS.EVENT_UPDATE, event.id) ? [{ to: 'settings', label: 'Settings' }] : []),
  ];
  const dates = formatDateRange(event.startsAt, event.endsAt);

  return (
    <div>
      <Link to={`/o/${org.slug}/events`} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> All events
      </Link>

      <header className="ek-stage relative mt-4 overflow-hidden rounded-2xl p-6 shadow-lg sm:p-8">
        <div className="ek-dots absolute inset-0 opacity-40" aria-hidden />
        <Confetti className="absolute -top-4 right-0 hidden h-60 w-[26rem] opacity-60 sm:block" />
        <div className="relative">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-display text-2xl font-bold sm:text-4xl">{event.name}</h1>
            <StatusBadge status={event.status} onDark />
          </div>
          <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-white/80">
            {dates && <span className="inline-flex items-center gap-1.5"><CalendarDays className="size-4 text-ek-sun" />{dates}</span>}
            {event.location && <span className="inline-flex items-center gap-1.5"><MapPin className="size-4 text-ek-sun" />{event.location}</span>}
          </p>
        </div>
      </header>

      <nav className="mt-5 flex gap-1 overflow-x-auto rounded-2xl border bg-card p-1.5 shadow-sm [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label="Event sections">
        {tabs.map((t) => (
          <NavLink
            key={t.to}
            to={`${base}/${t.to}`}
            className={({ isActive }) => cn(
              'shrink-0 rounded-xl px-3.5 py-2 text-sm font-medium text-muted-foreground transition-all hover:bg-muted hover:text-foreground',
              isActive && 'bg-gradient-to-b from-primary to-[color-mix(in_oklab,var(--primary)_80%,var(--ek-pink))] text-primary-foreground shadow-[0_6px_14px_-8px_var(--primary)] hover:bg-primary hover:text-primary-foreground',
            )}
          >
            {t.label}
          </NavLink>
        ))}
      </nav>

      <div className="pt-8">
        <Outlet />
      </div>
    </div>
  );
}
