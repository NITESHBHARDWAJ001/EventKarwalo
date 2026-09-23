import { useParams } from 'react-router-dom';
import { ErrorState, ListSkeleton, PermissionDenied } from '@/components/states';
import { useOrg } from '@/hooks/useOrg';
import { PERMISSIONS } from '@/config/permissions';
import { HorizontalBars, StatTile, TrendColumns, type BarRow } from './charts';
import { useAnalytics } from './analytics.api';

function Card({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border bg-card p-6 shadow-sm">
      <h2 className="text-base font-semibold">{title}</h2>
      {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}

export function AnalyticsPage() {
  const { eventId = '' } = useParams();
  const { org, can } = useOrg();
  const allowed = can(PERMISSIONS.ANALYTICS_VIEW, eventId);
  const { data, isPending, isError, error, refetch } = useAnalytics(org.id, eventId, allowed);

  if (!allowed) return <PermissionDenied />;
  if (isPending) return <ListSkeleton rows={4} />;
  if (isError) return <ErrorState message={error.message} onRetry={() => void refetch()} />;

  const { registrations: reg, attendance: att, tasks, feedback, forms } = data;

  const statusRows: BarRow[] = [
    { key: 'approved', label: 'Approved', value: reg.approved, color: 'var(--ek-success)' },
    { key: 'pending', label: 'Pending', value: reg.pending, color: 'var(--ek-warning)' },
    { key: 'rejected', label: 'Rejected', value: reg.rejected, color: 'var(--ek-danger)' },
    ...(reg.archived > 0 ? [{ key: 'archived', label: 'Archived', value: reg.archived, color: 'var(--ek-text-muted)' }] : []),
  ];

  const taskRows: BarRow[] = [
    { key: 'completed', label: 'Completed', value: tasks.completed, color: 'var(--ek-success)' },
    { key: 'inProgress', label: 'In progress', value: tasks.inProgress, color: 'var(--ek-info)' },
    { key: 'blocked', label: 'Blocked', value: tasks.blocked, color: 'var(--ek-danger)' },
    { key: 'todo', label: 'To do', value: tasks.todo, color: 'var(--ek-text-muted)' },
  ].filter((r) => r.value > 0 || r.key === 'completed' || r.key === 'todo');

  const sessionRows: BarRow[] = att.bySession.slice(0, 8).map((s) => ({ key: s.id, label: s.name, value: s.checkedIn, color: 'var(--ek-primary)' }));

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile label="Registrations" value={reg.total.toLocaleString('en-IN')} sub={`${reg.approved} approved`} />
        <StatTile label="Checked in" value={att.checkedIn.toLocaleString('en-IN')} sub={att.rate != null ? `${att.rate}% of approved` : 'No approved registrations yet'} tone="text-success" />
        <StatTile label="Task completion" value={tasks.completionRate != null ? `${tasks.completionRate}%` : '—'} sub={`${tasks.completed} of ${tasks.total} done`} />
        <StatTile label="Form submissions" value={forms.reduce((n, f) => n + f.submissions, 0).toLocaleString('en-IN')} sub={`across ${forms.length} form${forms.length === 1 ? '' : 's'}`} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Registrations over time" description="Submissions to your registration form, by day.">
          <TrendColumns data={reg.trend} color="var(--ek-primary)" />
        </Card>

        <Card title="Registration status" description="Where every registration currently stands.">
          <HorizontalBars rows={statusRows} />
        </Card>

        {sessionRows.length > 0 && (
          <Card title="Attendance by session" description="Check-ins per scheduled session (busiest first).">
            <HorizontalBars rows={sessionRows} />
          </Card>
        )}

        <Card title="Task completion" description="Where the team's to-do list stands.">
          <HorizontalBars rows={taskRows} />
        </Card>

        {feedback.map((f) => (
          <Card key={f.formId} title={f.formName} description={`${f.responses} response${f.responses === 1 ? '' : 's'}`}>
            {f.questions.length === 0 ? (
              <p className="text-sm text-muted-foreground">No rating questions on this form yet.</p>
            ) : (
              <div className="space-y-6">
                {f.questions.map((q) => (
                  <div key={q.key}>
                    <div className="mb-2 flex items-baseline justify-between">
                      <p className="text-sm font-medium">{q.label}</p>
                      <p className="text-sm text-muted-foreground">Average <span className="font-semibold text-foreground">{q.average.toFixed(1)}</span> / {q.max}</p>
                    </div>
                    <HorizontalBars rows={q.distribution.map((count, i) => ({ key: String(i + 1), label: `${i + 1} star${i === 0 ? '' : 's'}`, value: count, color: 'var(--ek-accent)' }))} />
                  </div>
                ))}
              </div>
            )}
          </Card>
        ))}
      </div>
    </div>
  );
}
