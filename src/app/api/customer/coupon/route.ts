import { NextResponse } from "next/server";
import {
  getAuthenticatedCustomerId,
  hasSupabaseAdminEnv,
  hashOpaqueToken,
} from "@/lib/auth/customer-session";
import { normalizeCouponStatus } from "@/lib/auth/saved-coupons-cookie";
import { extractQrToken } from "@/lib/offline/saved-coupons";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function GET(req: Request) {
  const rawToken = new URL(req.url).searchParams.get("token") ?? "";
  const token = extractQrToken(rawToken);
  if (!token) {
    return NextResponse.json({ error: "Missing coupon code." }, { status: 400 });
  }
  if (!hasSupabaseAdminEnv()) {
    return NextResponse.json(
      { error: "Coupon verification requires live Supabase config." },
      { status: 503 }
    );
  }

  const admin = createSupabaseAdminClient();
  const { data } = await admin
    .from("coupons")
    .select(
      "id, token, label, discount_type, discount_value, min_bill_paise, max_discount_paise, status, expires_at, used_at"
    )
    .eq("token_hash", hashOpaqueToken(token))
    .maybeSingle();

  if (!data) {
    return NextResponse.json(
      {
        error:
          "This gift sticker has not synced from the shop tablet yet. Ask the counter to sync or scan it directly during billing.",
      },
      { status: 404 }
    );
  }

  const customerId = await getAuthenticatedCustomerId();
  let claimedByOther = false;
  let claimedByMe = false;

  if (customerId) {
    const { data: claimRow, error: claimErr } = await admin
      .from("coupons")
      .select("claimed_by_customer_id")
      .eq("id", data.id)
      .maybeSingle();
    if (!claimErr && claimRow) {
      const owner = (claimRow as { claimed_by_customer_id?: string | null }).claimed_by_customer_id;
      claimedByMe = owner === customerId;
      claimedByOther = Boolean(owner && owner !== customerId);
    }
  }

  return NextResponse.json({
    id: data.id,
    token: data.token,
    label: data.label,
    discount_type: data.discount_type,
    discount_value: Number(data.discount_value),
    min_bill_paise: Number(data.min_bill_paise),
    max_discount_paise: data.max_discount_paise != null ? Number(data.max_discount_paise) : null,
    status: normalizeCouponStatus(data.status, data.expires_at),
    expires_at: data.expires_at,
    used_at: data.used_at,
    claimed_by_me: claimedByMe,
    claimed_by_other: claimedByOther,
  });
}
