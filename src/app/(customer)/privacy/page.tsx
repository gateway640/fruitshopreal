import Link from "next/link";
import { getPublicShopInfo } from "@/lib/queries/public-data";

export const dynamic = "force-dynamic";

export default async function PrivacyPage() {
  const shop = await getPublicShopInfo();
  return (
    <main className="customer-card flex flex-col gap-3 p-5">
      <h1 className="font-display text-2xl font-extrabold text-berry-ink">Privacy Notice</h1>
      <p className="text-sm font-semibold leading-relaxed text-berry-ink/80">
        {shop.privacy_notice_md}
      </p>
      <p className="text-xs font-bold text-grape">
        Offer messages are always opt-in. Turn them off anytime inside Profile or reply STOP on WhatsApp.
      </p>
      <Link
        href="/"
        className="btn-chunky btn-chunky-mango mt-2 flex min-h-[48px] items-center justify-center rounded-2xl text-sm font-extrabold"
      >
        Back home
      </Link>
    </main>
  );
}
