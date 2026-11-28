import { useState, type FormEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  IndianRupee,
  Megaphone,
  Package,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShoppingBag,
  Sparkles,
  Tag,
  Trash2,
  TrendingUp,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";
import type { Database, Tables } from "@/integrations/supabase/types";
import { formatPrice, settingText } from "@/lib/catalog";
import { useAuth } from "@/components/storefront/app-context";
import type { PromotionalBanner } from "@/components/storefront/top-banner-slider";

const SUPER_ADMIN_EMAIL = "pokemoncollector288@gmail.com";

export const Route = createFileRoute("/admin/")({
  head: () => ({
    meta: [
      { title: "Admin Command Center | AMBLAZE" },
      { name: "description", content: "AMBLAZE store administration command center." },
    ],
  }),
  component: AdminDashboardPage,
});

type OrderStatus = Database["public"]["Enums"]["order_status"];
type DiscountType = Database["public"]["Enums"]["discount_type"];
type StockFilter = "all" | "in-stock" | "low-stock" | "out-of-stock";

const ORDER_STATUSES: readonly OrderStatus[] = [
  "placed",
  "processing",
  "shipped",
  "delivered",
  "cancelled",
];

const BANNER_GRADIENT_PRESETS = [
  { label: "Cobalt Glow", value: "from-[#080D19] via-[#101A2D] to-[#245FFF]/35" },
  { label: "Hyper Orange", value: "from-[#080D19] via-[#1B1328] to-[#FF6538]/30" },
  { label: "Electric Cyan", value: "from-[#080D19] via-[#0F213D] to-[#4789FF]/30" },
] as const;

interface BannersTableClient {
  from: (table: string) => {
    select: (cols: string) => {
      order: (col: string, opts: { ascending: boolean }) => Promise<{
        data: PromotionalBanner[] | null;
        error: { message: string } | null;
      }>;
    };
    insert: (row: Omit<PromotionalBanner, "id">) => Promise<{ error: { message: string } | null }>;
    update: (patch: Partial<PromotionalBanner>) => {
      eq: (col: string, val: string) => Promise<{ error: { message: string } | null }>;
    };
    delete: () => {
      eq: (col: string, val: string) => Promise<{ error: { message: string } | null }>;
    };
  };
}

function AdminLoadingSkeleton() {
  return (
    <main className="min-h-[75vh] bg-[#080D19] px-5 py-12 text-white">
      <div className="mx-auto max-w-[1320px] space-y-6 animate-pulse">
        <div className="h-10 w-72 rounded-xl bg-white/10" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((item) => (
            <div key={item} className="h-28 rounded-2xl border border-[#245FFF]/20 bg-[#101A2D]" />
          ))}
        </div>
        <div className="h-80 rounded-2xl border border-[#245FFF]/20 bg-[#101A2D]" />
      </div>
    </main>
  );
}

function AdminDashboardPage() {
  const { user, loading } = useAuth();
  const queryClient = useQueryClient();

  const adminCheckQuery = useQuery({
    queryKey: ["admin-role-check", user?.id],
    enabled: Boolean(user?.id),
    queryFn: async () => {
      if (!user) return false;
      const { data, error } = await supabase.rpc("has_role", {
        _role: "admin",
        _user_id: user.id,
      });
      if (error) return false;
      return Boolean(data);
    },
  });

  const isAdmin =
    user?.email?.toLowerCase() === SUPER_ADMIN_EMAIL || Boolean(adminCheckQuery.data);

  const productsQuery = useQuery({
    queryKey: ["admin-products"],
    enabled: isAdmin,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("products")
        .select("*")
        .order("sort_order", { ascending: true });
      if (error) throw error;
      return data ?? [];
    },
  });

  const ordersQuery = useQuery({
    queryKey: ["admin-orders"],
    enabled: isAdmin,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("orders")
        .select("*, order_items(*)")
        .order("placed_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const couponsQuery = useQuery({
    queryKey: ["admin-coupons"],
    enabled: isAdmin,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("coupons")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const bannersQuery = useQuery({
    queryKey: ["admin-banners"],
    enabled: isAdmin,
    queryFn: async () => {
      const client = supabase as unknown as BannersTableClient;
      const { data, error } = await client
        .from("promotional_banners")
        .select("*")
        .order("sort_order", { ascending: true });
      if (error) return [];
      return data ?? [];
    },
  });

  const settingsQuery = useQuery({
    queryKey: ["admin-settings"],
    enabled: isAdmin,
    queryFn: async () => {
      const { data, error } = await supabase.from("site_settings").select("*");
      if (error) throw error;
      return data ?? [];
    },
  });

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [stockFilter, setStockFilter] = useState<StockFilter>("all");
  const [priceDrafts, setPriceDrafts] = useState<Record<string, string>>({});
  const [stockDrafts, setStockDrafts] = useState<Record<string, string>>({});

  const [couponCode, setCouponCode] = useState("");
  const [couponKind, setCouponKind] = useState<DiscountType>("percentage");
  const [couponValue, setCouponValue] = useState("10");
  const [couponMinOrder, setCouponMinOrder] = useState("0");
  const [couponExpiry, setCouponExpiry] = useState("");

  const [bannerBadge, setBannerBadge] = useState("⚡ FLASH DEAL");
  const [bannerHeadline, setBannerHeadline] = useState("");
  const [bannerSubtext, setBannerSubtext] = useState("");
  const [bannerCtaLabel, setBannerCtaLabel] = useState("Shop Now");
  const [bannerCtaLink, setBannerCtaLink] = useState("/shop");
  const [bannerGradient, setBannerGradient] = useState<string>(BANNER_GRADIENT_PRESETS[0].value);

  const [campaignHeadline, setCampaignHeadline] = useState("");
  const [campaignSubhead, setCampaignSubhead] = useState("");

  if (loading || (user && adminCheckQuery.isLoading)) {
    return <AdminLoadingSkeleton />;
  }

  if (!user || !isAdmin) {
    return (
      <main className="min-h-[75vh] bg-[#080D19] flex flex-col items-center justify-center p-6 text-center">
        <ShieldAlert className="w-16 h-16 text-amber-500 mb-4" />
        <h1 className="font-display text-2xl font-bold tracking-tight uppercase text-white mb-2">
          Restricted Command Center
        </h1>
        <p className="text-[#9FB0CC] max-w-md mb-6 text-sm">
          Access to store administration is restricted to authorized personnel. Please sign in with
          your administrator account.
        </p>
        <Button
          asChild
          className="rounded-full bg-[#FF6538] hover:bg-[#FF8A54] text-white font-semibold px-7"
        >
          <Link to="/account">Sign In to Admin Account</Link>
        </Button>
      </main>
    );
  }

  const products = productsQuery.data ?? [];
  const orders = ordersQuery.data ?? [];
  const coupons = couponsQuery.data ?? [];
  const banners = bannersQuery.data ?? [];
  const settings = settingsQuery.data ?? [];

  const filteredProducts = products.filter((product) => {
    if (stockFilter === "in-stock") return product.stock_qty === null || product.stock_qty > 5;
    if (stockFilter === "low-stock") return product.stock_qty !== null && product.stock_qty > 0 && product.stock_qty <= 5;
    if (stockFilter === "out-of-stock") return product.stock_qty === 0;
    return true;
  });

  const nonCancelledOrders = orders.filter((o) => o.status !== "cancelled");
  const pendingFulfillment = orders.filter(
    (o) => o.status === "placed" || o.status === "processing",
  ).length;
  const lowStockCount = products.filter((p) => p.stock_qty !== null && p.stock_qty <= 5).length;
  const totalRevenue = nonCancelledOrders.reduce(
    (sum, o) => sum + (o.total_inr ?? o.subtotal_inr),
    0,
  );
  const averageOrderValue =
    nonCancelledOrders.length > 0 ? Math.round(totalRevenue / nonCancelledOrders.length) : 0;

  async function refreshAll() {
    setBusyKey("refresh");
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["admin-products"] }),
      queryClient.invalidateQueries({ queryKey: ["admin-orders"] }),
      queryClient.invalidateQueries({ queryKey: ["admin-coupons"] }),
      queryClient.invalidateQueries({ queryKey: ["admin-banners"] }),
      queryClient.invalidateQueries({ queryKey: ["admin-settings"] }),
      queryClient.invalidateQueries({ queryKey: ["catalog", "products"] }),
    ]);
    setBusyKey(null);
    toast.success("Dashboard synced.");
  }

  async function saveProductPrice(product: Tables<"products">) {
    const raw = priceDrafts[product.id] ?? String(product.price_inr);
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed < 1) {
      toast.error("Enter a valid INR price.");
      return;
    }
    setBusyKey(`price-${product.id}`);
    const { data, error } = await supabase
      .from("products")
      .update({ price_inr: Math.round(parsed) })
      .eq("id", product.id)
      .select("id");
    setBusyKey(null);

    if (error) {
      toast.error(`Price update failed: ${error.message}`);
      return;
    }
    if (!data || data.length === 0) {
      toast.error("Database RLS blocked this update. Run the super-admin SQL migration in Supabase.");
      return;
    }
    toast.success(`Updated price for ${product.name} to ${formatPrice(Math.round(parsed))}`);
    await queryClient.invalidateQueries({ queryKey: ["admin-products"] });
    await queryClient.invalidateQueries({ queryKey: ["catalog", "products"] });
  }

  async function setProductStockExact(product: Tables<"products">, nextQty: number, reason: string) {
    const safeQty = Math.max(0, Math.round(nextQty));
    setBusyKey(`stock-${product.id}`);

    const rpcRes = await supabase.rpc("set_product_stock", {
      _product_id: product.id,
      _quantity: safeQty,
      _reason: reason,
    });

    if (rpcRes.error) {
      // Fallback to direct table update if RPC isn't permitted
      const fallback = await supabase
        .from("products")
        .update({ stock_qty: safeQty })
        .eq("id", product.id)
        .select("id");
      setBusyKey(null);
      if (fallback.error) {
        toast.error(`Stock update failed: ${fallback.error.message}`);
        return;
      }
      if (!fallback.data || fallback.data.length === 0) {
        toast.error("Database RLS blocked stock update. Run the super-admin SQL migration.");
        return;
      }
    } else {
      setBusyKey(null);
    }

    setStockDrafts((prev) => ({ ...prev, [product.id]: String(safeQty) }));
    toast.success(`Stock for ${product.name} set to ${safeQty}`);
    await queryClient.invalidateQueries({ queryKey: ["admin-products"] });
    await queryClient.invalidateQueries({ queryKey: ["catalog", "products"] });
  }

  async function saveProductStock(product: Tables<"products">) {
    const raw = stockDrafts[product.id] ?? String(product.stock_qty ?? 0);
    const parsed = Number(raw);
    if (!Number.isInteger(parsed) || parsed < 0) {
      toast.error("Enter a valid non-negative whole number.");
      return;
    }
    await setProductStockExact(product, parsed, "Admin dashboard inline stock edit");
  }

  async function toggleProductFlag(
    product: Tables<"products">,
    field: "is_active" | "is_featured",
    value: boolean,
  ) {
    setBusyKey(`${field}-${product.id}`);
    const payload = field === "is_active" ? { is_active: value } : { is_featured: value };
    const { data, error } = await supabase
      .from("products")
      .update(payload)
      .eq("id", product.id)
      .select("id");
    setBusyKey(null);

    if (error) {
      toast.error(`Update failed: ${error.message}`);
      return;
    }
    if (!data || data.length === 0) {
      toast.error("Database RLS blocked this toggle. Run the super-admin SQL migration.");
      return;
    }
    toast.success(`${product.name} ${field === "is_active" ? "visibility" : "featured"} updated.`);
    await queryClient.invalidateQueries({ queryKey: ["admin-products"] });
    await queryClient.invalidateQueries({ queryKey: ["catalog", "products"] });
  }

  async function updateOrderStatus(orderId: string, status: OrderStatus) {
    setBusyKey(`order-${orderId}`);
    const { data, error } = await supabase
      .from("orders")
      .update({ status })
      .eq("id", orderId)
      .select("id");
    setBusyKey(null);

    if (error) {
      toast.error(`Order update failed: ${error.message}`);
      return;
    }
    if (!data || data.length === 0) {
      toast.error("Database RLS blocked order update. Run the super-admin SQL migration.");
      return;
    }
    toast.success(`Order status updated to ${status}`);
    await queryClient.invalidateQueries({ queryKey: ["admin-orders"] });
  }

  async function createBanner(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!bannerHeadline.trim()) {
      toast.error("Enter a banner headline.");
      return;
    }
    setBusyKey("create-banner");
    const client = supabase as unknown as BannersTableClient;
    const { error } = await client.from("promotional_banners").insert({
      badge_text: bannerBadge.trim() || null,
      headline: bannerHeadline.trim(),
      subtext: bannerSubtext.trim() || null,
      cta_label: bannerCtaLabel.trim() || null,
      cta_link: bannerCtaLink.trim() || "/shop",
      bg_gradient: bannerGradient,
      is_active: true,
      sort_order: banners.length,
    });
    setBusyKey(null);

    if (error) {
      toast.error(`Banner error: ${error.message}`);
      return;
    }
    setBannerHeadline("");
    setBannerSubtext("");
    toast.success("Promotional banner added!");
    await queryClient.invalidateQueries({ queryKey: ["admin-banners"] });
    await queryClient.invalidateQueries({ queryKey: ["catalog", "promotional-banners"] });
  }

  async function toggleBanner(banner: PromotionalBanner, isActive: boolean) {
    setBusyKey(`banner-${banner.id}`);
    const client = supabase as unknown as BannersTableClient;
    const { error } = await client
      .from("promotional_banners")
      .update({ is_active: isActive })
      .eq("id", banner.id);
    setBusyKey(null);

    if (error) {
      toast.error(`Banner toggle failed: ${error.message}`);
      return;
    }
    toast.success(isActive ? "Banner enabled." : "Banner paused.");
    await queryClient.invalidateQueries({ queryKey: ["admin-banners"] });
    await queryClient.invalidateQueries({ queryKey: ["catalog", "promotional-banners"] });
  }

  async function deleteBanner(id: string) {
    setBusyKey(`del-banner-${id}`);
    const client = supabase as unknown as BannersTableClient;
    const { error } = await client.from("promotional_banners").delete().eq("id", id);
    setBusyKey(null);

    if (error) {
      toast.error(`Delete failed: ${error.message}`);
      return;
    }
    toast.success("Banner removed.");
    await queryClient.invalidateQueries({ queryKey: ["admin-banners"] });
    await queryClient.invalidateQueries({ queryKey: ["catalog", "promotional-banners"] });
  }

  async function createCoupon(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = couponCode.trim().toUpperCase();
    const value = Number(couponValue);
    const minOrder = Number(couponMinOrder) || 0;
    if (!code || !Number.isFinite(value) || value <= 0) {
      toast.error("Enter a valid coupon code and positive discount value.");
      return;
    }
    setBusyKey("create-coupon");
    const { error } = await supabase.from("coupons").insert({
      code,
      discount_kind: couponKind,
      discount_value: Math.round(value),
      minimum_order_inr: Math.max(0, Math.round(minOrder)),
      expires_at: couponExpiry ? new Date(couponExpiry).toISOString() : null,
      is_active: true,
    });
    setBusyKey(null);

    if (error) {
      toast.error(`Coupon error: ${error.message}`);
      return;
    }
    setCouponCode("");
    toast.success(`Coupon ${code} created.`);
    await queryClient.invalidateQueries({ queryKey: ["admin-coupons"] });
  }

  async function toggleCoupon(coupon: Tables<"coupons">, next: boolean) {
    setBusyKey(`coupon-${coupon.id}`);
    const { data, error } = await supabase
      .from("coupons")
      .update({ is_active: next })
      .eq("id", coupon.id)
      .select("id");
    setBusyKey(null);

    if (error) {
      toast.error(`Coupon update failed: ${error.message}`);
      return;
    }
    if (!data || data.length === 0) {
      toast.error("Database RLS blocked coupon update. Run the super-admin SQL migration.");
      return;
    }
    toast.success(`Coupon ${coupon.code} ${next ? "activated" : "disabled"}.`);
    await queryClient.invalidateQueries({ queryKey: ["admin-coupons"] });
  }

  async function saveCampaignCopy(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const currentCampaign = settings.find((s) => s.setting_key === "campaign")?.value;
    const nextHeadline =
      campaignHeadline.trim() || settingText(currentCampaign, "headline", "YOUR DAY DOESN'T WAIT.");
    const nextSubhead =
      campaignSubhead.trim() || settingText(currentCampaign, "subhead", "WHY SHOULD YOUR CHARGER?");

    setBusyKey("campaign");
    const { error } = await supabase.from("site_settings").upsert(
      {
        setting_key: "campaign",
        is_public: true,
        value: { headline: nextHeadline, subhead: nextSubhead },
      },
      { onConflict: "setting_key" },
    );
    setBusyKey(null);

    if (error) {
      toast.error(`Campaign save failed: ${error.message}`);
      return;
    }
    toast.success("Homepage campaign copy updated.");
    await queryClient.invalidateQueries({ queryKey: ["admin-settings"] });
    await queryClient.invalidateQueries({ queryKey: ["catalog", "public-settings"] });
  }

  return (
    <main className="min-h-screen bg-[#080D19] px-3 py-8 text-white sm:px-6 md:py-14">
      <div className="mx-auto w-full max-w-[1320px]">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-[#245FFF]/25 pb-6">
          <div>
            <p className="eyebrow eyebrow--light">AMBLAZE / SUPER-ADMIN COMMAND CENTER</p>
            <h1 className="font-display text-2xl font-bold tracking-tight uppercase text-white sm:text-3xl md:text-4xl">
              Store Operations
            </h1>
            <p className="mt-1 text-xs text-[#9FB0CC]">Signed in as {user.email}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={busyKey === "refresh"}
              onClick={() => void refreshAll()}
              className="rounded-full border-white/20 bg-white/5 text-white hover:bg-white/10"
            >
              <RefreshCw className={`h-4 w-4 ${busyKey === "refresh" ? "animate-spin" : ""}`} /> Sync
            </Button>
            <Button
              asChild
              variant="outline"
              className="rounded-full border-white/20 bg-white/5 text-white hover:bg-white/10"
            >
              <Link to="/">Live Storefront</Link>
            </Button>
          </div>
        </div>

        <section className="mb-8 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <div className="rounded-2xl border border-[#245FFF]/30 bg-[#101A2D] p-4 sm:p-5">
            <IndianRupee className="h-5 w-5 text-emerald-400" />
            <p className="mt-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#9FB0CC]">
              Total Revenue
            </p>
            <strong className="mt-1 block font-display text-xl text-white sm:text-2xl">
              {formatPrice(totalRevenue)}
            </strong>
          </div>
          <div className="rounded-2xl border border-[#245FFF]/30 bg-[#101A2D] p-4 sm:p-5">
            <ShoppingBag className="h-5 w-5 text-[#FF6538]" />
            <p className="mt-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#9FB0CC]">
              Pending Fulfillment
            </p>
            <strong className="mt-1 block font-display text-xl text-white sm:text-2xl">
              {pendingFulfillment}
            </strong>
          </div>
          <div className="rounded-2xl border border-[#245FFF]/30 bg-[#101A2D] p-4 sm:p-5">
            <TrendingUp className="h-5 w-5 text-[#4789FF]" />
            <p className="mt-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#9FB0CC]">
              Avg Order Value
            </p>
            <strong className="mt-1 block font-display text-xl text-white sm:text-2xl">
              {formatPrice(averageOrderValue)}
            </strong>
          </div>
          <div className="rounded-2xl border border-[#245FFF]/30 bg-[#101A2D] p-4 sm:p-5">
            <AlertTriangle className="h-5 w-5 text-amber-400" />
            <p className="mt-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#9FB0CC]">
              Low Stock Alerts
            </p>
            <strong className="mt-1 block font-display text-xl text-white sm:text-2xl">
              {lowStockCount}{" "}
              <span className="text-xs font-normal text-[#9FB0CC]">/ {products.length}</span>
            </strong>
          </div>
        </section>

        <Tabs defaultValue="products">
          <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1 border border-[#245FFF]/30 bg-[#101A2D] p-1 text-white/75">
            <TabsTrigger value="products">Products &amp; Stock</TabsTrigger>
            <TabsTrigger value="orders">Orders ({orders.length})</TabsTrigger>
            <TabsTrigger value="banners">Top Banners ({banners.length})</TabsTrigger>
            <TabsTrigger value="coupons">Coupons</TabsTrigger>
            <TabsTrigger value="marketing">Campaign Copy</TabsTrigger>
          </TabsList>

          <TabsContent value="products" className="mt-6 space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  ["all", "All SKUs"],
                  ["in-stock", "In Stock"],
                  ["low-stock", "Low Stock (≤5)"],
                  ["out-of-stock", "Out of Stock"],
                ] as const
              ).map(([key, label]) => (
                <Button
                  key={key}
                  type="button"
                  size="sm"
                  variant={stockFilter === key ? "default" : "outline"}
                  className={
                    stockFilter === key
                      ? "rounded-full bg-[#FF6538] text-white hover:bg-[#FF8A54]"
                      : "rounded-full border-white/20 bg-white/5 text-white hover:bg-white/10"
                  }
                  onClick={() => setStockFilter(key)}
                >
                  {label}
                </Button>
              ))}
            </div>

            {filteredProducts.map((product) => (
              <div
                key={product.id}
                className="grid grid-cols-1 gap-4 rounded-2xl border border-[#245FFF]/25 bg-[#101A2D] p-4 sm:p-5 lg:grid-cols-12 lg:items-center"
              >
                <div className="lg:col-span-4">
                  <div className="flex items-center gap-2">
                    <Package className="h-4 w-4 shrink-0 text-[#4789FF]" />
                    <p className="text-sm font-semibold text-white">{product.name}</p>
                  </div>
                  <p className="mt-0.5 text-xs text-[#9FB0CC]">{product.slug}</p>
                </div>

                <div className="flex items-center gap-2 lg:col-span-3">
                  <Input
                    type="number"
                    aria-label={`Price for ${product.name}`}
                    value={priceDrafts[product.id] ?? String(product.price_inr)}
                    onChange={(e) =>
                      setPriceDrafts((prev) => ({ ...prev, [product.id]: e.target.value }))
                    }
                    className="w-24 border-white/15 bg-[#080D19] text-white"
                  />
                  <Button
                    type="button"
                    size="sm"
                    disabled={busyKey === `price-${product.id}`}
                    variant="outline"
                    className="border-white/20 bg-white/5 text-white hover:bg-white/10"
                    onClick={() => void saveProductPrice(product)}
                  >
                    {busyKey === `price-${product.id}` ? "..." : "Save ₹"}
                  </Button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 lg:col-span-3">
                  <Button
                    type="button"
                    size="sm"
                    disabled={busyKey === `stock-${product.id}`}
                    variant="outline"
                    className="h-8 border-white/20 bg-white/5 px-2.5 text-white hover:bg-white/10"
                    onClick={() =>
                      void setProductStockExact(
                        product,
                        (product.stock_qty ?? 0) - 1,
                        "Quick -1 adjustment",
                      )
                    }
                  >
                    -1
                  </Button>
                  <Input
                    type="number"
                    aria-label={`Stock for ${product.name}`}
                    value={stockDrafts[product.id] ?? String(product.stock_qty ?? 0)}
                    placeholder="Qty"
                    onChange={(e) =>
                      setStockDrafts((prev) => ({ ...prev, [product.id]: e.target.value }))
                    }
                    className="h-8 w-20 border-white/15 bg-[#080D19] text-white"
                  />
                  <Button
                    type="button"
                    size="sm"
                    disabled={busyKey === `stock-${product.id}`}
                    variant="outline"
                    className="h-8 border-white/20 bg-white/5 px-2.5 text-white hover:bg-white/10"
                    onClick={() =>
                      void setProductStockExact(
                        product,
                        (product.stock_qty ?? 0) + 10,
                        "Quick +10 restock",
                      )
                    }
                  >
                    +10
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={busyKey === `stock-${product.id}`}
                    className="h-8 bg-[#245FFF] text-white hover:bg-[#4789FF]"
                    onClick={() => void saveProductStock(product)}
                  >
                    {busyKey === `stock-${product.id}` ? "..." : "Set"}
                  </Button>
                </div>

                <div className="flex items-center gap-4 lg:col-span-2 lg:justify-end">
                  <label className="flex cursor-pointer items-center gap-1.5 text-xs text-white/80">
                    <Switch
                      checked={product.is_active}
                      disabled={busyKey === `is_active-${product.id}`}
                      onCheckedChange={(v) => void toggleProductFlag(product, "is_active", v)}
                    />
                    Active
                  </label>
                  <label className="flex cursor-pointer items-center gap-1.5 text-xs text-white/80">
                    <Switch
                      checked={product.is_featured}
                      disabled={busyKey === `is_featured-${product.id}`}
                      onCheckedChange={(v) => void toggleProductFlag(product, "is_featured", v)}
                    />
                    Featured
                  </label>
                </div>
              </div>
            ))}
          </TabsContent>

          <TabsContent value="orders" className="mt-6 space-y-4">
            {orders.length === 0 ? (
              <p className="rounded-2xl border border-[#245FFF]/25 bg-[#101A2D] p-6 text-sm text-[#9FB0CC]">
                No orders recorded yet.
              </p>
            ) : (
              orders.map((order) => (
                <div
                  key={order.id}
                  className="flex flex-col gap-4 rounded-2xl border border-[#245FFF]/25 bg-[#101A2D] p-5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <strong className="font-display text-white">{order.order_number}</strong>
                      <Badge variant="outline" className="border-white/20 capitalize text-white/80">
                        {order.payment_status}
                      </Badge>
                    </div>
                    <p className="mt-1 text-sm text-[#9FB0CC]">
                      {order.recipient_name} · {order.email} ·{" "}
                      <span className="font-semibold text-white">
                        {formatPrice(order.total_inr ?? order.subtotal_inr)}
                      </span>
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Label htmlFor={`status-${order.id}`} className="text-xs text-[#9FB0CC]">
                      Status
                    </Label>
                    <select
                      id={`status-${order.id}`}
                      value={order.status}
                      disabled={busyKey === `order-${order.id}`}
                      onChange={(e) => void updateOrderStatus(order.id, e.target.value as OrderStatus)}
                      className="h-9 rounded-lg border border-[#245FFF]/40 bg-[#080D19] px-3 text-sm capitalize text-white"
                    >
                      {ORDER_STATUSES.map((status) => (
                        <option key={status} value={status}>
                          {status}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ))
            )}
          </TabsContent>

          <TabsContent value="banners" className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
            <form
              onSubmit={(e) => void createBanner(e)}
              className="space-y-4 rounded-2xl border border-[#245FFF]/30 bg-[#101A2D] p-5 sm:p-6 lg:col-span-5"
            >
              <h2 className="flex items-center gap-2 font-display text-lg font-bold uppercase text-white">
                <Sparkles className="h-4 w-4 text-[#FF6538]" /> Add Promotional Slide
              </h2>
              <div className="space-y-1.5">
                <Label htmlFor="bn-badge" className="text-white/80">Badge Text</Label>
                <Input
                  id="bn-badge"
                  value={bannerBadge}
                  onChange={(e) => setBannerBadge(e.target.value)}
                  className="border-white/15 bg-[#080D19] text-white"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="bn-head" className="text-white/80">Headline *</Label>
                <Input
                  id="bn-head"
                  value={bannerHeadline}
                  onChange={(e) => setBannerHeadline(e.target.value)}
                  placeholder="FLAT 15% OFF ON 65W & 80W CHARGERS"
                  className="border-white/15 bg-[#080D19] text-white"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="bn-sub" className="text-white/80">Subtext (Optional)</Label>
                <Input
                  id="bn-sub"
                  value={bannerSubtext}
                  onChange={(e) => setBannerSubtext(e.target.value)}
                  placeholder="Use Code: BLAZE15"
                  className="border-white/15 bg-[#080D19] text-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="bn-cta" className="text-white/80">CTA Label</Label>
                  <Input
                    id="bn-cta"
                    value={bannerCtaLabel}
                    onChange={(e) => setBannerCtaLabel(e.target.value)}
                    className="border-white/15 bg-[#080D19] text-white"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="bn-link" className="text-white/80">CTA Route</Label>
                  <Input
                    id="bn-link"
                    value={bannerCtaLink}
                    onChange={(e) => setBannerCtaLink(e.target.value)}
                    placeholder="/shop/chargers"
                    className="border-white/15 bg-[#080D19] text-white"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="bn-grad" className="text-white/80">Gradient Theme</Label>
                <select
                  id="bn-grad"
                  value={bannerGradient}
                  onChange={(e) => setBannerGradient(e.target.value)}
                  className="flex h-9 w-full rounded-md border border-white/15 bg-[#080D19] px-3 text-sm text-white"
                >
                  {BANNER_GRADIENT_PRESETS.map((preset) => (
                    <option key={preset.label} value={preset.value}>
                      {preset.label}
                    </option>
                  ))}
                </select>
              </div>
              <Button
                type="submit"
                disabled={busyKey === "create-banner"}
                className="w-full rounded-full bg-[#FF6538] text-white hover:bg-[#FF8A54]"
              >
                <Plus className="h-4 w-4" />{" "}
                {busyKey === "create-banner" ? "Adding..." : "Add Banner Slide"}
              </Button>
            </form>

            <div className="space-y-3 lg:col-span-7">
              {banners.length === 0 ? (
                <p className="rounded-2xl border border-[#245FFF]/25 bg-[#101A2D] p-6 text-sm text-[#9FB0CC]">
                  No custom database banners yet—the storefront is showing the 3 default AMBLAZE
                  slides. Add a slide to override them live.
                </p>
              ) : (
                banners.map((banner) => (
                  <div
                    key={banner.id}
                    className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#245FFF]/25 bg-[#101A2D] p-4"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        {banner.badge_text && (
                          <Badge className="bg-[#245FFF]/30 text-[#9FC5FF]">
                            {banner.badge_text}
                          </Badge>
                        )}
                        <strong className="truncate text-sm text-white">{banner.headline}</strong>
                      </div>
                      <p className="mt-1 text-xs text-[#9FB0CC]">
                        {banner.subtext || "No subtext"} · CTA: {banner.cta_label || "None"} (
                        {banner.cta_link || "/shop"})
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <Switch
                        checked={banner.is_active}
                        disabled={busyKey === `banner-${banner.id}`}
                        onCheckedChange={(v) => void toggleBanner(banner, v)}
                      />
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        disabled={busyKey === `del-banner-${banner.id}`}
                        aria-label="Delete banner"
                        className="text-white/60 hover:bg-white/10 hover:text-red-400"
                        onClick={() => void deleteBanner(banner.id)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </TabsContent>

          <TabsContent value="coupons" className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
            <form
              onSubmit={(e) => void createCoupon(e)}
              className="space-y-4 rounded-2xl border border-[#245FFF]/30 bg-[#101A2D] p-5 sm:p-6 lg:col-span-5"
            >
              <h2 className="flex items-center gap-2 font-display text-lg font-bold uppercase text-white">
                <Tag className="h-4 w-4 text-[#FF6538]" /> Create Coupon
              </h2>
              <div className="space-y-1.5">
                <Label htmlFor="cpn-code" className="text-white/80">Code</Label>
                <Input
                  id="cpn-code"
                  value={couponCode}
                  onChange={(e) => setCouponCode(e.target.value)}
                  placeholder="AMBLAZE10"
                  className="border-white/15 bg-[#080D19] text-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="cpn-kind" className="text-white/80">Type</Label>
                  <select
                    id="cpn-kind"
                    value={couponKind}
                    onChange={(e) => setCouponKind(e.target.value as DiscountType)}
                    className="flex h-9 w-full rounded-md border border-white/15 bg-[#080D19] px-3 text-sm text-white"
                  >
                    <option value="percentage">Percentage (%)</option>
                    <option value="fixed">Flat (₹)</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cpn-val" className="text-white/80">Discount Value</Label>
                  <Input
                    id="cpn-val"
                    type="number"
                    value={couponValue}
                    onChange={(e) => setCouponValue(e.target.value)}
                    className="border-white/15 bg-[#080D19] text-white"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="cpn-min" className="text-white/80">Min Order (₹)</Label>
                  <Input
                    id="cpn-min"
                    type="number"
                    value={couponMinOrder}
                    onChange={(e) => setCouponMinOrder(e.target.value)}
                    className="border-white/15 bg-[#080D19] text-white"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cpn-exp" className="text-white/80">Expiry Date</Label>
                  <Input
                    id="cpn-exp"
                    type="date"
                    value={couponExpiry}
                    onChange={(e) => setCouponExpiry(e.target.value)}
                    className="border-white/15 bg-[#080D19] text-white"
                  />
                </div>
              </div>
              <Button
                type="submit"
                disabled={busyKey === "create-coupon"}
                className="w-full rounded-full bg-[#245FFF] text-white hover:bg-[#4789FF]"
              >
                {busyKey === "create-coupon" ? "Creating..." : "Create Coupon"}
              </Button>
            </form>

            <div className="space-y-3 lg:col-span-7">
              {coupons.map((coupon) => (
                <div
                  key={coupon.id}
                  className="flex items-center justify-between rounded-2xl border border-[#245FFF]/25 bg-[#101A2D] p-4"
                >
                  <div>
                    <strong className="text-white">{coupon.code}</strong>
                    <p className="text-xs text-[#9FB0CC]">
                      {coupon.discount_kind === "percentage"
                        ? `${coupon.discount_value}% off`
                        : `${formatPrice(coupon.discount_value)} off`}{" "}
                      · Min {formatPrice(coupon.minimum_order_inr)} · Used {coupon.uses_count} times
                    </p>
                  </div>
                  <Switch
                    checked={coupon.is_active}
                    disabled={busyKey === `coupon-${coupon.id}`}
                    onCheckedChange={(v) => void toggleCoupon(coupon, v)}
                  />
                </div>
              ))}
            </div>
          </TabsContent>

          <TabsContent value="marketing" className="mt-6">
            <form
              onSubmit={(e) => void saveCampaignCopy(e)}
              className="max-w-xl space-y-4 rounded-2xl border border-[#245FFF]/30 bg-[#101A2D] p-5 sm:p-6"
            >
              <h2 className="flex items-center gap-2 font-display text-lg font-bold uppercase text-white">
                <Megaphone className="h-4 w-4 text-[#4789FF]" /> Homepage Campaign Copy
              </h2>
              <div className="space-y-1.5">
                <Label htmlFor="mkt-head" className="text-white/80">Campaign Headline</Label>
                <Input
                  id="mkt-head"
                  value={campaignHeadline}
                  onChange={(e) => setCampaignHeadline(e.target.value)}
                  placeholder={settingText(
                    settings.find((s) => s.setting_key === "campaign")?.value,
                    "headline",
                    "YOUR DAY DOESN'T WAIT.",
                  )}
                  className="border-white/15 bg-[#080D19] text-white"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="mkt-sub" className="text-white/80">Campaign Subhead</Label>
                <Input
                  id="mkt-sub"
                  value={campaignSubhead}
                  onChange={(e) => setCampaignSubhead(e.target.value)}
                  placeholder={settingText(
                    settings.find((s) => s.setting_key === "campaign")?.value,
                    "subhead",
                    "WHY SHOULD YOUR CHARGER?",
                  )}
                  className="border-white/15 bg-[#080D19] text-white"
                />
              </div>
              <Button
                type="submit"
                disabled={busyKey === "campaign"}
                className="rounded-full bg-[#FF6538] text-white hover:bg-[#FF8A54]"
              >
                {busyKey === "campaign" ? "Saving..." : "Save Campaign Copy"}
              </Button>
            </form>
          </TabsContent>
        </Tabs>
      </div>
    </main>
  );
}
