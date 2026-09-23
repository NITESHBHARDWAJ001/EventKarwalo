import { Link, Navigate, createBrowserRouter, useLocation, Outlet } from 'react-router-dom';
import { EmptyState, FullScreenLoader } from '@/components/states';
import { LoginPage } from '@/features/auth/LoginPage';
import { OrgLayout } from '@/layouts/OrgLayout';
import { SelectOrgPage } from '@/pages/SelectOrgPage';
import { isNative } from '@/native';
import { useSession } from '@/stores/session.store';

function RequireAuth() {
  const status = useSession((s) => s.status);
  const location = useLocation();
  if (status === 'loading') return <FullScreenLoader />;
  if (status === 'anon') return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <Outlet />;
}

function NotFound() {
  return (
    <div className="grid min-h-screen place-items-center">
      <EmptyState title="Page not found" action={<Link to="/" className="text-sm font-medium text-primary underline-offset-4 hover:underline">Back to home</Link>}>
        The page you're looking for doesn't exist or has moved.
      </EmptyState>
    </div>
  );
}

// Route-level code splitting: each page loads on demand.
const page = <T extends string>(loader: () => Promise<Record<T, React.ComponentType>>, name: T) => ({
  lazy: async () => ({ Component: (await loader())[name] }),
});

export const router = createBrowserRouter([
  // The app opens straight into the workspace (RequireAuth sends signed-out users to the login screen).
  ...(isNative ? [{ path: '/', element: <Navigate to="/select-org" replace /> }] : []),
  {
    lazy: async () => ({ Component: (await import('@/features/marketing/PublicLayout')).PublicLayout }),
    children: [
      ...(isNative ? [] : [{ path: '/', ...page(() => import('@/features/landing/LandingPage'), 'LandingPage') }]),
      { path: '/features', ...page(() => import('@/features/marketing/MarketingPages'), 'FeaturesPage') },
      { path: '/how-it-works', ...page(() => import('@/features/marketing/MarketingPages'), 'HowItWorksPage') },
      { path: '/events', ...page(() => import('@/features/marketing/EventsDirectoryPage'), 'EventsDirectoryPage') },
      { path: '/organizations', ...page(() => import('@/features/marketing/OrganizationPages'), 'OrganizationsDirectoryPage') },
      { path: '/organizations/:slug', ...page(() => import('@/features/marketing/OrganizationPages'), 'OrganizationProfilePage') },
      { path: '/about', ...page(() => import('@/features/marketing/MarketingPages'), 'AboutPage') },
      { path: '/faq', ...page(() => import('@/features/marketing/MarketingPages'), 'FaqPage') },
      { path: '/privacy', ...page(() => import('@/features/marketing/MarketingPages'), 'PrivacyPage') },
      { path: '/terms', ...page(() => import('@/features/marketing/MarketingPages'), 'TermsPage') },
    ],
  },
  { path: '/login', element: <LoginPage /> },
  { path: '/register', ...page(() => import('@/features/auth/RegisterPage'), 'RegisterPage') },
  // Public event microsite: no account, no dashboard shell.
  { path: '/e/:slug', ...page(() => import('@/features/public-event/PublicEventPage'), 'PublicEventPage') },
  { path: '/e/:slug/registration/:ref', ...page(() => import('@/features/public-event/PublicEventPage'), 'RegistrationStatusPage') },
  { path: '/verify/:code', ...page(() => import('@/features/public-event/CertificateVerifyPage'), 'CertificateVerifyPage') },
  {
    element: <RequireAuth />,
    children: [
      { path: '/select-org', element: <SelectOrgPage /> },
      { path: '/account', ...page(() => import('@/pages/AccountPage'), 'AccountPage') },
      // Full-width preview of the public page (outside the admin shell).
      { path: '/o/:orgSlug/events/:eventId/preview', ...page(() => import('@/features/public-page/PreviewPage'), 'PreviewPage') },
      {
        path: '/o/:orgSlug',
        element: <OrgLayout />,
        children: [
          { index: true, element: <Navigate to="dashboard" replace /> },
          { path: 'dashboard', ...page(() => import('@/pages/DashboardPage'), 'DashboardPage') },
          { path: 'events', ...page(() => import('@/features/events/EventsPage'), 'EventsPage') },
          { path: 'events/new', ...page(() => import('@/features/events/CreateEventPage'), 'CreateEventPage') },
          {
            path: 'events/:eventId',
            ...page(() => import('@/features/events/EventLayout'), 'EventLayout'),
            children: [
              { index: true, element: <Navigate to="overview" replace /> },
              { path: 'overview', ...page(() => import('@/features/events/EventOverviewPage'), 'EventOverviewPage') },
              { path: 'structure', ...page(() => import('@/features/events/EventStructurePage'), 'EventStructurePage') },
              { path: 'schedule', ...page(() => import('@/features/schedule/SchedulePage'), 'SchedulePage') },
              { path: 'tasks', ...page(() => import('@/features/tasks/TasksPage'), 'TasksPage') },
              { path: 'announcements', ...page(() => import('@/features/announcements/AnnouncementsPage'), 'AnnouncementsPage') },
              { path: 'forms', ...page(() => import('@/features/forms/FormsPage'), 'FormsPage') },
              { path: 'forms/:formId/builder', ...page(() => import('@/features/forms/builder/FormBuilderPage'), 'FormBuilderPage') },
              { path: 'responses', ...page(() => import('@/features/forms/ResponsesPage'), 'ResponsesPage') },
              { path: 'data', ...page(() => import('@/features/collections/CollectionsPage'), 'CollectionsPage') },
              { path: 'data/:collectionId', ...page(() => import('@/features/collections/CollectionTablePage'), 'CollectionTablePage') },
              { path: 'live', ...page(() => import('@/features/attendance/LivePage'), 'LivePage') },
              { path: 'check-in', ...page(() => import('@/features/qr/CheckInPage'), 'CheckInPage') },
              { path: 'attendance', ...page(() => import('@/features/attendance/AttendancePage'), 'AttendancePage') },
              { path: 'public-page', ...page(() => import('@/features/public-page/PublicPageEditor'), 'PublicPageEditor') },
              { path: 'certificates', ...page(() => import('@/features/certificates/CertificatesPage'), 'CertificatesPage') },
              { path: 'certificates/templates/:templateId', ...page(() => import('@/features/certificates/TemplateEditorPage'), 'TemplateEditorPage') },
              { path: 'analytics', ...page(() => import('@/features/analytics/AnalyticsPage'), 'AnalyticsPage') },
              { path: 'settings', ...page(() => import('@/features/events/EventSettingsPage'), 'EventSettingsPage') },
            ],
          },
          { path: 'members', ...page(() => import('@/pages/MembersPage'), 'MembersPage') },
          { path: 'roles', ...page(() => import('@/pages/RolesPage'), 'RolesPage') },
          { path: 'activity', ...page(() => import('@/pages/ActivityPage'), 'ActivityPage') },
          { path: 'settings', ...page(() => import('@/pages/OrgSettingsPage'), 'OrgSettingsPage') },
          { path: 'platform', ...page(() => import('@/pages/PlatformAdminPage'), 'PlatformAdminPage') },
        ],
      },
    ],
  },
  { path: '*', element: <NotFound /> },
]);
