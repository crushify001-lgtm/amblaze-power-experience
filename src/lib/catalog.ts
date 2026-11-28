import { queryOptions } from "@tanstack/react-query";
import type { Json, Tables } from "@/integrations/supabase/types";
import { supabase } from "@/integrations/supabase/client";

export type CatalogProduct = Tables<"products"> & {
  product_images: Tables<"product_images">[];
};

export type CatalogSettings = Record<string, Json>;

type ProductManifestMap = Record<string, string[]>;

let manifestCache: ProductManifestMap | null = null;

async function loadProductManifest(): Promise<ProductManifestMap> {
  if (manifestCache) return manifestCache;
  if (typeof window === "undefined") return {};
  try {
    const response = await fetch("/products/manifest.json");
    if (!response.ok) return {};
    const raw: unknown = await response.json();
    const map: ProductManifestMap = {};
    if (raw && typeof raw === "object" && !Array.isArray(raw)) {
      for (const [slug, value] of Object.entries(raw as Record<string, unknown>)) {
        if (Array.isArray(value)) {
          const urls = value
            .map((entry) => {
              if (typeof entry === "string") return entry;
              if (entry && typeof entry === "object" && "path" in entry && typeof entry.path === "string") {
                return entry.path;
              }
              if (entry && typeof entry === "object" && "url" in entry && typeof entry.url === "string") {
                return entry.url;
              }
              return null;
            })
            .filter((item): item is string => Boolean(item));
          if (urls.length > 0) map[slug] = urls;
        }
      }
    }
    manifestCache = map;
    return map;
  } catch {
    return {};
  }
}

async function fetchProducts(): Promise<CatalogProduct[]> {
  const [{ data, error }, manifest] = await Promise.all([
    supabase
      .from("products")
      .select("*, product_images(*)")
      .eq("is_active", true)
      .order("sort_order", { ascending: true }),
    loadProductManifest(),
  ]);

  if (error) throw error;

  return (data ?? []).map((product) => {
    const sortedDbImages = [...(product.product_images ?? [])].sort(
      (left, right) => left.sort_order - right.sort_order,
    );
    const hasUsableDbImage = sortedDbImages.some((img) => Boolean(img.image_url));
    const manifestUrls = manifest[product.slug] ?? [];

    const hydratedImages: Tables<"product_images">[] = hasUsableDbImage
      ? sortedDbImages
      : manifestUrls.map((url, index) => ({
          id: `${product.id}-manifest-${index}`,
          product_id: product.id,
          asset_key: `${product.slug}-${index}`,
          image_url: url.startsWith("/") ? url : `/products/${product.slug}/${url}`,
          alt_text: `${product.name} studio photo ${index + 1}`,
          is_primary: index === 0,
          sort_order: index,
          source_url: product.source_listing_url,
          created_at: product.created_at,
        }));

    return {
      ...product,
      product_images: hydratedImages,
    };
  });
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
