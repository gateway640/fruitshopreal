import { NextResponse } from "next/server";
import { checkRateLimit, getAuthenticatedCustomerId } from "@/lib/auth/customer-session";
import { generateUuidV7 } from "@/lib/offline/crypto-local";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function POST() {
  const customerId = await getAuthenticatedCustomerId();
  if (!customerId) {
    return NextResponse.json({ error: "Please join or sign in first." }, { status: 401 });
  }
  if (!(await checkRateLimit(`checkin:cust:${customerId}`, 6, 300))) {
    return NextResponse.json({ error: "You just checked in! Please wait a moment." }, { status: 429 });
  }

  const admin = createSupabaseAdminClient();
  const { data: settings } = await admin
    .from("shop_settings")
    .select("checkin_expiry_minutes")
    .eq("id", 1)
    .maybeSingle();

  const expiryMins = settings?.checkin_expiry_minutes ?? 120;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + expiryMins * 60000).toISOString();

  // Reuse an active waiting check-in to avoid spamming the counter queue
  const { data: existing } = await admin
    .from("check_ins")
    .select("id, status, checked_in_at, expires_at")
    .eq("customer_id", customerId)
    .eq("status", "waiting")
    .gt("expires_at", now.toISOString())
    .maybeSingle();

  if (existing) {
    return NextResponse.json({ ok: true, checkIn: existing, alreadyWaiting: true });
  }

  const checkIn = {
    id: generateUuidV7(),
    customer_id: customerId,
    source: "shop_qr",
    status: "waiting",
    checked_in_at: now.toISOString(),
    expires_at: expiresAt,
  };
  const { error } = await admin.from("check_ins").insert(checkIn);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true, checkIn, alreadyWaiting: false }, { status: 201 });
}
