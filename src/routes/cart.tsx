import { useEffect, useMemo, useState, type FormEvent } from "react";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { ArrowRight, Minus, Plus, ShoppingBag, Sparkles, Tag, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { formatPrice, getStockDisplay, productImage, productsQueryOptions } from "@/lib/catalog";
import { useCart } from "@/components/storefront/app-context";

const COUPON_STORAGE_KEY = "amblaze.coupon.v1";

export const Route = createFileRoute("/cart")({
  loader: async ({ context }) => {
    await context.queryClient.ensureQueryData(productsQueryOptions);
  },
  head: () => ({
    meta: [
      { title: "Your Bag | AMBLAZE" },
      { name: "description", content: "Review your AMBLAZE charging essentials before checkout." },
    ],
  }),
  component: CartPage,
});

function computeDiscount(coupon: Tables<"coupons"> | null, subtotal: number): number {
  if (!coupon) return 0;
  if (subtotal < coupon.minimum_order_inr) return 0;
  if (coupon.discount_kind === "percentage") {
    return Math.min(subtotal, Math.round((subtotal * coupon.discount_value) / 100));
  }
  return Math.min(subtotal, coupon.discount_value);
}

function CartPage() {
  const { data: products } = useSuspenseQuery(productsQueryOptions);
  const { items, remove, setQuantity } = useCart();
  const router = useRouter();

  const [couponInput, setCouponInput] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<Tables<"coupons"> | null>(null);
  const [checkingCoupon, setCheckingCoupon] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const savedCode = window.sessionStorage.getItem(COUPON_STORAGE_KEY);
    if (!savedCode) return;
    void supabase
      .from("coupons")
      .select("*")
      .ilike("code", savedCode)
      .eq("is_active", true)
      .maybeSingle()
      .then(({ data }) => {
        if (data) {
          setAppliedCoupon(data);
          setCouponInput(data.code);
        }
      });
  }, []);

  const lines = useMemo(
    () =>
      items.flatMap((line) => {
        const product = products.find((entry) => entry.slug === line.slug);
        return product ? [{ product, quantity: line.quantity }] : [];
      }),
    [items, products],
  );

  const subtotal = lines.reduce((sum, line) => sum + line.product.price_inr * line.quantity, 0);
  const discount = computeDiscount(appliedCoupon, subtotal);
  const estimatedTotal = Math.max(0, subtotal - discount);

  async function applyCoupon(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = couponInput.trim().toUpperCase();
    if (!code) {
      toast.error("Enter a coupon code.");
      return;
    }
    setCheckingCoupon(true);
    const { data, error } = await supabase
      .from("coupons")
      .select("*")
      .ilike("code", code)
      .eq("is_active", true)
      .maybeSingle();
    setCheckingCoupon(false);

    if (error) {
      toast.error(`Couldn't validate coupon: ${error.message}`);
      return;
    }
    if (!data) {
      toast.error("Invalid or inactive coupon code.");
      return;
    }
    const now = Date.now();
    if (data.starts_at && new Date(data.starts_at).getTime() > now) {
      toast.error("This coupon is not active yet.");
      return;
    }
    if (data.expires_at && new Date(data.expires_at).getTime() < now) {
      toast.error("This coupon has expired.");
      return;
    }
    if (data.max_uses !== null && data.uses_count >= data.max_uses) {
      toast.error("This coupon has reached its redemption limit.");
      return;
    }
    if (subtotal < data.minimum_order_inr) {
      toast.error(`Minimum order of ${formatPrice(data.minimum_order_inr)} required for ${data.code}.`);
      return;
    }

    setAppliedCoupon(data);
    if (typeof window !== "undefined") {
      window.sessionStorage.setItem(COUPON_STORAGE_KEY, data.code);
    }
    toast.success(`Coupon ${data.code} applied!`);
  }

  function removeCoupon() {
    setAppliedCoupon(null);
    setCouponInput("");
    if (typeof window !== "undefined") {
      window.sessionStorage.removeItem(COUPON_STORAGE_KEY);
    }
  }

  async function proceedToCheckout() {
    if (typeof window !== "undefined") {
      if (appliedCoupon) {
        window.sessionStorage.setItem(COUPON_STORAGE_KEY, appliedCoupon.code);
      } else {
        window.sessionStorage.removeItem(COUPON_STORAGE_KEY);
      }
    }
    await router.navigate({ to: "/checkout" });
  }

  return (
    <main className="mx-auto w-full max-w-[1320px] px-5 py-10 md:py-14">
      <div className="mb-8 border-b border-border pb-6">
        <p className="eyebrow">AMBLAZE / SHOPPING BAG</p>
        <h1 className="text-3xl font-bold text-[#080D19] md:text-4xl">Your Bag</h1>
      </div>

      {lines.length === 0 ? (
        <div className="rounded-2xl border border-border bg-white p-10 text-center">
          <ShoppingBag className="mx-auto mb-4 h-10 w-10 text-muted-foreground" />
          <h2 className="text-xl font-semibold text-[#080D19]">Your bag is empty</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Explore our 25W–80W wall chargers and durable fast-charging cables.
          </p>
          <Button asChild className="mt-6 rounded-full bg-[#FF6538] text-white hover:bg-[#FF8A54]">
            <Link to="/shop/{-$category}" params={{}} search={{ q: "", sort: "featured" }}>
              Browse Collection <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <section className="space-y-4 lg:col-span-8" aria-label="Bag items">
            {lines.map(({ product, quantity }) => {
              const image = productImage(product);
              const stock = getStockDisplay(product.stock_qty);
              const stockToneClass =
                stock.tone === "critical" || stock.tone === "out"
                  ? "text-red-600 font-semibold"
                  : stock.tone === "low"
                    ? "text-amber-700 font-medium"
                    : "text-emerald-700";

              return (
                <article
                  key={product.id}
                  className="flex flex-col gap-4 rounded-2xl border border-border bg-white p-4 sm:flex-row sm:items-center"
                >
                  <Link
                    to="/product/$slug"
                    params={{ slug: product.slug }}
                    className="flex h-24 w-24 shrink-0 items-center justify-center rounded-xl bg-[#f5f7fc] p-2"
                  >
                    {image ? (
                      <img src={image} alt={product.name} className="h-full w-full object-contain" />
                    ) : (
                      <Sparkles className="h-6 w-6 text-muted-foreground" />
                    )}
                  </Link>

                  <div className="min-w-0 flex-1">
                    <Link
                      to="/product/$slug"
                      params={{ slug: product.slug }}
                      className="font-semibold text-[#080D19] hover:text-[#245FFF]"
                    >
                      {product.name}
                    </Link>
                    <div className="mt-1 flex flex-wrap items-center gap-3 text-xs">
                      <span className="text-muted-foreground">{formatPrice(product.price_inr)} each</span>
                      <span className={stockToneClass}>{stock.label}</span>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-3">
                      <div className="inline-flex items-center rounded-full border border-border px-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 rounded-full"
                          aria-label={`Decrease ${product.name} quantity`}
                          onClick={() =>
                            quantity > 1
                              ? setQuantity(product.slug, quantity - 1)
                              : remove(product.slug)
                          }
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </Button>
                        <span className="min-w-8 text-center text-sm font-semibold">{quantity}</span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 rounded-full"
                          aria-label={`Increase ${product.name} quantity`}
                          onClick={() => {
                            if (product.stock_qty !== null && quantity >= product.stock_qty) {
                              toast.error("The requested quantity is not available.");
                              return;
                            }
                            setQuantity(product.slug, quantity + 1);
                          }}
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="text-muted-foreground hover:text-destructive"
                        onClick={() => remove(product.slug)}
                      >
                        <Trash2 className="h-4 w-4" /> Remove
                      </Button>
                    </div>
                  </div>

                  <div className="text-right font-semibold text-[#080D19]">
                    {formatPrice(product.price_inr * quantity)}
                  </div>
                </article>
              );
            })}
          </section>

          <aside className="lg:col-span-4">
            <div className="space-y-5 rounded-2xl border border-border bg-white p-6">
              <h2 className="text-lg font-bold text-[#080D19]">Order Summary</h2>

              <form onSubmit={(event) => void applyCoupon(event)} className="space-y-2">
                <label
                  htmlFor="coupon-code"
                  className="text-xs font-semibold uppercase tracking-wider text-muted-foreground"
                >
                  Coupon Code
                </label>
                <div className="flex gap-2">
                  <Input
                    id="coupon-code"
                    value={couponInput}
                    onChange={(event) => setCouponInput(event.target.value)}
                    placeholder="e.g. AMBLAZE10"
                    disabled={checkingCoupon}
                  />
                  <Button type="submit" variant="outline" disabled={checkingCoupon}>
                    {checkingCoupon ? "..." : "Apply"}
                  </Button>
                </div>
                {appliedCoupon && (
                  <div className="flex items-center justify-between rounded-lg bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
                    <span className="inline-flex items-center gap-1.5">
                      <Tag className="h-3.5 w-3.5" /> {appliedCoupon.code} applied
                    </span>
                    <button
                      type="button"
                      onClick={removeCoupon}
                      aria-label="Remove coupon"
                      className="text-emerald-700 hover:text-emerald-950"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </form>

              <div className="space-y-2.5 border-t border-border pt-4 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Subtotal</span>
                  <span className="font-medium">{formatPrice(subtotal)}</span>
                </div>
                {discount > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>Coupon ({appliedCoupon?.code})</span>
                    <span className="font-medium">−{formatPrice(discount)}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Delivery</span>
                  <span className="font-medium text-emerald-700">Complimentary</span>
                </div>
                <div className="flex justify-between border-t border-border pt-3 text-base font-bold text-[#080D19]">
                  <span>Estimated Total</span>
                  <span>{formatPrice(estimatedTotal)}</span>
                </div>
              </div>

              <Button
                type="button"
                size="lg"
                className="w-full rounded-full bg-[#FF6538] text-white hover:bg-[#FF8A54]"
                onClick={() => void proceedToCheckout()}
              >
                Proceed to Checkout <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </aside>
        </div>
      )}
    </main>
  );
}
