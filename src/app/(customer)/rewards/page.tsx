"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Gift } from "lucide-react";

interface RewardDto {
  id: string;
  title: string;
  conditions_text: string;
  status: "ready" | "used" | "expired" | "revoked";
  expires_at: string;
}

export default function CustomerRewardsPage() {
  const [auth, setAuth] = useState<boolean | null>(null);
  const [rewards, setRewards] = useState<RewardDto[]>([]);
  const [tab, setTab] = useState<"ready" | "used" | "expired">("ready");
  const [loadedAtMs, setLoadedAtMs] = useState(0);

  useEffect(() => {
    fetch("/api/customer/me", { cache: "no-store" })
      .then((r) => r.json())
      .then((json) => {
        setAuth(Boolean(json.authenticated));
        setRewards(json.rewards ?? []);
        setLoadedAtMs(Date.now());
      })
      .catch(() => setAuth(false));
  }, []);

  const filtered = rewards.filter((r) => {
    const expired = r.status === "ready" && loadedAtMs > 0 && new Date(r.expires_at).getTime() < loadedAtMs;
    if (tab === "ready") return r.status === "ready" && !expired;
    if (tab === "used") return r.status === "used";
    return r.status === "expired" || r.status === "revoked" || expired;
  });

  return (
    <main className="flex flex-col gap-4 pb-4">
      <header>
        <h1 className="font-display text-3xl font-extrabold text-berry-ink">Rewards Box</h1>
        <p className="text-xs font-bold text-grape">Show ready rewards at the counter to redeem</p>
      </header>

      {auth === false ? (
        <section className="customer-card p-6 text-center">
          <Gift className="mx-auto h-10 w-10 text-watermelon" />
          <h2 className="mt-2 font-display text-xl font-bold text-berry-ink">Sign in to view rewards</h2>
          <Link
            href="/join?mode=login"
            className="btn-chunky btn-chunky-mango mt-4 flex min-h-[48px] items-center justify-center rounded-2xl text-sm font-extrabold"
          >
            Join or Log in
          </Link>
        </section>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-white p-1.5 shadow-sm">
            {(["ready", "used", "expired"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={[
                  "min-h-[44px] rounded-xl text-xs font-extrabold capitalize",
                  tab === t ? "bg-mango text-berry-ink" : "text-berry-ink/60",
                ].join(" ")}
              >
                {t}
              </button>
            ))}
          </div>

          {filtered.length === 0 ? (
            <div className="customer-card p-6 text-center text-sm font-bold text-berry-ink/65">
              No {tab} rewards yet.
            </div>
          ) : (
            <ul className="flex flex-col gap-3">
              {filtered.map((rew) => (
                <li
                  key={rew.id}
                  className={`ticket-notch customer-card border-2 p-4 ${
                    tab === "ready" ? "border-mango" : "border-berry-ink/15 opacity-75"
                  }`}
                >
                  <span className="inline-block rounded-full bg-cream-soft px-2.5 py-0.5 text-[11px] font-extrabold capitalize text-grape">
                    {tab === "ready" ? "Ready to use" : rew.status}
                  </span>
                  <h2 className="mt-1 font-display text-xl font-extrabold text-berry-ink">
                    {rew.title}
                  </h2>
                  <p className="text-xs font-semibold text-berry-ink/75">{rew.conditions_text}</p>
                  <p className="mt-2 border-t border-dashed border-berry-ink/15 pt-2 text-[11px] font-bold text-berry-ink/60">
                    Valid until {new Date(rew.expires_at).toLocaleDateString("en-IN")} · One best offer per bill
                  </p>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </main>
  );
}
