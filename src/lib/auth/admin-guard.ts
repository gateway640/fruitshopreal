import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type AdminGuardCode =
  | "CONFIG_MISSING"
  | "UNAUTHENTICATED"
  | "FORBIDDEN_NOT_ADMIN"
  | null;

export async function requireAdminUser() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
    return {
      user: null,
      status: 503 as const,
      code: "CONFIG_MISSING" as AdminGuardCode,
      email: null as string | null,
      error: "Supabase environment variables not configured",
    };
  }
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) {
    return {
      user: null,
      status: 401 as const,
      code: "UNAUTHENTICATED" as AdminGuardCode,
      email: null as string | null,
      error: "Admin sign-in required",
    };
  }
  const role = user.app_metadata?.role;
  if (role !== "admin") {
    return {
      user: null,
      status: 403 as const,
      code: "FORBIDDEN_NOT_ADMIN" as AdminGuardCode,
      email: user.email ?? null,
      error: `Signed in as ${user.email ?? "this user"}, but admin role (app_metadata.role = 'admin') is not set.`,
    };
  }
  return {
    user,
    status: 200 as const,
    code: null as AdminGuardCode,
    email: user.email ?? null,
    error: null,
  };
}
