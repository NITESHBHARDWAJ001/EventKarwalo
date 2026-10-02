/**
 * Canonical permission keys. Shared by backend (enforcement) and frontend (UI visibility only).
 * Format: `<resource>.<action>`
 */
export const PERMISSIONS = {
  // platform (super admin)
  PLATFORM_MANAGE: 'platform.manage',
  ORGANIZATION_VIEW: 'organization.view',
  ORGANIZATION_CREATE: 'organization.create',
  ORGANIZATION_UPDATE: 'organization.update',
  ORGANIZATION_DELETE: 'organization.delete',
  USER_VIEW: 'user.view',
  USER_CREATE: 'user.create',
  USER_UPDATE: 'user.update',
  USER_DELETE: 'user.delete',
  THEME_UPDATE: 'theme.update',
  FEATURE_FLAG_UPDATE: 'featureFlag.update',
  AUDIT_VIEW: 'audit.view',

  EVENT_VIEW: 'event.view',
  EVENT_CREATE: 'event.create',
  EVENT_UPDATE: 'event.update',
  EVENT_DELETE: 'event.delete',

  PARTICIPANT_VIEW: 'participant.view',
  PARTICIPANT_CREATE: 'participant.create',
  PARTICIPANT_UPDATE: 'participant.update',
  PARTICIPANT_DELETE: 'participant.delete',
  PARTICIPANT_EXPORT: 'participant.export',

  REGISTRATION_VIEW: 'registration.view',
  REGISTRATION_APPROVE: 'registration.approve',
  REGISTRATION_REJECT: 'registration.reject',

  FORM_VIEW: 'form.view',
  FORM_CREATE: 'form.create',
  FORM_UPDATE: 'form.update',
  FORM_DELETE: 'form.delete',
  FORM_PUBLISH: 'form.publish',

  SUBMISSION_VIEW: 'submission.view',
  SUBMISSION_UPDATE: 'submission.update',
  SUBMISSION_EXPORT: 'submission.export',

  TASK_VIEW: 'task.view',
  TASK_CREATE: 'task.create',
  TASK_ASSIGN: 'task.assign',
  TASK_UPDATE: 'task.update',
  TASK_DELETE: 'task.delete',

  SCHEDULE_VIEW: 'schedule.view',
  SCHEDULE_CREATE: 'schedule.create',
  SCHEDULE_UPDATE: 'schedule.update',

  QR_GENERATE: 'qr.generate',
  QR_SCAN: 'qr.scan',
  QR_REVOKE: 'qr.revoke',

  ATTENDANCE_VIEW: 'attendance.view',
  ATTENDANCE_MANAGE: 'attendance.manage',

  ANNOUNCEMENT_CREATE: 'announcement.create',
  ANNOUNCEMENT_UPDATE: 'announcement.update',
  ANNOUNCEMENT_PUBLISH: 'announcement.publish',

  CERTIFICATE_GENERATE: 'certificate.generate',
  CERTIFICATE_ISSUE: 'certificate.issue',

  COLLECTION_VIEW: 'collection.view',
  COLLECTION_CREATE: 'collection.create',
  COLLECTION_UPDATE: 'collection.update',
  COLLECTION_DELETE: 'collection.delete',
  COLLECTION_EXPORT: 'collection.export',

  ANALYTICS_VIEW: 'analytics.view',

  /** Teams, judging rounds, criteria, judges, results. (Judges score through their own assignment, not this key.) */
  JUDGING_MANAGE: 'judging.manage',

  ROLE_VIEW: 'role.view',
  ROLE_CREATE: 'role.create',
  ROLE_UPDATE: 'role.update',
  ROLE_DELETE: 'role.delete',

  PERMISSION_VIEW: 'permission.view',
} as const;

export type PermissionKey = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const ALL_PERMISSION_KEYS = Object.values(PERMISSIONS) as PermissionKey[];

export const PERMISSION_SCOPES = [
  'GLOBAL',
  'ORGANIZATION',
  'EVENT',
  'SUB_EVENT',
  'ASSIGNED_ONLY',
] as const;
export type PermissionScope = (typeof PERMISSION_SCOPES)[number];
