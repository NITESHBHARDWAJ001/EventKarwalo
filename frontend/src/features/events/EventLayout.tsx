import { NavLink, Outlet, useParams, Link } from 'react-router-dom';
import { ArrowLeft, CalendarDays, MapPin } from 'lucide-react';
import { ApiError } from '@/api/client';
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

      <header className="mt-4">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-3xl font-semibold">{event.name}</h1>
          <StatusBadge status={event.status} />
        </div>
        <p className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
          {dates && <span className="inline-flex items-center gap-1.5"><CalendarDays className="size-4" />{dates}</span>}
          {event.location && <span className="inline-flex items-center gap-1.5"><MapPin className="size-4" />{event.location}</span>}
        </p>
      </header>

      <nav className="mt-6 flex gap-1 overflow-x-auto border-b" aria-label="Event sections">
        {tabs.map((t) => (
          <NavLink
            key={t.to}
            to={`${base}/${t.to}`}
            className={({ isActive }) => cn(
              '-mb-px shrink-0 border-b-2 border-transparent px-3 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground',
              isActive && 'border-primary text-foreground',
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
