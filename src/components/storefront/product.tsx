import { useEffect, useState } from "react";
import { Link, useRouter } from "@tanstack/react-router";
import { Heart, Plus, Search, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import {
  formatPrice,
  getStockDisplay,
  productImage,
  productCategory,
  readSpec,
  type CatalogProduct,
} from "@/lib/catalog";
import { useAuth, useCart } from "./app-context";

export function ProductImage({
  product,
  priority = false,
  enableHoverSwap = false,
}: {
  product: CatalogProduct;
  priority?: boolean;
  enableHoverSwap?: boolean;
}) {
  const primary = productImage(product);
  const secondary = enableHoverSwap
    ? product.product_images.find((entry) => entry.image_url && entry.image_url !== primary)?.image_url ?? null
    : null;
  const alt = product.product_images.find((entry) => entry.image_url)?.alt_text ?? product.name;

  return (
    <div className="product-image-frame relative">
      {primary ? (
        <>
          <img
            src={primary}
            alt={alt}
            loading={priority ? "eager" : "lazy"}
            decoding="async"
            className={
              secondary
                ? "transition-opacity duration-300 md:group-hover/card:opacity-0"
                : undefined
            }
          />
          {secondary && (
            <img
              src={secondary}
              alt={`${product.name} alternate angle`}
              loading="lazy"
              decoding="async"
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 hidden h-full w-full object-contain opacity-0 transition-opacity duration-300 md:block md:group-hover/card:opacity-100"
            />
          )}
        </>
      ) : (
        <div
          className="product-photo-pending"
          role="img"
          aria-label={`${product.name} product photo pending`}
        >
          <Sparkles aria-hidden="true" />
          <span>Product photo pending</span>
        </div>
      )}
    </div>
  );
}

function verifiedHighlights(product: CatalogProduct): string[] {
  const result: string[] = [];
  const wattage = readSpec(product.specifications, "wattage_w");
  const length = readSpec(product.specifications, "length_m");
  const current = readSpec(product.specifications, "output_current_a");
  const connector = readSpec(product.specifications, "connector");
  const ports = readSpec(product.specifications, "ports");
  const connectors = readSpec(product.specifications, "connectors");

  if (typeof wattage === "number") result.push(`${wattage} W`);
  if (typeof length === "number") result.push(`${length} m`);
  if (typeof current === "number") result.push(`${current} A`);
  if (typeof connector === "string") result.push(connector);
  if (Array.isArray(connectors)) result.push("4-in-1 connectors");
  else if (Array.isArray(ports) && ports.length) result.push(ports.map(String).join(" + "));
  return result.slice(0, 2);
}

function WishlistButton({ product }: { product: CatalogProduct }) {
  const { user } = useAuth();
  const router = useRouter();
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    if (!user) {
      setSaved(false);
      return () => {
        active = false;
      };
    }
    void supabase
      .from("wishlists")
      .select("id")
      .eq("user_id", user.id)
      .eq("product_id", product.id)
      .maybeSingle()
      .then(({ data }) => {
        if (active) setSaved(Boolean(data));
      });
    return () => {
      active = false;
    };
  }, [product.id, user]);

  async function toggleWishlist() {
    if (!user) {
      toast.message("Sign in to save this product.");
      await router.navigate({ to: "/account" });
      return;
    }
    setBusy(true);
    if (saved) {
      const { error } = await supabase
        .from("wishlists")
        .delete()
        .eq("user_id", user.id)
        .eq("product_id", product.id);
      if (error) toast.error("We couldn’t remove that saved item.");
      else setSaved(false);
    } else {
      const { error } = await supabase
        .from("wishlists")
        .upsert({ user_id: user.id, product_id: product.id }, { onConflict: "user_id,product_id" });
      if (error) toast.error("We couldn’t save that item.");
      else {
        setSaved(true);
        toast.success("Saved to your wishlist.");
      }
    }
    setBusy(false);
  }

  return (
    <Button
      type="button"
      variant="secondary"
      size="icon"
      aria-label={saved ? `Remove ${product.name} from wishlist` : `Save ${product.name} to wishlist`}
      title={saved ? "Remove from wishlist" : "Save to wishlist"}
      disabled={busy}
      onClick={() => void toggleWishlist()}
    >
      <Heart aria-hidden="true" className={saved ? "fill-current" : ""} />
    </Button>
  );
}

export function ProductCard({ product, index = 0 }: { product: CatalogProduct; index?: number }) {
  const [quickViewOpen, setQuickViewOpen] = useState(false);
  const { add, setCartOpen } = useCart();
  const highlights = verifiedHighlights(product);
  const category = productCategory(product);
  const stock = getStockDisplay(product.stock_qty);

  function addProduct() {
    add(product);
    if (product.stock_qty !== 0) setCartOpen(true);
  }

  const badgeToneClass =
    stock.tone === "critical" || stock.tone === "out"
      ? "border-red-200 bg-red-50/95 text-red-700 font-semibold"
      : stock.tone === "low"
        ? "border-amber-200 bg-amber-50/95 text-amber-800 font-semibold"
        : "bg-white/90 text-slate-700";

  return (
    <article className="product-card group/card" data-index={index % 4}>
      <div className={`product-card-image product-card-image--${category}`}>
        <Link to="/product/$slug" params={{ slug: product.slug }} aria-label={`View ${product.name}`}>
          <ProductImage product={product} enableHoverSwap />
        </Link>
        <div className="product-card-actions">
          <WishlistButton product={product} />
          <Button
            type="button"
            variant="secondary"
            size="icon"
            aria-label={`Quick view ${product.name}`}
            title="Quick view"
            onClick={() => setQuickViewOpen(true)}
          >
            <Search aria-hidden="true" />
          </Button>
        </div>
        {stock.tone !== "in" && (
          <Badge variant="outline" className={`availability-badge ${badgeToneClass}`}>
            {stock.label}
          </Badge>
        )}
      </div>
      <div className="product-card-details">
        <p className="product-card-category">{category === "chargers" ? "CHARGER" : "CABLE"}</p>
        <Link to="/product/$slug" params={{ slug: product.slug }} className="product-card-title">
          {product.name}
        </Link>
        <div className="product-card-highlights">
          {highlights.map((highlight) => (
            <span key={highlight}>{highlight}</span>
          ))}
        </div>
        <div className="product-card-footer">
          <strong>{formatPrice(product.price_inr)}</strong>
          <Button type="button" size="sm" disabled={product.stock_qty === 0} onClick={addProduct}>
            <Plus aria-hidden="true" /> Add
          </Button>
        </div>
      </div>
      <Dialog open={quickViewOpen} onOpenChange={setQuickViewOpen}>
        <DialogContent className="quick-view-dialog">
          <div className="quick-view-image">
            <ProductImage product={product} />
          </div>
          <div className="quick-view-copy">
            <DialogHeader>
              <p className="eyebrow">{category === "chargers" ? "CHARGER" : "CABLE"}</p>
              <DialogTitle>{product.name}</DialogTitle>
              <DialogDescription>{product.description}</DialogDescription>
            </DialogHeader>
            <strong className="quick-view-price">{formatPrice(product.price_inr)}</strong>
            <p
              className={`text-xs font-semibold ${
                stock.tone === "critical" || stock.tone === "out"
                  ? "text-red-600"
                  : stock.tone === "low"
                    ? "text-amber-700"
                    : stock.tone === "in"
                      ? "text-emerald-700"
                      : "text-muted-foreground"
              }`}
            >
              {stock.label}
            </p>
            <div className="quick-view-facts">
              {highlights.map((highlight) => (
                <span key={highlight}>{highlight}</span>
              ))}
            </div>
            <div className="quick-view-buttons">
              <Button type="button" size="lg" disabled={product.stock_qty === 0} onClick={addProduct}>
                Add to bag <Plus aria-hidden="true" />
              </Button>
              <Button
                asChild
                type="button"
                size="lg"
                variant="outline"
                onClick={() => setQuickViewOpen(false)}
              >
                <Link to="/product/$slug" params={{ slug: product.slug }}>
                  Product details
                </Link>
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </article>
  );
}

export function ProductGrid({
  products,
  emptyMessage = "No products match those filters.",
}: {
  products: CatalogProduct[];
  emptyMessage?: string;
}) {
  if (products.length === 0) return <p className="empty-results">{emptyMessage}</p>;
  return (
    <div className="product-grid">
      {products.map((product, index) => (
        <ProductCard key={product.id} product={product} index={index} />
      ))}
    </div>
  );
}
