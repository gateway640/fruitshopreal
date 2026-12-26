import { MotionConfig } from "framer-motion";
import type { Metadata } from "next";
import { CustomerBottomNav } from "@/components/customer/CustomerBottomNav";
import { FloatingActions } from "@/components/customer/FloatingActions";
import { SwRegister } from "@/components/shared/SwRegister";
import { getPublicShopInfo } from "@/lib/queries/public-data";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  manifest: "/manifest-customer.webmanifest",
};

export default async function CustomerLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const shop = await getPublicShopInfo();

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-dvh bg-cream font-body text-berry-ink pb-24">
        <SwRegister />
        <div className="mx-auto max-w-md px-3 pt-4 sm:px-4">{children}</div>
        <FloatingActions
          googleReviewUrl={shop.google_review_url}
          whatsappPhone={shop.whatsapp_phone}
          instagramUrl={shop.instagram_url}
        />
        <CustomerBottomNav />
      </div>
    </MotionConfig>
  );
}
