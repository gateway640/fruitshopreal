import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminUser } from "@/lib/auth/admin-guard";
import { generateSetupCode, hashOpaqueToken, hashPinScrypt } from "@/lib/auth/customer-session";
import { generateUuidV7 } from "@/lib/offline/crypto-local";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const resetSchema = z.object({ customerId: z.string().uuid(), newPin: z.string().regex(/^\d{4}$/) });
const setupSchema = z.object({ customerId: z.string().uuid(), action: z.literal("setup_code") });

export async function POST(req: Request) {
  const auth = await requireAdminUser();
  if (!auth.user) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const body = await req.json().catch(() => null);
  const admin = createSupabaseAdminClient();

  if (body?.action === "setup_code") {
    const parsed = setupSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    const code = generateSetupCode();
    const expiresAt = new Date(Date.now() + 24 * 3600000).toISOString();
    await admin.rpc("create_setup_code", {
      p_customer_id: parsed.data.customerId,
      p_code_hash: hashOpaqueToken(code),
      p_expires_at: expiresAt,
    });
    await admin.from("audit_log").insert({
      id: generateUuidV7(),
      actor_type: "admin",
      actor_id: auth.user.id,
      action: "customer.setup_code_issued",
      entity_type: "customer",
      entity_id: parsed.data.customerId,
      metadata: { expires_at: expiresAt },
    });
    return NextResponse.json({ ok: true, setupCode: code, expiresAt });
  }

  const parsed = resetSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Provide valid customerId and 4-digit PIN." }, { status: 400 });
  await admin.rpc("upsert_customer_credential", {
    p_customer_id: parsed.data.customerId,
    p_pin_hash: hashPinScrypt(parsed.data.newPin),
    p_pin_algo: "scrypt-v1",
  });
  await admin.from("customers").update({ has_web_login: true }).eq("id", parsed.data.customerId);
  await admin.rpc("revoke_all_customer_sessions", { p_customer_id: parsed.data.customerId });
  await admin.from("audit_log").insert({
    id: generateUuidV7(),
    actor_type: "admin",
    actor_id: auth.user.id,
    action: "customer.pin_reset",
    entity_type: "customer",
    entity_id: parsed.data.customerId,
    metadata: {},
  });
  return NextResponse.json({ ok: true });
}
