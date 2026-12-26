import { NextResponse } from "next/server";
import {
  clearCustomerSessionCookie,
  getAuthenticatedCustomerId,
  hashPinScrypt,
  verifyPinScrypt,
} from "@/lib/auth/customer-session";
import { generateUuidV7 } from "@/lib/offline/crypto-local";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { updateProfileSchema } from "@/lib/validation";

export async function PATCH(req: Request) {
  const customerId = await getAuthenticatedCustomerId();
  if (!customerId) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }

  const parsed = updateProfileSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  const updates: Record<string, unknown> = {};
  if (parsed.data.name !== undefined) updates.name = parsed.data.name;
  if (parsed.data.birthday !== undefined) updates.birthday = parsed.data.birthday || null;
  if (parsed.data.consentOffers !== undefined) {
    updates.consent_offers = parsed.data.consentOffers;
    updates.consent_updated_at = new Date().toISOString();
  }

  if (parsed.data.newPin) {
    if (!parsed.data.currentPin) {
      return NextResponse.json({ error: "Enter your current PIN to set a new PIN." }, { status: 400 });
    }
    const { data: credRows } = await admin.rpc("get_customer_credential", { p_customer_id: customerId });
    const cred = Array.isArray(credRows) ? credRows[0] : null;
    if (!cred || !verifyPinScrypt(parsed.data.currentPin, cred.pin_hash)) {
      return NextResponse.json({ error: "Current PIN is incorrect." }, { status: 401 });
    }
    await admin.rpc("upsert_customer_credential", {
      p_customer_id: customerId,
      p_pin_hash: hashPinScrypt(parsed.data.newPin),
      p_pin_algo: "scrypt-v1",
    });
  }

  if (Object.keys(updates).length > 0) {
    const { error } = await admin.from("customers").update(updates).eq("id", customerId);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE() {
  const customerId = await getAuthenticatedCustomerId();
  if (!customerId) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }

  const admin = createSupabaseAdminClient();
  // Anonymize PII while retaining tax/bill records as required by law.
  await admin
    .from("customers")
    .update({
      name: "Deleted Customer",
      phone: null,
      birthday: null,
      consent_offers: false,
      has_web_login: false,
      status: "deleted",
      deletion_requested_at: new Date().toISOString(),
    })
    .eq("id", customerId);
  await admin
    .from("check_ins")
    .update({ status: "dismissed", resolved_at: new Date().toISOString() })
    .eq("customer_id", customerId)
    .eq("status", "waiting");
  await admin.rpc("revoke_all_customer_sessions", { p_customer_id: customerId });
  await admin.from("audit_log").insert({
    id: generateUuidV7(),
    actor_type: "customer",
    actor_id: customerId,
    action: "customer.deletion_request",
    entity_type: "customer",
    entity_id: customerId,
    metadata: {},
  });
  await clearCustomerSessionCookie();
  return NextResponse.json({ ok: true });
}
