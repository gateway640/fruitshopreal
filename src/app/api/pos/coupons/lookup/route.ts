import { NextResponse } from "next/server";
import { requireAdminUser } from "@/lib/auth/admin-guard";
import { hashOpaqueToken } from "@/lib/auth/customer-session";
import { extractQrToken } from "@/lib/offline/saved-coupons";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function GET(req: Request) {
  const auth = await requireAdminUser();
  if (!auth.user) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const rawToken = new URL(req.url).searchParams.get("token") ?? "";
  const token = extractQrToken(rawToken);
  if (!token) {
    return NextResponse.json({ error: "Missing coupon token." }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("coupons")
    .select("*")
    .eq("token_hash", hashOpaqueToken(token))
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  if (!data) {
    return NextResponse.json({ error: "Coupon not found." }, { status: 404 });
  }

  return NextResponse.json({ coupon: data });
}
