import { NextResponse } from "next/server";
import { hasSupabaseAdminEnv, hashOpaqueToken } from "@/lib/auth/customer-session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get("token")?.trim();
  if (!token) return NextResponse.json({ error: "Missing coupon code." }, { status: 400 });
  if (!hasSupabaseAdminEnv()) {
    return NextResponse.json({ error: "Coupon verification requires live Supabase config." }, { status: 503 });
  }

  const admin = createSupabaseAdminClient();
  const { data } = await admin
    .from("coupons")
    .select("label, discount_type, discount_value, min_bill_paise, max_discount_paise, status, expires_at, used_at")
    .eq("token_hash", hashOpaqueToken(token))
    .maybeSingle();

  if (!data) {
    return NextResponse.json({ error: "Coupon not found." }, { status: 404 });
  }
  const effectiveStatus =
    data.status === "unused" && new Date(data.expires_at).getTime() < Date.now()
      ? "expired"
      : data.status;

  return NextResponse.json({ ...data, status: effectiveStatus });
}
