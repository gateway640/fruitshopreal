import { NextResponse } from "next/server";
import {
  checkRateLimit,
  createCustomerSessionCookie,
  getRequestClientIp,
  hasSupabaseAdminEnv,
  verifyPinScrypt,
} from "@/lib/auth/customer-session";
import { claimCookieCouponsForCustomer } from "@/lib/auth/saved-coupons-cookie";
import { generateUuidV7 } from "@/lib/offline/crypto-local";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { loginCustomerSchema } from "@/lib/validation";

export async function POST(req: Request) {
  if (!hasSupabaseAdminEnv()) {
    return NextResponse.json({ error: "Configure SUPABASE_SECRET_KEY in .env.local to sign in." }, { status: 503 });
  }

  const ip = getRequestClientIp(req);
  const parsed = loginCustomerSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  }
  const { phone, pin } = parsed.data;

  const allowed = await checkRateLimit(`login:${ip}:${phone}`, 10, 300);
  if (!allowed) {
    return NextResponse.json({ error: "Too many login attempts. Please wait a few minutes." }, { status: 429 });
  }

  const admin = createSupabaseAdminClient();
  const { data: customer } = await admin
    .from("customers")
    .select("id, has_web_login")
    .eq("phone", phone)
    .eq("status", "active")
    .maybeSingle();

  if (!customer) {
    return NextResponse.json({ error: "No account found for this number. Tap Join now first." }, { status: 401 });
  }
  if (!customer.has_web_login) {
    return NextResponse.json(
      {
        code: "ACCOUNT_EXISTS_NEEDS_SETUP_CODE",
        error: "Ask the counter for a one-time setup code to activate web login on your shop account.",
      },
      { status: 409 }
    );
  }

  const { data: credRows } = await admin.rpc("get_customer_credential", { p_customer_id: customer.id });
  const cred = Array.isArray(credRows) ? credRows[0] : null;

  // Phone-only accounts (no PIN configured) sign straight in.
  // Accounts that already have a PIN set still enforce PIN verification.
  if (cred) {
    if (cred.locked_until && new Date(cred.locked_until).getTime() > Date.now()) {
      const mins = Math.max(1, Math.ceil((new Date(cred.locked_until).getTime() - Date.now()) / 60000));
      return NextResponse.json(
        { error: `Account temporarily locked after 5 wrong tries. Try again in ${mins} min or ask the counter.` },
        { status: 423 }
      );
    }

    if (!pin) {
      return NextResponse.json(
        { code: "PIN_REQUIRED", error: "This account has a 4-digit PIN. Please enter it to sign in." },
        { status: 401 }
      );
    }

    if (!verifyPinScrypt(pin, cred.pin_hash)) {
      const { data: failRows } = await admin.rpc("record_customer_pin_failure", {
        p_customer_id: customer.id,
        p_max_attempts: 5,
        p_lock_minutes: 15,
      });
      const failed = Array.isArray(failRows) ? failRows[0] : null;
      const left = Math.max(0, 5 - (failed?.failed_attempts ?? 1));
      return NextResponse.json(
        {
          code: "PIN_REQUIRED",
          error:
            left > 0
              ? `Incorrect PIN. ${left} attempt${left === 1 ? "" : "s"} left.`
              : "Too many wrong PINs. Locked for 15 minutes.",
        },
        { status: 401 }
      );
    }

    await admin.rpc("reset_customer_pin_failures", { p_customer_id: customer.id });
  }

  await createCustomerSessionCookie(customer.id, req.headers.get("user-agent"));
  await claimCookieCouponsForCustomer(customer.id);

  // Auto-check-in on login (reusing any active waiting check-in) so the customer
  // appears immediately in the Billing ARRIVED queue on the owner's tablet.
  const now = new Date();
  const nowIso = now.toISOString();
  const { data: existingCheckIn } = await admin
    .from("check_ins")
    .select("id")
    .eq("customer_id", customer.id)
    .eq("status", "waiting")
    .gt("expires_at", nowIso)
    .limit(1)
    .maybeSingle();

  if (!existingCheckIn) {
    const { data: settings } = await admin
      .from("shop_settings")
      .select("checkin_expiry_minutes")
      .eq("id", 1)
      .maybeSingle();
    const expiryMins = settings?.checkin_expiry_minutes ?? 120;
    await admin.from("check_ins").insert({
      id: generateUuidV7(),
      customer_id: customer.id,
      source: "shop_qr",
      status: "waiting",
      checked_in_at: nowIso,
      expires_at: new Date(now.getTime() + expiryMins * 60000).toISOString(),
    });
  }

  return NextResponse.json({ ok: true });
}
