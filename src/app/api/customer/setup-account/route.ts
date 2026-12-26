import { NextResponse } from "next/server";
import {
  checkRateLimit,
  createCustomerSessionCookie,
  getRequestClientIp,
  hasSupabaseAdminEnv,
  hashOpaqueToken,
  hashPinScrypt,
} from "@/lib/auth/customer-session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { setupAccountSchema } from "@/lib/validation";

export async function POST(req: Request) {
  if (!hasSupabaseAdminEnv()) {
    return NextResponse.json({ error: "Supabase secret key not configured." }, { status: 503 });
  }
  const ip = getRequestClientIp(req);
  if (!(await checkRateLimit(`setup:${ip}`, 8, 600))) {
    return NextResponse.json({ error: "Too many attempts. Try again shortly." }, { status: 429 });
  }

  const parsed = setupAccountSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  const { data: customer } = await admin
    .from("customers")
    .select("id")
    .eq("phone", parsed.data.phone)
    .eq("status", "active")
    .maybeSingle();

  if (!customer) {
    return NextResponse.json({ error: "Invalid mobile number or setup code." }, { status: 400 });
  }

  const codeHash = hashOpaqueToken(parsed.data.setupCode.toUpperCase());
  const { data: consumed } = await admin.rpc("consume_setup_code", {
    p_customer_id: customer.id,
    p_code_hash: codeHash,
  });
  if (!consumed) {
    return NextResponse.json({ error: "Setup code is invalid or expired. Ask the counter for a new code." }, { status: 400 });
  }

  await admin.rpc("upsert_customer_credential", {
    p_customer_id: customer.id,
    p_pin_hash: hashPinScrypt(parsed.data.newPin),
    p_pin_algo: "scrypt-v1",
  });
  await admin
    .from("customers")
    .update({
      has_web_login: true,
      ...(parsed.data.consentOffers !== undefined
        ? { consent_offers: parsed.data.consentOffers, consent_updated_at: new Date().toISOString() }
        : {}),
    })
    .eq("id", customer.id);

  await createCustomerSessionCookie(customer.id, req.headers.get("user-agent"));
  return NextResponse.json({ ok: true });
}
