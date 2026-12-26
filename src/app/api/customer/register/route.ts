import { NextResponse } from "next/server";
import {
  checkRateLimit,
  createCustomerSessionCookie,
  generateReferralCode,
  getRequestClientIp,
  hasSupabaseAdminEnv,
  hashPinScrypt,
} from "@/lib/auth/customer-session";
import { claimCookieCouponsForCustomer } from "@/lib/auth/saved-coupons-cookie";
import { buildRewardExpiryIso } from "@/lib/domain/loyalty";
import { generateUuidV7 } from "@/lib/offline/crypto-local";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { registerCustomerSchema } from "@/lib/validation";

export async function POST(req: Request) {
  if (!hasSupabaseAdminEnv()) {
    return NextResponse.json(
      { error: "Configure SUPABASE_SECRET_KEY in .env.local to enable live customer registration." },
      { status: 503 }
    );
  }

  const ip = getRequestClientIp(req);
  const allowed = await checkRateLimit(`register:ip:${ip}`, 10, 600);
  if (!allowed) {
    return NextResponse.json({ error: "Too many attempts. Please try again in a few minutes." }, { status: 429 });
  }

  const parsed = registerCustomerSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  }

  const { name, phone, pin, birthday, consentOffers, referralCode, referralChannel } = parsed.data;
  const admin = createSupabaseAdminClient();

  const { data: existing } = await admin
    .from("customers")
    .select("id, has_web_login, channel")
    .eq("phone", phone)
    .eq("status", "active")
    .maybeSingle();

  if (existing) {
    if (!existing.has_web_login) {
      return NextResponse.json(
        {
          code: "ACCOUNT_EXISTS_NEEDS_SETUP_CODE",
          error:
            "This mobile number already has a shop loyalty account. Please ask the counter for a one-time setup code to link it safely.",
        },
        { status: 409 }
      );
    }
    return NextResponse.json(
      { code: "PHONE_ALREADY_REGISTERED", error: "This number is already registered. Please log in with your mobile number." },
      { status: 409 }
    );
  }

  const customerId = generateUuidV7();
  const nowIso = new Date().toISOString();

  const { error: custErr } = await admin.from("customers").insert({
    id: customerId,
    name,
    phone,
    birthday: birthday || null,
    channel: "web",
    has_web_login: true,
    consent_offers: consentOffers,
    consent_updated_at: consentOffers ? nowIso : null,
    referral_code: generateReferralCode(),
    status: "active",
  });
  if (custErr) {
    return NextResponse.json({ error: custErr.message }, { status: 500 });
  }

  // PIN is optional for now (Name + Phone signup); hash & store only when supplied.
  if (pin) {
    const pinHash = hashPinScrypt(pin);
    const { error: credErr } = await admin.rpc("upsert_customer_credential", {
      p_customer_id: customerId,
      p_pin_hash: pinHash,
      p_pin_algo: "scrypt-v1",
    });
    if (credErr) {
      return NextResponse.json({ error: credErr.message }, { status: 500 });
    }
  }

  // Create welcome reward from editable offer_rules
  let welcomeReward: { title: string; conditions_text: string; expires_at: string } | null = null;
  const { data: welcomeRule } = await admin
    .from("offer_rules")
    .select("*")
    .eq("offer_type", "welcome")
    .eq("is_active", true)
    .limit(1)
    .maybeSingle();

  if (welcomeRule) {
    const expiresAt = buildRewardExpiryIso(welcomeRule.validity_days);
    const rew = {
      id: generateUuidV7(),
      customer_id: customerId,
      offer_rule_id: welcomeRule.id,
      source_type: "welcome",
      title: welcomeRule.name,
      conditions_text: welcomeRule.description ?? `Valid for ${welcomeRule.validity_days} days`,
      discount_type: welcomeRule.discount_type,
      discount_value: welcomeRule.discount_value,
      min_bill_paise: welcomeRule.min_bill_paise,
      max_discount_paise: welcomeRule.max_discount_paise,
      eligible_menu_item_ids: welcomeRule.eligible_menu_item_ids,
      status: "ready",
      expires_at: expiresAt,
    };
    await admin.from("rewards").insert(rew);
    welcomeReward = { title: rew.title, conditions_text: rew.conditions_text, expires_at: rew.expires_at };
  }

  // Link referral (no self-referral, one referrer per customer, NO reward unlocked until 1st paid bill!)
  if (referralCode) {
    const { data: referrer } = await admin
      .from("customers")
      .select("id")
      .eq("referral_code", referralCode.toUpperCase())
      .eq("status", "active")
      .maybeSingle();
    if (referrer && referrer.id !== customerId) {
      await admin.from("referrals").insert({
        id: generateUuidV7(),
        referrer_customer_id: referrer.id,
        referred_customer_id: customerId,
        channel: referralChannel === "scan" ? "scan" : "share",
        status: "joined",
      });
    }
  }

  // Auto-check-in new customer so their name appears immediately on the owner's tablet queue
  const { data: settings } = await admin
    .from("shop_settings")
    .select("checkin_expiry_minutes")
    .eq("id", 1)
    .maybeSingle();
  const expiryMins = settings?.checkin_expiry_minutes ?? 120;
  const checkInExpiresAt = new Date(Date.now() + expiryMins * 60000).toISOString();
  await admin.from("check_ins").insert({
    id: generateUuidV7(),
    customer_id: customerId,
    source: "shop_qr",
    status: "waiting",
    checked_in_at: nowIso,
    expires_at: checkInExpiresAt,
  });

  await createCustomerSessionCookie(customerId, req.headers.get("user-agent"));
  await claimCookieCouponsForCustomer(customerId);
  return NextResponse.json({ ok: true, customerId, welcomeReward }, { status: 201 });
}
