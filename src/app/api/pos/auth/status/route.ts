import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { hasSupabaseAdminEnv } from "@/lib/auth/customer-session";

function isLocalRequest(req: Request): boolean {
  const host = (req.headers.get("host") ?? "").toLowerCase();
  return host.startsWith("localhost") || host.startsWith("127.0.0.1") || host.startsWith("[::1]");
}

/**
 * Reports whether first-time owner account creation is available.
 * Only allows bootstrap when zero auth users exist AND running locally / non-production.
 */
export async function GET(req: Request) {
  if (!hasSupabaseAdminEnv()) {
    return NextResponse.json({ configured: false, needsSetup: false, canBootstrap: false });
  }
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.auth.admin.listUsers({ perPage: 5 });
  if (error) {
    return NextResponse.json({ configured: true, needsSetup: false, canBootstrap: false, error: error.message });
  }
  const hasAnyUser = (data?.users?.length ?? 0) > 0;
  const allowBootstrap = !hasAnyUser && (process.env.NODE_ENV !== "production" || isLocalRequest(req));
  return NextResponse.json({ configured: true, needsSetup: !hasAnyUser, canBootstrap: allowBootstrap });
}
