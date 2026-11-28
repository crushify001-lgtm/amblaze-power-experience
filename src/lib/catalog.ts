import { queryOptions } from "@tanstack/react-query";
import type { Json, Tables } from "@/integrations/supabase/types";
import { supabase } from "@/integrations/supabase/client";

export type CatalogProduct = Tables<"products"> & {
  product_images: Tables<"product_images">[];
};

export type CatalogSettings = Record<string, Json>;

async function fetchProducts(): Promise<CatalogProduct[]> {
  const { data, error } = await supabase
    .from("products")
    .select("*, product_images(*)")
    .eq("is_active", true)
    .order("sort_order", { ascending: true });

  if (error) throw error;

  return (data ?? []).map((product) => ({
    ...product,
    product_images: [...(product.product_images ?? [])].sort(
      (left, right) => left.sort_order - right.sort_order,
    ),
  }));
}

async function fetchPublicSettings(): Promise<CatalogSettings> {
  const { data, error } = await supabase
    .from("site_settings")
    .select("setting_key, value")
    .eq("is_public", true);

  if (error) throw error;

  return Object.fromEntries((data ?? []).map((setting) => [setting.setting_key, setting.value]));
}

export const productsQueryOptions = queryOptions({
  queryKey: ["catalog", "products"],
  queryFn: fetchProducts,
  staleTime: 60_000,
});

export const publicSettingsQueryOptions = queryOptions({
  queryKey: ["catalog", "public-settings"],
  queryFn: fetchPublicSettings,
  staleTime: 60_000,
});

export function getSettingObject(value: Json | undefined): Record<string, Json | undefined> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
  return value;
}

export function settingText(value: Json | undefined, key: string, fallback: string): string {
  const setting = getSettingObject(value);
  const candidate = setting[key];
  return typeof candidate === "string" && candidate.trim() ? candidate : fallback;
}

export function productImage(product: CatalogProduct): string | null {
  const selected =
    product.product_images.find((image) => image.is_primary && image.image_url) ??
    product.product_images.find((image) => image.image_url);
  return selected?.image_url ?? null;
}

export function productCategory(product: CatalogProduct): "chargers" | "cables" {
  return product.slug.startsWith("charger-") ? "chargers" : "cables";
}

export function readSpec(specifications: Json, key: string): Json | undefined {
  if (typeof specifications !== "object" || specifications === null || Array.isArray(specifications)) {
    return undefined;
  }
  return specifications[key];
}

export function formatPrice(priceInr: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(priceInr);
}

export function filterCatalog(
  products: CatalogProduct[],
  query: string,
  category: string,
  sort: string,
): CatalogProduct[] {
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const filtered = products.filter((product) => {
    const categoryMatches = category === "all" || productCategory(product) === category;
    const searchable = `${product.name} ${JSON.stringify(product.specifications)}`.toLocaleLowerCase();
    return categoryMatches && (!normalizedQuery || searchable.includes(normalizedQuery));
  });

  if (sort === "price-low") return filtered.sort((a, b) => a.price_inr - b.price_inr);
  if (sort === "price-high") return filtered.sort((a, b) => b.price_inr - a.price_inr);
  if (sort === "name") return filtered.sort((a, b) => a.name.localeCompare(b.name));
  return filtered.sort((a, b) => a.sort_order - b.sort_order);
}

export function canAddToCart(stockQuantity: number | null, requestedQuantity: number): boolean {
  if (!Number.isInteger(requestedQuantity) || requestedQuantity < 1 || requestedQuantity > 99) {
    return false;
  }
  return stockQuantity === null || requestedQuantity <= stockQuantity;
}

export function canCheckout(stockQuantity: number | null, requestedQuantity: number): boolean {
  return stockQuantity !== null && canAddToCart(stockQuantity, requestedQuantity);
}