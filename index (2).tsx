import { useState, type FormEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, IndianRupee, Megaphone, Package, ShieldAlert, ShoppingBag, Tag } from "lucide-react";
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

export const Route = createFileRoute("/admin/")({
  head: () => ({
    meta: [
      { title: "Store Admin | AMBLAZE" },
      { name: "description", content: "AMBLAZE store administration dashboard." },
    ],
  }),
  component: AdminDashboardPage,
});

type OrderStatus = Database["public"]["Enums"]["order_status"];
type DiscountType = Database["public"]["Enums"]["discount_type"];

const ORDER_STATUSES: readonly OrderStatus[] = [
  "placed",
  "processing",
  "shipped",
  "delivered",
  "cancelled",
];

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

  const isAdmin = Boolean(adminCheckQuery.data);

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

  const settingsQuery = useQuery({
    queryKey: ["admin-settings"],
    enabled: isAdmin,
    queryFn: async () => {
      const { data, error } = await supabase.from("site_settings").select("*");
      if (error) throw error;
      return data ?? [];
    },
  });

  const [priceDrafts, setPriceDrafts] = useState<Record<string, string>>({});
  const [stockDrafts, setStockDrafts] = useState<Record<string, string>>({});

  const [couponCode, setCouponCode] = useState("");
  const [couponKind, setCouponKind] = useState<DiscountType>("percentage");
  const [couponValue, setCouponValue] = useState("10");
  const [couponMinOrder, setCouponMinOrder] = useState("0");
  const [couponExpiry, setCouponExpiry] = useState("");

  const [announcementText, setAnnouncementText] = useState("");
  const [campaignHeadline, setCampaignHeadline] = useState("");
  const [campaignSubhead, setCampaignSubhead] = useState("");

  if (loading || (user && adminCheckQuery.isPending)) {
    return (
      <main className="mx-auto w-full max-w-[1100px] px-5 py-16 text-center text-sm text-muted-foreground">
        Verifying store access...
      </main>
    );
  }

  if (!user || !isAdmin) {
    return (
      <main className="mx-auto w-full max-w-[560px] px-5 py-16 text-center">
        <ShieldAlert className="mx-auto mb-3 h-10 w-10 text-[#FF6538]" />
        <h1 className="text-2xl font-bold text-[#080D19]">Admin Access Required</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Sign in with an authorized AMBLAZE admin account to manage products, orders, coupons, and
          store settings.
        </p>
        <Button asChild className="mt-6 rounded-full bg-[#080D19] text-white">
          <Link to="/account">Go to Account Sign In</Link>
        </Button>
      </main>
    );
  }

  const products = productsQuery.data ?? [];
  const orders = ordersQuery.data ?? [];
  const coupons = couponsQuery.data ?? [];
  const settings = settingsQuery.data ?? [];

  const lowStockCount = products.filter((p) => p.stock_qty !== null && p.stock_qty <= 5).length;
  const activeOrdersCount = orders.filter(
    (o) => o.status !== "delivered" && o.status !== "cancelled",
  ).length;
  const totalRevenue = orders
    .filter((o) => o.status !== "cancelled")
    .reduce((sum, o) => sum + (o.total_inr ?? o.subtotal_inr), 0);

  async function saveProductPrice(product: Tables<"products">) {
    const raw = priceDrafts[product.id];
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed < 1) {
      toast.error("Enter a valid INR price.");
      return;
    }
    const { error } = await supabase
      .from("products")
      .update({ price_inr: Math.round(parsed) })
      .eq("id", product.id);
    if (error) {
      toast.error("Couldn't update price.");
      return;
    }
    toast.success(`Updated price for ${product.name}`);
    await queryClient.invalidateQueries({ queryKey: ["admin-products"] });
    await queryClient.invalidateQueries({ queryKey: ["catalog", "products"] });
  }

  async function saveProductStock(product: Tables<"products">) {
    const raw = stockDrafts[product.id];
    const parsed = Number(raw);
    if (!Number.isInteger(parsed) || parsed < 0) {
      toast.error("Enter a valid non-negative integer stock count.");
      return;
    }
    const { error } = await supabase.rpc("set_product_stock", {
      _product_id: product.id,
      _quantity: parsed,
      _reason: "Admin dashboard stock update",
    });
    if (error) {
      toast.error("Couldn't update stock count.");
      return;
    }
    toast.success(`Stock updated for ${product.name}`);
    await queryClient.invalidateQueries({ queryKey: ["admin-products"] });
    await queryClient.invalidateQueries({ queryKey: ["catalog", "products"] });
  }

  async function toggleProductFlag(
    product: Tables<"products">,
    field: "is_active" | "is_featured",
    value: boolean,
  ) {
    const { error } = await supabase
      .from("products")
      .update({ [field]: value })
      .eq("id", product.id);
    if (error) {
      toast.error("Couldn't update product flag.");
      return;
    }
    await queryClient.invalidateQueries({ queryKey: ["admin-products"] });
    await queryClient.invalidateQueries({ queryKey: ["catalog", "products"] });
  }

  async function updateOrderStatus(orderId: string, status: OrderStatus) {
    const { error } = await supabase.from("orders").update({ status }).eq("id", orderId);
    if (error) {
      toast.error("Couldn't update order status.");
      return;
    }
    toast.success(`Order updated to ${status}`);
    await queryClient.invalidateQueries({ queryKey: ["admin-orders"] });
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
    const { error } = await supabase.from("coupons").insert({
      code,
      discount_kind: couponKind,
      discount_value: Math.round(value),
      minimum_order_inr: Math.max(0, Math.round(minOrder)),
      expires_at: couponExpiry ? new Date(couponExpiry).toISOString() : null,
      is_active: true,
    });
    if (error) {
      toast.error("Couldn't create coupon. Check if the code already exists.");
      return;
    }
    setCouponCode("");
    toast.success(`Coupon ${code} created.`);
    await queryClient.invalidateQueries({ queryKey: ["admin-coupons"] });
  }

  async function toggleCoupon(coupon: Tables<"coupons">, next: boolean) {
    const { error } = await supabase
      .from("coupons")
      .update({ is_active: next })
      .eq("id", coupon.id);
    if (error) {
      toast.error("Couldn't update coupon.");
      return;
    }
    await queryClient.invalidateQueries({ queryKey: ["admin-coupons"] });
  }

  async function saveMarketing(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const currentAnnouncement = settings.find((s) => s.setting_key === "announcement_bar")?.value;
    const currentCampaign = settings.find((s) => s.setting_key === "campaign")?.value;

    const nextAnnouncementText =
      announcementText.trim() ||
      settingText(currentAnnouncement, "text", "YOUR EVERYDAY POWER UPGRADE STARTS HERE.");
    const nextHeadline =
      campaignHeadline.trim() || settingText(currentCampaign, "headline", "YOUR DAY DOESN'T WAIT.");
    const nextSubhead =
      campaignSubhead.trim() ||
      settingText(currentCampaign, "subhead", "WHY SHOULD YOUR CHARGER?");

    const [aRes, cRes] = await Promise.all([
      supabase.from("site_settings").upsert(
        {
          setting_key: "announcement_bar",
          is_public: true,
          value: { enabled: true, text: nextAnnouncementText },
        },
        { onConflict: "setting_key" },
      ),
      supabase.from("site_settings").upsert(
        {
          setting_key: "campaign",
          is_public: true,
          value: { headline: nextHeadline, subhead: nextSubhead },
        },
        { onConflict: "setting_key" },
      ),
    ]);

    if (aRes.error || cRes.error) {
      toast.error("Couldn't save marketing settings.");
      return;
    }
    toast.success("Storefront announcement & campaign copy updated.");
    await queryClient.invalidateQueries({ queryKey: ["admin-settings"] });
    await queryClient.invalidateQueries({ queryKey: ["catalog", "public-settings"] });
  }

  return (
    <main className="mx-auto w-full max-w-[1320px] px-5 py-10 md:py-14">
      <div className="mb-8 border-b border-border pb-6">
        <p className="eyebrow">AMBLAZE / ADMIN</p>
        <h1 className="text-3xl font-bold text-[#080D19]">Store Dashboard</h1>
      </div>

      <section className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-border bg-white p-5">
          <Package className="h-5 w-5 text-[#245FFF]" />
          <p className="mt-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Total Products
          </p>
          <strong className="mt-1 block font-display text-2xl text-[#080D19]">
            {products.length}
          </strong>
        </div>
        <div className="rounded-2xl border border-border bg-white p-5">
          <ShoppingBag className="h-5 w-5 text-[#FF6538]" />
          <p className="mt-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Active Orders
          </p>
          <strong className="mt-1 block font-display text-2xl text-[#080D19]">
            {activeOrdersCount}
          </strong>
        </div>
        <div className="rounded-2xl border border-border bg-white p-5">
          <AlertTriangle className="h-5 w-5 text-amber-500" />
          <p className="mt-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Low Stock Alerts
          </p>
          <strong className="mt-1 block font-display text-2xl text-[#080D19]">
            {lowStockCount}
          </strong>
        </div>
        <div className="rounded-2xl border border-border bg-white p-5">
          <IndianRupee className="h-5 w-5 text-emerald-600" />
          <p className="mt-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Order Value (Incl. Drafts)
          </p>
          <strong className="mt-1 block font-display text-2xl text-[#080D19]">
            {formatPrice(totalRevenue)}
          </strong>
        </div>
      </section>

      <Tabs defaultValue="products">
        <TabsList className="flex flex-wrap h-auto gap-1">
          <TabsTrigger value="products">Products</TabsTrigger>
          <TabsTrigger value="orders">Orders</TabsTrigger>
          <TabsTrigger value="coupons">Coupons</TabsTrigger>
          <TabsTrigger value="marketing">Marketing</TabsTrigger>
        </TabsList>

        <TabsContent value="products" className="mt-6 space-y-4">
          {products.map((product) => (
            <div
              key={product.id}
              className="grid grid-cols-1 gap-4 rounded-2xl border border-border bg-white p-5 lg:grid-cols-12 lg:items-center"
            >
              <div className="lg:col-span-4">
                <p className="font-semibold text-[#080D19]">{product.name}</p>
                <p className="text-xs text-muted-foreground">{product.slug}</p>
              </div>
              <div className="flex items-center gap-2 lg:col-span-3">
                <Input
                  type="number"
                  aria-label={`Price for ${product.name}`}
                  value={priceDrafts[product.id] ?? String(product.price_inr)}
                  onChange={(e) =>
                    setPriceDrafts((prev) => ({ ...prev, [product.id]: e.target.value }))
                  }
                  className="w-28"
                />
                <Button type="button" size="sm" variant="outline" onClick={() => void saveProductPrice(product)}>
                  Save ₹
                </Button>
              </div>
              <div className="flex items-center gap-2 lg:col-span-3">
                <Input
                  type="number"
                  aria-label={`Stock for ${product.name}`}
                  value={stockDrafts[product.id] ?? String(product.stock_qty ?? "")}
                  placeholder="Qty"
                  onChange={(e) =>
                    setStockDrafts((prev) => ({ ...prev, [product.id]: e.target.value }))
                  }
                  className="w-24"
                />
                <Button type="button" size="sm" variant="outline" onClick={() => void saveProductStock(product)}>
                  Set Stock
                </Button>
              </div>
              <div className="flex items-center gap-4 lg:col-span-2 lg:justify-end">
                <label className="flex items-center gap-1.5 text-xs">
                  <Switch
                    checked={product.is_active}
                    onCheckedChange={(v) => void toggleProductFlag(product, "is_active", v)}
                  />
                  Active
                </label>
                <label className="flex items-center gap-1.5 text-xs">
                  <Switch
                    checked={product.is_featured}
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
            <p className="rounded-2xl border border-border bg-white p-6 text-sm text-muted-foreground">
              No orders recorded yet.
            </p>
          ) : (
            orders.map((order) => (
              <div
                key={order.id}
                className="flex flex-col gap-4 rounded-2xl border border-border bg-white p-5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <strong className="text-[#080D19]">{order.order_number}</strong>
                    <Badge variant="outline" className="capitalize">
                      {order.payment_status}
                    </Badge>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {order.recipient_name} · {order.email} · {formatPrice(order.total_inr ?? order.subtotal_inr)}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {ORDER_STATUSES.map((status) => (
                    <Button
                      key={status}
                      type="button"
                      size="sm"
                      variant={order.status === status ? "default" : "outline"}
                      className="capitalize"
                      onClick={() => void updateOrderStatus(order.id, status)}
                    >
                      {status}
                    </Button>
                  ))}
                </div>
              </div>
            ))
          )}
        </TabsContent>

        <TabsContent value="coupons" className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form
            onSubmit={(e) => void createCoupon(e)}
            className="space-y-4 rounded-2xl border border-border bg-white p-6 lg:col-span-5"
          >
            <h2 className="flex items-center gap-2 text-lg font-bold text-[#080D19]">
              <Tag className="h-4 w-4 text-[#FF6538]" /> Create Coupon
            </h2>
            <div className="space-y-1.5">
              <Label htmlFor="cpn-code">Code</Label>
              <Input id="cpn-code" value={couponCode} onChange={(e) => setCouponCode(e.target.value)} placeholder="POWER10" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="cpn-kind">Type</Label>
                <select
                  id="cpn-kind"
                  value={couponKind}
                  onChange={(e) => setCouponKind(e.target.value as DiscountType)}
                  className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm"
                >
                  <option value="percentage">Percentage (%)</option>
                  <option value="fixed">Flat (₹)</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cpn-val">Discount Value</Label>
                <Input id="cpn-val" type="number" value={couponValue} onChange={(e) => setCouponValue(e.target.value)} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="cpn-min">Min Order (₹)</Label>
                <Input id="cpn-min" type="number" value={couponMinOrder} onChange={(e) => setCouponMinOrder(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cpn-exp">Expiry Date</Label>
                <Input id="cpn-exp" type="date" value={couponExpiry} onChange={(e) => setCouponExpiry(e.target.value)} />
              </div>
            </div>
            <Button type="submit" className="rounded-full bg-[#080D19] text-white">
              Create Coupon
            </Button>
          </form>

          <div className="space-y-3 lg:col-span-7">
            {coupons.map((coupon) => (
              <div
                key={coupon.id}
                className="flex items-center justify-between rounded-2xl border border-border bg-white p-4"
              >
                <div>
                  <strong className="text-[#080D19]">{coupon.code}</strong>
                  <p className="text-xs text-muted-foreground">
                    {coupon.discount_kind === "percentage"
                      ? `${coupon.discount_value}% off`
                      : `${formatPrice(coupon.discount_value)} off`}{" "}
                    · Min {formatPrice(coupon.minimum_order_inr)} · Used {coupon.uses_count} times
                  </p>
                </div>
                <Switch
                  checked={coupon.is_active}
                  onCheckedChange={(v) => void toggleCoupon(coupon, v)}
                />
              </div>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="marketing" className="mt-6">
          <form
            onSubmit={(e) => void saveMarketing(e)}
            className="max-w-xl space-y-4 rounded-2xl border border-border bg-white p-6"
          >
            <h2 className="flex items-center gap-2 text-lg font-bold text-[#080D19]">
              <Megaphone className="h-4 w-4 text-[#245FFF]" /> Announcement Bar &amp; Campaign Copy
            </h2>
            <div className="space-y-1.5">
              <Label htmlFor="mkt-bar">Announcement Bar Text</Label>
              <Input
                id="mkt-bar"
                value={announcementText}
                onChange={(e) => setAnnouncementText(e.target.value)}
                placeholder={settingText(
                  settings.find((s) => s.setting_key === "announcement_bar")?.value,
                  "text",
                  "YOUR EVERYDAY POWER UPGRADE STARTS HERE.",
                )}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="mkt-head">Campaign Headline</Label>
              <Input
                id="mkt-head"
                value={campaignHeadline}
                onChange={(e) => setCampaignHeadline(e.target.value)}
                placeholder={settingText(
                  settings.find((s) => s.setting_key === "campaign")?.value,
                  "headline",
                  "YOUR DAY DOESN'T WAIT.",
                )}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="mkt-sub">Campaign Subhead</Label>
              <Input
                id="mkt-sub"
                value={campaignSubhead}
                onChange={(e) => setCampaignSubhead(e.target.value)}
                placeholder={settingText(
                  settings.find((s) => s.setting_key === "campaign")?.value,
                  "subhead",
                  "WHY SHOULD YOUR CHARGER?",
                )}
              />
            </div>
            <Button type="submit" className="rounded-full bg-[#FF6538] hover:bg-[#FF8A54] text-white">
              Save Storefront Copy
            </Button>
          </form>
        </TabsContent>
      </Tabs>
    </main>
  );
}
