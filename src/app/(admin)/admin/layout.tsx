import type { Metadata } from "next";
import { NavRail } from "@/components/admin/NavRail";
import { PosProvider } from "@/components/admin/PosProvider";
import { SwRegister } from "@/components/shared/SwRegister";

export const metadata: Metadata = {
  title: "Fresh Juice Point POS — Admin Tablet",
  manifest: "/manifest-admin.webmanifest",
};

export default function AdminLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <PosProvider>
      <SwRegister />
      <div className="flex min-h-0 flex-1 bg-pos-bg font-pos text-pos-ink">
        <NavRail />
        <div className="flex min-w-0 flex-1 flex-col">{children}</div>
      </div>
    </PosProvider>
  );
}
