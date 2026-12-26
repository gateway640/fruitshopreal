import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function requireAdminUser() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
    return { user: null, status: 503 as const, error: "Supabase environment variables not configured" };
  }
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) {
    return { user: null, status: 401 as const, error: "Admin sign-in required" };
  }
  const role = user.app_metadata?.role;
  if (role !== "admin") {
    return { user: null, status: 403 as const, error: "Forbidden: admin role required" };
  }
  return { user, status: 200 as const, error: null };
}
