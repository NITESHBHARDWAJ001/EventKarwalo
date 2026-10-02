import { PERMISSIONS as P, ALL_PERMISSION_KEYS, type PermissionKey, type PermissionScope } from '../permissions/permission-keys';

export interface SystemRoleGrant {
  permission: PermissionKey;
  scope: PermissionScope;
}

export interface SystemRoleDefinition {
  key: string;
  name: string;
  description: string;
  grants: SystemRoleGrant[];
}

const grant = (keys: PermissionKey[], scope: PermissionScope): SystemRoleGrant[] =>
  keys.map((permission) => ({ permission, scope }));

/** Permissions no org-scoped role may ever grant — platform-wide actions, reserved for system roles. */
export const PLATFORM_ONLY: PermissionKey[] = [
  P.PLATFORM_MANAGE,
  P.ORGANIZATION_CREATE,
  P.ORGANIZATION_DELETE,
  P.FEATURE_FLAG_UPDATE,
];

const ORG_ADMIN_KEYS = ALL_PERMISSION_KEYS.filter((k) => !PLATFORM_ONLY.includes(k));

export const SYSTEM_ROLES: SystemRoleDefinition[] = [
  {
    key: 'super_admin',
    name: 'Super Admin',
    description: 'Platform-level control across all organizations.',
    grants: grant(ALL_PERMISSION_KEYS, 'GLOBAL'),
  },
  {
    key: 'org_admin',
    name: 'Organization Admin',
    description: 'Full control over their organization and its events.',
    grants: grant(ORG_ADMIN_KEYS, 'ORGANIZATION'),
  },
  {
    key: 'event_manager',
    name: 'Event Manager',
    description: 'Runs one or more events end to end.',
    grants: grant(
      [
        P.ORGANIZATION_VIEW, P.EVENT_VIEW, P.EVENT_UPDATE,
        P.PARTICIPANT_VIEW, P.PARTICIPANT_CREATE, P.PARTICIPANT_UPDATE, P.PARTICIPANT_EXPORT,
        P.REGISTRATION_VIEW, P.REGISTRATION_APPROVE, P.REGISTRATION_REJECT,
        P.FORM_VIEW, P.FORM_CREATE, P.FORM_UPDATE, P.FORM_PUBLISH,
        P.SUBMISSION_VIEW, P.SUBMISSION_UPDATE, P.SUBMISSION_EXPORT,
        P.TASK_VIEW, P.TASK_CREATE, P.TASK_ASSIGN, P.TASK_UPDATE, P.TASK_DELETE,
        P.SCHEDULE_VIEW, P.SCHEDULE_CREATE, P.SCHEDULE_UPDATE,
        P.QR_GENERATE, P.QR_SCAN, P.QR_REVOKE,
        P.ATTENDANCE_VIEW, P.ATTENDANCE_MANAGE,
        P.ANNOUNCEMENT_CREATE, P.ANNOUNCEMENT_UPDATE, P.ANNOUNCEMENT_PUBLISH,
        P.CERTIFICATE_GENERATE, P.CERTIFICATE_ISSUE,
        P.COLLECTION_VIEW, P.COLLECTION_CREATE, P.COLLECTION_UPDATE, P.COLLECTION_DELETE, P.COLLECTION_EXPORT,
        P.ANALYTICS_VIEW, P.JUDGING_MANAGE,
      ],
      'EVENT',
    ),
  },
  {
    key: 'volunteer',
    name: 'Volunteer',
    description: 'Helps on event day; sees only assigned work.',
    grants: [
      ...grant([P.TASK_VIEW, P.TASK_UPDATE], 'ASSIGNED_ONLY'),
      ...grant([P.ORGANIZATION_VIEW, P.EVENT_VIEW, P.SCHEDULE_VIEW, P.QR_SCAN, P.ATTENDANCE_VIEW], 'EVENT'),
    ],
  },
  {
    key: 'judge',
    name: 'Judge',
    description: 'Evaluates assigned sub-events.',
    grants: grant([P.ORGANIZATION_VIEW, P.EVENT_VIEW, P.SCHEDULE_VIEW, P.PARTICIPANT_VIEW, P.SUBMISSION_VIEW], 'SUB_EVENT'),
  },
  {
    key: 'speaker',
    name: 'Speaker',
    description: 'Presents at assigned sessions.',
    grants: grant([P.ORGANIZATION_VIEW, P.EVENT_VIEW, P.SCHEDULE_VIEW], 'SUB_EVENT'),
  },
  {
    key: 'participant',
    name: 'Participant',
    description: 'Attends the event.',
    grants: grant([P.ORGANIZATION_VIEW, P.EVENT_VIEW, P.SCHEDULE_VIEW], 'EVENT'),
  },
];

