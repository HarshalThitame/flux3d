"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  ArrowUpDown,
  Heart,
  Search,
  Package,
} from "lucide-react";
import ProductCard from "./ProductCard";
import type { ShopCategoryShelf } from "@/lib/shop/home-shelves";

export default function ShopCategoryShelves({
  shelves,
}: {
  shelves: ShopCategoryShelf[];
}) {
  const [category, setCategory] = useState("");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("");
  const [limit, setLimit] = useState(12);
  const active = shelves.find((s) => s.id === category);
  // Interleave the ranked shelves so the first row represents the range.
  const selection = active
    ? active.products
    : shelves
        .flatMap((s) => s.products.map((product, rank) => ({ product, rank })))
        .sort(
          (a, b) =>
            Number(b.product.in_stock) - Number(a.product.in_stock) ||
            a.rank - b.rank,
        )
        .map((row) => row.product);
  const terms = query.toLowerCase().trim().split(/\s+/);
  const products = selection.filter((p) => {
    const text = [p.name, p.category_name, ...p.categories.map((c) => c.name)]
      .join(" ")
      .toLowerCase();
    return terms.every((term) => text.includes(term));
  });
  if (sort)
    products.sort((a, b) =>
      sort === "new"
        ? Date.parse(b.created_at || "1970") -
          Date.parse(a.created_at || "1970")
        : (a.display_price - b.display_price) * (sort === "low" ? 1 : -1),
    );
  return (
    <section id="shop-products" aria-labelledby="shop-products-heading">
      <div className="store-tools">
        <h2 id="shop-products-heading">
          Collection <sup aria-live="polite">({products.length})</sup>
        </h2>
        <label>
          <Search size={18} />
          <input
            type="search"
            aria-label="Search products"
            placeholder="Search products"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setLimit(12);
            }}
          />
        </label>
        <label>
          <ArrowUpDown size={16} />
          <select
            aria-label="Sort products"
            value={sort}
            onChange={(e) => {
              setSort(e.target.value);
              setLimit(12);
            }}
          >
            <option value="">Featured</option>
            <option value="new">Newest</option>
            <option value="low">Price ↑</option>
            <option value="high">Price ↓</option>
          </select>
        </label>
        <Link aria-label="Wishlist" title="Wishlist" href="/3d-shop/wishlist">
          <Heart size={19} />
        </Link>
        <Link aria-label="My orders" title="My orders" href="/3d-shop/orders">
          <Package size={19} />
        </Link>
      </div>
      <nav aria-label="Shop categories" className="store-tabs">
        {[{ id: "", name: "All products" }, ...shelves].map((s) => (
          <button
            key={s.id}
            type="button"
            aria-pressed={category === s.id}
            onClick={() => {
              setCategory(s.id);
              setLimit(12);
            }}
          >
            {s.name}
          </button>
        ))}
      </nav>
      {active?.category && (
        <div className="store-sub">
          <Link href={active.href}>
            Explore {active.name} <ArrowUpRight size={15} />
          </Link>
          {active.children.map((c) => (
            <Link key={c.id} href={`/3d-shop/category/${c.slug}`}>
              {c.name}
            </Link>
          ))}
        </div>
      )}
      <div className="store-grid">
        {products.slice(0, limit).map((product, index) => (
          <ProductCard
            key={product.id}
            product={product}
            index={index}
            displayMode="home-shelf"
          />
        ))}
      </div>
      {!products.length && (
        <div className="py-12 text-center">
          <h3 className="text-2xl">
            {shelves.length
              ? "No matching products"
              : "New products are on the way"}
          </h3>
          {shelves.length > 0 && (
            <button
              className="mt-4 underline"
              onClick={() => {
                setQuery("");
                setCategory("");
              }}
            >
              Clear filters
            </button>
          )}
        </div>
      )}
      {limit < products.length && (
        <div className="mt-10 text-center">
          <button className="store-button" onClick={() => setLimit(limit + 12)}>
            Show more ({products.length - limit} left)
          </button>
        </div>
      )}
    </section>
  );
}
