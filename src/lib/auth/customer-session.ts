import "server-only";
import crypto from "node:crypto";
import { cookies } from "next/headers";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const CUSTOMER_SESSION_COOKIE = "fs_cust_session";
const SESSION_DAYS = 90;

export function hasSupabaseAdminEnv(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const secret = process.env.SUPABASE_SECRET_KEY?.trim();
  if (!url || !secret) return false;
  if (secret.includes("replace_me") || secret.includes("paste_your")) return false;
  return true;
}

export function hashPinScrypt(pin: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const pepper = process.env.CUSTOMER_SESSION_PEPPER ?? "";
  const derived = crypto.scryptSync(`${pin}:${pepper}`, salt, 32, { N: 16384, r: 8, p: 1 }).toString("hex");
  return `scrypt-v1:${salt}:${derived}`;
}

export function verifyPinScrypt(pin: string, stored: string): boolean {
  const parts = stored.split(":");
  if (parts.length !== 3 || parts[0] !== "scrypt-v1") return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const pepper = process.env.CUSTOMER_SESSION_PEPPER ?? "";
  const actualBuf = crypto.scryptSync(`${pin}:${pepper}`, salt, 32, { N: 16384, r: 8, p: 1 });
  const expectedBuf = Buffer.from(expectedHex, "hex");
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export function hashOpaqueToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function generateOpaqueToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString("hex");
}

export function generateSetupCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const buf = crypto.randomBytes(8);
  return Array.from(buf, (b) => alphabet[b % alphabet.length]!).join("");
}

export function generateReferralCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const buf = crypto.randomBytes(8);
  return Array.from(buf, (b) => alphabet[b % alphabet.length]!).join("");
}

export async function createCustomerSessionCookie(customerId: string, userAgent: string | null) {
  const admin = createSupabaseAdminClient();
  const rawToken = generateOpaqueToken(32);
  const tokenHash = hashOpaqueToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400000);

  const { error } = await admin.rpc("create_customer_session", {
    p_customer_id: customerId,
    p_token_hash: tokenHash,
    p_user_agent: userAgent,
    p_expires_at: expiresAt.toISOString(),
  });
  if (error) throw new Error(error.message);

  const cookieStore = await cookies();
  cookieStore.set(CUSTOMER_SESSION_COOKIE, rawToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

export async function clearCustomerSessionCookie() {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(CUSTOMER_SESSION_COOKIE)?.value;
  if (rawToken && hasSupabaseAdminEnv()) {
    const admin = createSupabaseAdminClient();
    await admin.rpc("revoke_customer_session", { p_token_hash: hashOpaqueToken(rawToken) });
  }
  cookieStore.delete(CUSTOMER_SESSION_COOKIE);
}

export async function getAuthenticatedCustomerId(): Promise<string | null> {
  if (!hasSupabaseAdminEnv()) return null;
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(CUSTOMER_SESSION_COOKIE)?.value;
  if (!rawToken) return null;

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.rpc("get_active_customer_session", {
    p_token_hash: hashOpaqueToken(rawToken),
  });
  if (error || !Array.isArray(data) || data.length === 0) return null;
  return (data[0] as { customer_id: string }).customer_id;
}

export async function checkRateLimit(bucketKey: string, maxHits: number, windowSeconds: number): Promise<boolean> {
  if (!hasSupabaseAdminEnv()) return true;
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.rpc("consume_rate_limit", {
    p_bucket_key: bucketKey,
    p_max_hits: maxHits,
    p_window_seconds: windowSeconds,
  });
  if (error) return true; // Fail open on transient RPC hiccup rather than bricking counter check-in
  return Boolean(data);
}

export function getRequestClientIp(req: Request): string {
  const xff = req.headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0]?.trim() || "unknown";
  return req.headers.get("x-real-ip") ?? "unknown";
}
