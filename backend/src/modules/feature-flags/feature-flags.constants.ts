export const FEATURE_FLAGS = [
  'registration_enabled',
  'qr_enabled',
  'attendance_enabled',
  'certificates_enabled',
  'feedback_enabled',
  'public_page_enabled',
  'announcements_enabled',
  'schedule_enabled',
  'forms_enabled',
  'teams_enabled',
  'tasks_enabled',
  'judging_enabled',
  'payments_enabled',
  'marketplace_enabled',
] as const;

export type FeatureFlagKey = (typeof FEATURE_FLAGS)[number];
export type FeatureFlags = Record<FeatureFlagKey, boolean>;

/** Platform defaults. Marketplace and payments are off for the MVP. */
export const DEFAULT_FEATURE_FLAGS: FeatureFlags = {
  registration_enabled: true,
  qr_enabled: true,
  attendance_enabled: true,
  certificates_enabled: true,
  feedback_enabled: true,
  public_page_enabled: true,
  announcements_enabled: true,
  schedule_enabled: true,
  forms_enabled: true,
  teams_enabled: true,
  tasks_enabled: true,
  judging_enabled: true,
  payments_enabled: false,
  marketplace_enabled: false,
};

/** Modules an organizer can switch on/off per event. Marketplace/payments are platform-controlled. */
export const EVENT_MODULE_FLAGS = [
  'registration_enabled',
  'forms_enabled',
  'teams_enabled',
  'tasks_enabled',
  'schedule_enabled',
  'qr_enabled',
  'attendance_enabled',
  'announcements_enabled',
  'certificates_enabled',
  'feedback_enabled',
  'judging_enabled',
  'public_page_enabled',
] as const satisfies readonly FeatureFlagKey[];
