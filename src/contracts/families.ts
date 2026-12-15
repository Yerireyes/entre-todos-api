import { MEMBER_ROLES, PERIOD_TYPES } from '../domain/index.js';
import { z } from 'zod';
import { hexColorSchema, idSchema, timezoneSchema } from './common.js';

/*
 * Los esquemas con `.meta({ id })` se publican con ese nombre en `components.schemas` de
 * openapi.json, y los clientes los usan como `components['schemas']['Family']`. Un nombre se
 * usa solo para entrada o solo para salida: con valores por defecto, las dos formas difieren.
 */

export const createFamilySchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'El nombre debe tener al menos 2 caracteres')
      .max(60, 'El nombre no puede pasar de 60 caracteres'),
    /** Zona horaria IANA. El navegador la da con `Intl.DateTimeFormat().resolvedOptions().timeZone`. */
    timezone: timezoneSchema,
    /** Día en que empieza la semana: 0 = domingo, 1 = lunes… */
    weekStartsOn: z.int().min(0).max(6).default(1),
    periodType: z.enum(PERIOD_TYPES).default('weekly'),
    /** Meta de puntos de toda la familia por periodo. `null` = sin meta todavía. */
    targetPoints: z.int().min(0).max(10_000).nullable().default(null),
  })
  .meta({ id: 'CreateFamilyBody' });
export type CreateFamilyInput = z.input<typeof createFamilySchema>;
export type CreateFamilyBody = z.output<typeof createFamilySchema>;

export const familySettingsSchema = z
  .object({
    /** Las tareas que registra un niño quedan pendientes hasta que un adulto las apruebe. */
    childLogsRequireApproval: z.boolean(),
    /** Los adultos (no solo los admins) pueden crear tareas y editar sus pesos. */
    adultsCanManageCatalog: z.boolean(),
  })
  .meta({ id: 'FamilySettings' });

export const familyMemberSchema = z
  .object({
    id: idSchema,
    displayName: z.string(),
    role: z.enum(MEMBER_ROLES),
    /** Capacidad relativa (100 = adulto): reparte la meta familiar. */
    capacityPercent: z.int(),
    /** Meta fija por periodo. `null` = recibe su parte de la meta familiar. */
    targetPoints: z.int().nullable(),
    color: z.string().nullable(),
    avatarUrl: z.string().nullable(),
    /** `false` = miembro sin cuenta (p. ej. un niño); puede reclamarla con una invitación. */
    hasAccount: z.boolean(),
    /** Es el miembro del usuario de la sesión. */
    isMe: z.boolean(),
    active: z.boolean(),
  })
  .meta({ id: 'FamilyMember' });
export type FamilyMember = z.infer<typeof familyMemberSchema>;

export const familySchema = z
  .object({
    id: idSchema,
    name: z.string(),
    timezone: z.string(),
    weekStartsOn: z.int(),
    periodType: z.enum(PERIOD_TYPES),
    targetPoints: z.int().nullable(),
    settings: familySettingsSchema,
    createdAt: z.iso.datetime(),
    /** Primero los admins, después adultos y niños; dentro de cada rol, por antigüedad. */
    members: z.array(familyMemberSchema),
  })
  .meta({ id: 'Family' });
export type Family = z.infer<typeof familySchema>;

export const familySummarySchema = z
  .object({
    id: idSchema,
    name: z.string(),
    /** Miembro del usuario de la sesión en esta familia. */
    myMemberId: idSchema,
    myRole: z.enum(MEMBER_ROLES),
  })
  .meta({ id: 'FamilySummary' });
export type FamilySummary = z.infer<typeof familySummarySchema>;

/** Familias del usuario, de la más antigua a la más reciente. Vacía si aún no tiene ninguna. */
export const myFamiliesResponseSchema = z.array(familySummarySchema);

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
