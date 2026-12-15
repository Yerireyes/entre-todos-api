import { MEMBER_ROLES, PERIOD_TYPES } from '@entre-todos/domain';
import { z } from 'zod';
import { hexColorSchema, timezoneSchema } from './common.js';

export const createFamilySchema = z.object({
  name: z.string().trim().min(2).max(60),
  timezone: timezoneSchema,
  weekStartsOn: z.int().min(0).max(6).default(1),
  periodType: z.enum(PERIOD_TYPES).default('weekly'),
  targetPoints: z.int().min(0).max(10_000).nullable().default(null),
});
export type CreateFamilyInput = z.input<typeof createFamilySchema>;

export const updateFamilySettingsSchema = z.object({
  childLogsRequireApproval: z.boolean().optional(),
  adultsCanManageCatalog: z.boolean().optional(),
});

export const createMemberSchema = z.object({
  displayName: z.string().trim().min(1).max(40),
  role: z.enum(MEMBER_ROLES).default('adult'),
  capacityPercent: z.int().min(0).max(200).default(100),
  targetPoints: z.int().min(0).max(10_000).nullable().default(null),
  color: hexColorSchema.optional(),
});
export type CreateMemberInput = z.input<typeof createMemberSchema>;

export const updateMemberSchema = createMemberSchema.partial().extend({
  active: z.boolean().optional(),
});
export type UpdateMemberInput = z.input<typeof updateMemberSchema>;

/** PIN para registrar desde una tablet compartida (4 a 6 dígitos). */
export const setMemberPinSchema = z.object({
  pin: z.string().regex(/^\d{4,6}$/, 'El PIN debe tener de 4 a 6 dígitos'),
});

export const acceptInviteSchema = z.object({
  token: z.string().min(20),
});
