import { NextResponse } from "next/server";
import { z } from "zod";
import {
  getAuthenticatedCustomerId,
  hasSupabaseAdminEnv,
  hashOpaqueToken,
} from "@/lib/auth/customer-session";
import {
  enrichCouponsUsage,
  normalizeCouponStatus,
  readSavedCouponTokensCookie,
  tryBindCouponToCustomerInDb,
  writeSavedCouponTokensCookie,
} from "@/lib/auth/saved-coupons-cookie";
import { extractQrToken } from "@/lib/offline/saved-coupons";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const claimSchema = z.object({
  token: z.string().min(4).max(300),
});

export async function POST(req: Request) {
  if (!hasSupabaseAdminEnv()) {
    return NextResponse.json(
      { error: "Supabase secret key not configured." },
      { status: 503 }
    );
  }

  const parsed = claimSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid coupon token." }, { status: 400 });
  }

  const token = extractQrToken(parsed.data.token);
  if (!token) {
    return NextResponse.json({ error: "Invalid coupon token." }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  const { data: coupon } = await admin
    .from("coupons")
    .select(
      "id, batch_id, token, label, discount_type, discount_value, min_bill_paise, max_discount_paise, status, expires_at, used_at"
    )
    .eq("token_hash", hashOpaqueToken(token))
    .maybeSingle();

  if (!coupon) {
    return NextResponse.json(
      {
        error:
          "This gift sticker has not synced from the shop tablet yet. Ask the counter to sync or apply it during billing.",
      },
      { status: 404 }
    );
  }

  const usageMap = await enrichCouponsUsage([coupon]);
  const usage = usageMap.get(coupon.id) ?? { max_uses: 1, used_count: coupon.status === "used" ? 1 : 0 };
  const baseStatus = normalizeCouponStatus(coupon.status, coupon.expires_at);
  const effStatus = baseStatus === "unused" && usage.used_count >= usage.max_uses ? "used" : baseStatus;
  if (effStatus !== "unused") {
    return NextResponse.json(
      {
        error:
          effStatus === "used"
            ? usage.max_uses > 1
              ? `All ${usage.max_uses} uses of this gift QR have been redeemed.`
              : "This one-time gift sticker has already been used."
            : effStatus === "expired"
              ? "This gift sticker has expired."
              : "This gift sticker has been cancelled.",
        status: effStatus,
      },
      { status: 409 }
    );
  }

  const customerId = await getAuthenticatedCustomerId();
  let linkedToAccount = false;

  if (customerId) {
    const bind = await tryBindCouponToCustomerInDb({
      couponId: coupon.id,
      customerId,
      maxUses: usage.max_uses,
    });
    if (bind.conflict) {
      return NextResponse.json(
        { error: "This one-time gift sticker has already been saved to another customer account." },
        { status: 409 }
      );
    }
    linkedToAccount = bind.ok;
  }

  // Always save validated token in cookie so even guest scans or shared QRs display on dashboard
  const existingTokens = await readSavedCouponTokensCookie();
  await writeSavedCouponTokensCookie([coupon.token, ...existingTokens]);

  return NextResponse.json({
    ok: true,
    linkedToAccount,
    coupon: {
      id: coupon.id,
      token: coupon.token,
      label: coupon.label,
      discount_type: coupon.discount_type,
      discount_value: Number(coupon.discount_value),
      min_bill_paise: Number(coupon.min_bill_paise),
      max_discount_paise: coupon.max_discount_paise != null ? Number(coupon.max_discount_paise) : null,
      status: effStatus,
      expires_at: coupon.expires_at,
      used_at: coupon.used_at,
      max_uses: usage.max_uses,
      used_count: usage.used_count,
      saved_at: new Date().toISOString(),
    },
  });
}

export async function DELETE(req: Request) {
  const rawToken = new URL(req.url).searchParams.get("token") ?? "";
  const token = extractQrToken(rawToken);
  if (!token) {
    return NextResponse.json({ error: "Missing token." }, { status: 400 });
  }
  const existingTokens = await readSavedCouponTokensCookie();
  await writeSavedCouponTokensCookie(existingTokens.filter((t) => t !== token));
  return NextResponse.json({ ok: true });
}
