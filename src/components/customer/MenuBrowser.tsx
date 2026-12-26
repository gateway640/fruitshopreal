"use client";

import { useMemo, useState } from "react";
import { Search, X } from "lucide-react";
import { FRUIT_ORDER, FruitIcon } from "@/components/customer/FruitIllustrations";
import { formatInr } from "@/lib/domain/money";
import type { CustomerMenuItemDto } from "@/lib/queries/public-data";

interface MenuBrowserProps {
  categories: Array<{ id: string; name: string }>;
  items: CustomerMenuItemDto[];
}

export function MenuBrowser({ categories, items }: MenuBrowserProps) {
  const [selectedCat, setSelectedCat] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [activeItem, setActiveItem] = useState<CustomerMenuItemDto | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (selectedCat !== "all" && item.category_id !== selectedCat) return false;
      if (q && !item.name.toLowerCase().includes(q) && !(item.description ?? "").toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [items, selectedCat, search]);

  return (
    <div className="flex flex-col gap-3">
      <div className="sticky top-0 z-10 -mx-3 bg-cream/95 px-3 pt-2 pb-2 backdrop-blur sm:-mx-4 sm:px-4">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-grape" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search juices, shakes..."
            aria-label="Search menu"
            className="h-12 w-full rounded-2xl border-2 border-berry-ink/10 bg-white pr-3 pl-10 text-sm font-bold text-berry-ink shadow-sm focus:border-grape focus:outline-none"
          />
        </div>

        <div className="no-scrollbar mt-2.5 flex gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setSelectedCat("all")}
            className={[
              "min-h-[40px] shrink-0 rounded-full px-4 text-xs font-extrabold transition",
              selectedCat === "all" ? "bg-grape text-white" : "bg-white text-berry-ink ring-1 ring-berry-ink/10",
            ].join(" ")}
          >
            All
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCat(cat.id)}
              className={[
                "min-h-[40px] shrink-0 rounded-full px-4 text-xs font-extrabold transition",
                selectedCat === cat.id
                  ? "bg-grape text-white"
                  : "bg-white text-berry-ink ring-1 ring-berry-ink/10",
              ].join(" ")}
            >
              {cat.name}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="customer-card p-6 text-center text-sm font-bold text-berry-ink/65">
          No drinks match your search.
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          {filtered.map((item, idx) => {
            const fruit = FRUIT_ORDER[idx % FRUIT_ORDER.length]!;
            const soldOut = item.is_sold_out || item.label === "sold_out";
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveItem(item)}
                className={`customer-card overflow-hidden p-3 text-left transition active:scale-[0.98] ${soldOut ? "opacity-65" : ""}`}
              >
                <div className="relative flex h-24 items-center justify-center overflow-hidden rounded-2xl bg-cream-soft">
                  {item.label && (
                    <span
                      className={[
                        "absolute top-2 left-2 rounded-full px-2 py-0.5 text-[10px] font-extrabold capitalize",
                        item.label === "bestseller" ? "bg-mango text-berry-ink" : "",
                        item.label === "new" ? "bg-lime text-[#1F340B]" : "",
                        soldOut ? "bg-berry-ink text-white" : "",
                      ].join(" ")}
                    >
                      {soldOut ? "Sold out" : item.label}
                    </span>
                  )}
                  {item.photo_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={item.photo_url} alt={item.name} className="h-full w-full object-cover" />
                  ) : (
                    <FruitIcon kind={fruit} className="h-14 w-14" />
                  )}
                </div>
                <p className="mt-2.5 text-sm font-extrabold leading-tight text-berry-ink">
                  {item.name}
                </p>
                <p className="mt-0.5 font-display text-lg font-extrabold text-grape tabular-nums">
                  {formatInr(item.base_price_paise)}
                </p>
              </button>
            );
          })}
        </div>
      )}

      {/* View-only Item Detail Sheet */}
      {activeItem && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-berry-ink/50 p-3"
          role="dialog"
          aria-modal="true"
          aria-label={activeItem.name}
          onClick={() => setActiveItem(null)}
        >
          <div
            className="w-full max-w-md rounded-[28px] bg-white p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-extrabold text-grape">{activeItem.category_name}</p>
                <h2 className="font-display text-2xl font-extrabold text-berry-ink">
                  {activeItem.name}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setActiveItem(null)}
                className="flex h-12 w-12 items-center justify-center rounded-full bg-cream text-berry-ink"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {activeItem.description && (
              <p className="mt-2 text-sm font-semibold text-berry-ink/75">{activeItem.description}</p>
            )}

            {activeItem.sizes.length > 0 && (
              <div className="mt-4">
                <p className="text-xs font-extrabold uppercase text-berry-ink/60">Sizes</p>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {activeItem.sizes.map((s) => (
                    <span
                      key={s.id}
                      className="rounded-xl bg-cream-soft px-3 py-1.5 text-xs font-extrabold text-berry-ink tabular-nums"
                    >
                      {s.name} · {formatInr(s.price_paise)}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {activeItem.addons.length > 0 && (
              <div className="mt-4">
                <p className="text-xs font-extrabold uppercase text-berry-ink/60">Customizations</p>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {activeItem.addons.map((a) => (
                    <span
                      key={a.id}
                      className="rounded-xl border border-berry-ink/15 px-3 py-1.5 text-xs font-bold text-berry-ink"
                    >
                      {a.name}
                      {a.price_paise > 0 ? ` (+${formatInr(a.price_paise)})` : ""}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <p className="mt-4 rounded-2xl bg-cream px-3 py-2 text-center text-xs font-bold text-grape">
              Order directly at the counter — menu is for viewing.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
