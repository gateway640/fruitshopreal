import { z } from "zod";

export const indianPhoneSchema = z
  .string()
  .trim()
  .regex(/^[6-9]\d{9}$/, "Enter a valid 10-digit Indian mobile number");

export const pin4Schema = z
  .string()
  .trim()
  .regex(/^\d{4}$/, "PIN must be exactly 4 digits");

export const optionalDateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD")
  .optional()
  .nullable()
  .or(z.literal(""));

export const registerCustomerSchema = z.object({
  name: z.string().trim().min(1, "Enter your name").max(100),
  phone: indianPhoneSchema,
  pin: pin4Schema.optional().nullable().or(z.literal("")),
  birthday: optionalDateSchema,
  consentOffers: z.boolean().default(false),
  referralCode: z.string().trim().max(32).optional().nullable(),
  referralChannel: z.enum(["scan", "share"]).optional().nullable(),
});

export const loginCustomerSchema = z.object({
  phone: indianPhoneSchema,
  pin: pin4Schema.optional().nullable().or(z.literal("")),
});

export const setupAccountSchema = z.object({
  phone: indianPhoneSchema,
  setupCode: z.string().trim().min(6, "Enter the setup code").max(24),
  newPin: pin4Schema,
  consentOffers: z.boolean().optional(),
});

export const updateProfileSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  birthday: optionalDateSchema,
  consentOffers: z.boolean().optional(),
  currentPin: pin4Schema.optional(),
  newPin: pin4Schema.optional(),
});

export const syncEventSchema = z.object({
  id: z.string().uuid(),
  device_id: z.string().min(1).max(64),
  client_seq: z.number().int().positive(),
  idempotency_key: z.string().min(1).max(160),
  entity_type: z.string().min(1).max(64),
  operation: z.string().min(1).max(32),
  payload: z.record(z.string(), z.unknown()),
  created_at: z.string(),
});

export const syncPushBatchSchema = z.object({
  events: z.array(syncEventSchema).min(1).max(100),
});
