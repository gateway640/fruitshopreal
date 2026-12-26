import { NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedCustomerId, hasSupabaseAdminEnv } from "@/lib/auth/customer-session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const seenSchema = z.object({
  eventId: z.string().uuid(),
});

export async function POST(req: Request) {
  if (!hasSupabaseAdminEnv()) {
    return NextResponse.json({ ok: true });
  }
  const customerId = await getAuthenticatedCustomerId();
  if (!customerId) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }

  const parsed = seenSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid eventId." }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  await admin
    .from("sticker_events")
    .update({ seen_by_customer: true })
    .eq("id", parsed.data.eventId)
    .eq("customer_id", customerId);

  return NextResponse.json({ ok: true });
}
