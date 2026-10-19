import { Link, Navigate, createBrowserRouter, useLocation, useRouteError, Outlet, type RouteObject } from 'react-router-dom';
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

/** Shown instead of React Router's raw crash page if a screen throws. */
function RouteError() {
  const error = useRouteError();
  if (import.meta.env.DEV) console.error(error);
  return (
    <div className="grid min-h-screen place-items-center px-5">
      <EmptyState
        title="Something went wrong on this page"
        action={<div className="flex justify-center gap-4 text-sm font-medium">
          <button type="button" onClick={() => window.location.reload()} className="text-primary underline-offset-4 hover:underline">Reload</button>
          <Link to="/" className="text-primary underline-offset-4 hover:underline">Go home</Link>
        </div>}
      >
        We hit an unexpected problem. Reloading usually fixes it.
      </EmptyState>
    </div>
  );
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

const routes: RouteObject[] = [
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
      { path: '/vendors', ...page(() => import('@/features/vendors/VendorDirectoryPage'), 'VendorDirectoryPage') },
      { path: '/vendors/how-it-works', ...page(() => import('@/features/vendors/VendorHowItWorksPage'), 'VendorHowItWorksPage') },
      { path: '/vendors/join', ...page(() => import('@/features/vendors/VendorJoinPage'), 'VendorJoinPage') },
      { path: '/vendors/:slug', ...page(() => import('@/features/vendors/VendorProfilePage'), 'VendorProfilePage') },
      { path: '/organizations/:slug', ...page(() => import('@/features/marketing/OrganizationPages'), 'OrganizationProfilePage') },
      { path: '/about', ...page(() => import('@/features/marketing/MarketingPages'), 'AboutPage') },
      { path: '/faq', ...page(() => import('@/features/marketing/MarketingPages'), 'FaqPage') },
      { path: '/privacy', ...page(() => import('@/features/marketing/MarketingPages'), 'PrivacyPage') },
      { path: '/terms', ...page(() => import('@/features/marketing/MarketingPages'), 'TermsPage') },
    ],
  },
  { path: '/login', element: <LoginPage /> },
  { path: '/register', ...page(() => import('@/features/auth/RegisterPage'), 'RegisterPage') },
  // The page builder's live canvas: runs inside the builder's iframe and gets its data by message (no account needed here).
  { path: '/builder-frame', ...page(() => import('@/features/public-page/editor/BuilderFrame'), 'BuilderFrame') },
  // Public event microsite: no account, no dashboard shell.
  { path: '/e/:slug', ...page(() => import('@/features/public-event/PublicEventPage'), 'PublicEventPage') },
  { path: '/e/:slug/registration/:ref', ...page(() => import('@/features/portal/PortalPages'), 'GuestPortalPage') },
  { path: '/f/:code', ...page(() => import('@/features/public-form/PublicFormPage'), 'PublicFormPage') },
  { path: '/verify/:code', ...page(() => import('@/features/public-event/CertificateVerifyPage'), 'CertificateVerifyPage') },
  // The customer's own area (requests and quotes, bookings, messages, saved vendors). Needs a login and the marketplace to be on.
  {
    lazy: async () => ({ Component: (await import('@/features/customer/CustomerLayout')).CustomerLayout }),
    children: [
      { path: '/home', ...page(() => import('@/features/customer/CustomerHomePage'), 'CustomerHomePage') },
      { path: '/messages', ...page(() => import('@/features/chat/ChatPages'), 'CustomerMessagesPage') },
      { path: '/notifications', ...page(() => import('@/features/notifications/NotificationViews'), 'CustomerNotificationsPage') },
      { path: '/bookings', ...page(() => import('@/features/bookings/BookingPages'), 'CustomerBookingsPage') },
      { path: '/bookings/:id', ...page(() => import('@/features/bookings/BookingDetailPage'), 'BookingDetailPage') },
      { path: '/vendors/saved', ...page(() => import('@/features/vendors/SavedVendorsPage'), 'SavedVendorsPage') },
      { path: '/requests', ...page(() => import('@/features/requests/RequestPages'), 'MyRequestsPage') },
      { path: '/requests/new', ...page(() => import('@/features/requests/RequestPages'), 'NewRequestPage') },
      { path: '/requests/:id', ...page(() => import('@/features/requests/RequestPages'), 'RequestDetailPage') },
      { path: '/messages/:conversationId', ...page(() => import('@/features/chat/ChatPages'), 'CustomerMessagesPage') },
    ],
  },
  {
    element: <RequireAuth />,
    children: [
      { path: '/select-org', element: <SelectOrgPage /> },
      // The signed-in person's own area: what they registered for, their tasks and passes. No organization needed.
      {
        lazy: async () => ({ Component: (await import('@/features/portal/PortalPages')).MeLayout }),
        children: [
          { path: '/me', ...page(() => import('@/features/portal/PortalPages'), 'MyEventsPage') },
          { path: '/me/judging', ...page(() => import('@/features/judging/JudgePages'), 'JudgeHomePage') },
          { path: '/me/judging/:roundId', ...page(() => import('@/features/judging/JudgePages'), 'JudgeRoundPage') },
        ],
      },
      { path: '/me/events/:slug', ...page(() => import('@/features/portal/PortalPages'), 'MyEventPage') },
      // The vendor's own dashboard. No organization needed: a vendor is a profile, not a workspace.
      {
        path: '/vendor',
        ...page(() => import('@/features/vendors/dashboard/VendorLayout'), 'VendorLayout'),
        children: [
          { index: true, ...page(() => import('@/features/vendors/dashboard/VendorPages'), 'VendorOverviewPage') },
          { path: 'notifications', ...page(() => import('@/features/notifications/NotificationViews'), 'VendorNotificationsPage') },
          { path: 'bookings', ...page(() => import('@/features/bookings/BookingPages'), 'VendorBookingsPage') },
          { path: 'bookings/:id', ...page(() => import('@/features/bookings/BookingDetailPage'), 'BookingDetailPage') },
          { path: 'earnings', ...page(() => import('@/features/vendors/dashboard/VendorMoneyPages'), 'VendorEarningsPage') },
          { path: 'verification', ...page(() => import('@/features/vendors/dashboard/VendorKycPage'), 'VendorKycPage') },
          { path: 'availability', ...page(() => import('@/features/vendors/dashboard/VendorAvailabilityPage'), 'VendorAvailabilityPage') },
          { path: 'preview', ...page(() => import('@/features/vendors/dashboard/VendorPreviewPage'), 'VendorPreviewPage') },
          { path: 'reviews', ...page(() => import('@/features/reviews/ReviewViews'), 'VendorReviewsPage') },
          { path: 'leads', ...page(() => import('@/features/vendors/dashboard/LeadPages'), 'VendorLeadsPage') },
          { path: 'leads/:id', ...page(() => import('@/features/vendors/dashboard/LeadPages'), 'VendorLeadDetailPage') },
          { path: 'messages', ...page(() => import('@/features/chat/ChatPages'), 'VendorMessagesPage') },
          { path: 'messages/:conversationId', ...page(() => import('@/features/chat/ChatPages'), 'VendorMessagesPage') },
          { path: 'profile', ...page(() => import('@/features/vendors/dashboard/VendorPages'), 'VendorProfileEditPage') },
          { path: 'photos', ...page(() => import('@/features/vendors/dashboard/VendorPages'), 'VendorPhotosPage') },
          { path: 'packages', ...page(() => import('@/features/vendors/dashboard/VendorPages'), 'VendorPackagesPage') },
          { path: 'areas', ...page(() => import('@/features/vendors/dashboard/VendorPages'), 'VendorAreasPage') },
        ],
      },
      { path: '/account', ...page(() => import('@/pages/AccountPage'), 'AccountPage') },
      // Full-width preview of the public page (outside the admin shell).
      // The full-screen page builder (outside the admin shell, so it can use the whole window).
      { path: '/o/:orgSlug/events/:eventId/builder', ...page(() => import('@/features/public-page/editor/PageBuilder'), 'PageBuilder') },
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
              { path: 'teams', ...page(() => import('@/features/judging/TeamsPage'), 'TeamsPage') },
              { path: 'judging', ...page(() => import('@/features/judging/JudgingPage'), 'JudgingPage') },
              { path: 'portal', ...page(() => import('@/features/portal/PortalSettingsPage'), 'PortalSettingsPage') },
              { path: 'shifts', ...page(() => import('@/features/shifts/ShiftsPage'), 'ShiftsPage') },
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
          { path: 'marketplace', ...page(() => import('@/features/vendors/admin/MarketplaceAdminPage'), 'MarketplaceAdminPage') },
          { path: 'marketplace/vendors/:id/preview', ...page(() => import('@/features/vendors/admin/AdminVendorPreviewPage'), 'AdminVendorPreviewPage') },
          { path: 'platform', ...page(() => import('@/pages/PlatformAdminPage'), 'PlatformAdminPage') },
        ],
      },
    ],
  },
  { path: '*', element: <NotFound /> },
];

export const router = createBrowserRouter(routes.map((r) => ({ errorElement: <RouteError />, ...r })));
