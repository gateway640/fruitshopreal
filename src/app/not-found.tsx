import Link from "next/link";
import { MangoIcon } from "@/components/customer/FruitIllustrations";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-cream px-4 py-12 text-center font-body text-berry-ink">
      <div className="customer-card flex w-full max-w-sm flex-col items-center p-7">
        <div className="flex h-16 w-16 items-center justify-center rounded-3xl bg-mango shadow-md">
          <MangoIcon className="h-11 w-11" />
        </div>
        <h1 className="mt-4 font-display text-3xl font-extrabold text-berry-ink">
          Page not found
        </h1>
        <p className="mt-1.5 text-sm font-semibold text-berry-ink/70">
          This link may have expired or moved.
        </p>
        <div className="mt-5 flex w-full flex-col gap-2.5">
          <Link
            href="/"
            className="btn-chunky btn-chunky-mango flex min-h-[48px] items-center justify-center rounded-2xl text-sm font-extrabold"
          >
            Go to Rewards Home
          </Link>
          <Link
            href="/menu"
            className="flex min-h-[44px] items-center justify-center rounded-2xl bg-cream text-sm font-extrabold text-grape ring-1 ring-berry-ink/10"
          >
            Browse Fresh Menu
          </Link>
        </div>
      </div>
    </main>
  );
}
