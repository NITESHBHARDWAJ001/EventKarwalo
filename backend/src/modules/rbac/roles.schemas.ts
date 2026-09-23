import { z } from 'zod';
import { PERMISSION_SCOPES } from '../permissions/permission-keys';

/** `resource.action`, matching the convention every seeded permission key already follows. */
export const permissionKeySchema = z.string().trim().regex(/^[a-z][a-zA-Z0-9]*\.[a-z][a-zA-Z0-9]*$/, 'Must look like "resource.action"');

export const createPermissionSchema = z.object({
  key: permissionKeySchema,
  description: z.string().trim().max(200).optional(),
});

export const roleGrantSchema = z.object({
  permissionKey: permissionKeySchema,
  scope: z.enum(PERMISSION_SCOPES),
});

export const roleInputSchema = z.object({
  name: z.string().trim().min(2).max(60),
  description: z.string().trim().max(200).optional().nullable(),
  grants: z.array(roleGrantSchema).min(1, 'Pick at least one permission').max(100),
});
export type RoleInput = z.infer<typeof roleInputSchema>;

export const updateRoleSchema = roleInputSchema.partial();
export type UpdateRoleInput = z.infer<typeof updateRoleSchema>;

export const assignRoleSchema = z.object({
  roleId: z.string().min(1),
  eventId: z.string().min(1).nullish(),
});

export const addMemberSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  roleId: z.string().min(1),
  eventId: z.string().min(1).nullish(),
});
