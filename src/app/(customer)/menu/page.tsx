import { MenuBrowser } from "@/components/customer/MenuBrowser";
import { getCustomerPublicMenu } from "@/lib/queries/public-data";

export const dynamic = "force-dynamic";

export default async function CustomerMenuPage() {
  const menu = await getCustomerPublicMenu();
  return (
    <main className="flex flex-col gap-3 pb-4">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-3xl font-extrabold text-berry-ink">Fresh Menu</h1>
          <p className="text-xs font-bold text-grape">Order at the counter</p>
        </div>
      </header>
      <MenuBrowser categories={menu.categories} items={menu.items} />
    </main>
  );
}
