import { NextResponse } from "next/server";
import { hasSupabaseAdminEnv } from "@/lib/auth/customer-session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

function isLocalRequest(req: Request): boolean {
  const host = (req.headers.get("host") ?? "").toLowerCase();
  return host.startsWith("localhost") || host.startsWith("127.0.0.1") || host.startsWith("[::1]");
}

/**
 * Reports first-time setup state AND the current browser's server-verified
 * Supabase Auth session & admin role so `/admin/login` can diagnose 401 vs 403 cleanly.
 */
export async function GET(req: Request) {
  const hasPublicEnv = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  );
  let sessionAuthenticated = false;
  let sessionEmail: string | null = null;
  let sessionIsAdmin = false;

  if (hasPublicEnv) {
    try {
      const supabase = await createSupabaseServerClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user) {
        sessionAuthenticated = true;
        sessionEmail = user.email ?? null;
        sessionIsAdmin = user.app_metadata?.role === "admin";
      }
    } catch {
      // ignore transient cookie/auth read error
    }
  }

  if (!hasSupabaseAdminEnv()) {
    return NextResponse.json({
      configured: false,
      needsSetup: false,
      canBootstrap: false,
      session: {
        authenticated: sessionAuthenticated,
        email: sessionEmail,
        isAdmin: sessionIsAdmin,
      },
    });
  }

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.auth.admin.listUsers({ perPage: 5 });
  if (error) {
    return NextResponse.json({
      configured: true,
      needsSetup: false,
      canBootstrap: false,
      error: error.message,
      session: {
        authenticated: sessionAuthenticated,
        email: sessionEmail,
        isAdmin: sessionIsAdmin,
      },
    });
  }

  const hasAnyUser = (data?.users?.length ?? 0) > 0;
  const allowBootstrap = !hasAnyUser && (process.env.NODE_ENV !== "production" || isLocalRequest(req));
  return NextResponse.json({
    configured: true,
    needsSetup: !hasAnyUser,
    canBootstrap: allowBootstrap,
    session: {
      authenticated: sessionAuthenticated,
      email: sessionEmail,
      isAdmin: sessionIsAdmin,
    },
  });
}
