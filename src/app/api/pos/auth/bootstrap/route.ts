import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { hasSupabaseAdminEnv } from "@/lib/auth/customer-session";

const bootstrapSchema = z.object({
  email: z.string().trim().email("Enter a valid email"),
  password: z.string().min(8, "Password must be at least 8 characters").max(128),
});

function isLocalRequest(req: Request): boolean {
  const host = (req.headers.get("host") ?? "").toLowerCase();
  return host.startsWith("localhost") || host.startsWith("127.0.0.1") || host.startsWith("[::1]");
}

/**
 * One-time owner account bootstrap.
 * Permanently locks out with 403 once ANY Supabase Auth user exists.
 */
export async function POST(req: Request) {
  if (!hasSupabaseAdminEnv()) {
    return NextResponse.json({ error: "Supabase secret key missing in .env.local." }, { status: 503 });
  }
  if (process.env.NODE_ENV === "production" && !isLocalRequest(req)) {
    return NextResponse.json(
      { error: "Owner bootstrap is disabled in production. Create the admin user in Supabase Dashboard." },
      { status: 403 }
    );
  }

  const parsed = bootstrapSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  const { data: existing, error: listErr } = await admin.auth.admin.listUsers({ perPage: 1 });
  if (listErr) {
    return NextResponse.json({ error: listErr.message }, { status: 500 });
  }
  if ((existing?.users?.length ?? 0) > 0) {
    return NextResponse.json(
      { error: "Owner account already exists. Sign in with your email and password." },
      { status: 403 }
    );
  }

  const { data: created, error: createErr } = await admin.auth.admin.createUser({
    email: parsed.data.email,
    password: parsed.data.password,
    email_confirm: true,
    app_metadata: { role: "admin" },
  });
  if (createErr || !created.user) {
    return NextResponse.json({ error: createErr?.message ?? "Failed to create owner user." }, { status: 500 });
  }

  return NextResponse.json({ ok: true, userId: created.user.id, email: created.user.email }, { status: 201 });
}
