import { NextResponse } from "next/server";
import { requireAdminUser } from "@/lib/auth/admin-guard";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function GET(req: Request) {
  const auth = await requireAdminUser();
  if (!auth.user) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const sinceRaw = new URL(req.url).searchParams.get("since");
  const since = sinceRaw
    ? new Date(Math.max(0, new Date(sinceRaw).getTime() - 2000)).toISOString()
    : null;

  const admin = createSupabaseAdminClient();
  const serverTime = new Date().toISOString();

  let custQ = admin.from("customers").select("*").order("updated_at", { ascending: true }).limit(500);
  let refQ = admin.from("referrals").select("*").limit(500);
  let rewQ = admin.from("rewards").select("*").limit(500);

  if (since) {
    custQ = custQ.gte("updated_at", since);
    rewQ = rewQ.gte("updated_at", since);
    refQ = refQ.gte("created_at", since);
  }

  const [customersRes, checkInsRes, referralsRes, rewardsRes] = await Promise.all([
    custQ,
    admin
      .from("check_ins")
      .select("*")
      .eq("status", "waiting")
      .gt("expires_at", serverTime)
      .order("checked_in_at", { ascending: false })
      .limit(100),
    refQ,
    rewQ,
  ]);

  const customerMap = new Map<string, Record<string, unknown>>();
  for (const c of customersRes.data ?? []) {
    customerMap.set(c.id, c);
  }

  const waitingChecks = checkInsRes.data ?? [];
  const missingCustIds = [
    ...new Set(waitingChecks.map((ci) => ci.customer_id).filter((id) => !customerMap.has(id))),
  ];
  if (missingCustIds.length > 0) {
    const { data: extraCusts } = await admin
      .from("customers")
      .select("*")
      .in("id", missingCustIds);
    for (const c of extraCusts ?? []) {
      customerMap.set(c.id, c);
    }
  }

  const finalCustomers = [...customerMap.values()];
  const finalCheckIns = waitingChecks.filter((ci) => {
    const cust = customerMap.get(ci.customer_id) as { status?: string } | undefined;
    return cust?.status === "active";
  });

  return NextResponse.json({
    serverTime,
    customers: finalCustomers,
    check_ins: finalCheckIns,
    referrals: referralsRes.data ?? [],
    rewards: rewardsRes.data ?? [],
  });
}
