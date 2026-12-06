import { useMemo, useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Copy,
  CreditCard,
  Download,
  Eye,
  EyeOff,
  IndianRupee,
  KeyRound,
  LayoutDashboard,
  Lock,
  LogOut,
  Mail,
  MapPin,
  Megaphone,
  MessageSquare,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Tag,
  Trash2,
  TrendingUp,
  Truck,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import type { Database, Json, Tables } from "@/integrations/supabase/types";
import { formatPrice, productImage, settingText } from "@/lib/catalog";
import { hasAdminMfaAssurance } from "@/lib/security-guards";
import type { PromotionalBanner } from "@/components/storefront/top-banner-slider";
import { AdminWarrantiesTab } from "@/components/admin/warranties-tab";
import {
  AdminProductStudio,
  type AdminProductWithImages,
  type ProductStudioMode,
} from "@/components/admin/product-studio";
import {
  exportRowsToCsv,
  readJsonField,
  readJsonObject,
} from "@/components/admin/admin-utils";

export const Route = createFileRoute("/admin/")({
  head: () => ({
    meta: [
      { title: "AMBLAZE | Operations Command Console" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: AdminVaultRoute,
});

type OrderStatus = Database["public"]["Enums"]["order_status"];
type DiscountType = Database["public"]["Enums"]["discount_type"];
type StockFilter = "all" | "in-stock" | "low-stock" | "critical" | "out-of-stock";
type AdminSection =
  | "overview"
  | "products"
  | "orders"
  | "warranties"
  | "reviews"
  | "banners"
  | "coupons"
  | "activity";
type VaultStage = "credentials" | "mfa-enroll" | "mfa-verify" | "unlocked";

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

type ReviewWithProduct = Tables<"reviews"> & {
  reviewer_name?: string | null;
  products: { name: string; slug: string } | null;
};

type OrderWithItems = Tables<"orders"> & {
  delivered_at?: string | null;
  order_items: Tables<"order_items">[];
  payments: Pick<Tables<"payments">, "id" | "gateway" | "gateway_reference" | "status">[];
};

function stockHealthPill(qty: number | null): { label: string; className: string } {
  if (qty === null) return { label: "Unset", className: "bg-slate-500/20 text-slate-300" };
  if (qty <= 0) return { label: "Out of Stock", className: "bg-red-500/20 text-red-300" };
  if (qty <= 2) return { label: `Critical (${qty})`, className: "bg-red-500/20 text-red-300" };
  if (qty <= 5) return { label: `Low (${qty})`, className: "bg-amber-500/20 text-amber-300" };
  return { label: `In Stock (${qty})`, className: "bg-emerald-500/20 text-emerald-300" };
}

function AdminVaultRoute() {
  const [stage, setStage] = useState<VaultStage>("credentials");
  const [adminEmail, setAdminEmail] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [authBusy, setAuthBusy] = useState(false);

  const [factorId, setFactorId] = useState<string>("");
  const [qrCodeSvg, setQrCodeSvg] = useState<string>("");
  const [totpSecret, setTotpSecret] = useState<string>("");
  const [totpCode, setTotpCode] = useState<string>("");

  async function handleCredentialsSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanedEmail = adminEmail.trim().toLocaleLowerCase();
    if (!cleanedEmail || !adminPassword) {
      toast.error("Enter both your admin email and password.");
      return;
    }

    setAuthBusy(true);

    // Relies on Supabase Auth's native cryptographic brute-force & IP rate-limiting
    const { data: signInData, error: signInError } = await supabase.auth.signInWithPassword({
      email: cleanedEmail,
      password: adminPassword,
    });

    if (signInError || !signInData.user) {
      setAuthBusy(false);
      setAdminPassword("");
      toast.error(signInError?.message ?? "Invalid admin credentials.");
      return;
    }

    // Strict server-enforced DB role verification via public.has_role
    const { data: roleOk, error: roleError } = await supabase.rpc("has_role", {
      _role: "admin",
      _user_id: signInData.user.id,
    });

    if (roleError || roleOk !== true) {
      setAuthBusy(false);
      setAdminPassword("");
      toast.error("This account does not have administrator privileges.");
      return;
    }

    // Mandatory Authenticator App 2FA (TOTP)
    const { data: factorsData, error: factorsError } = await supabase.auth.mfa.listFactors();
    if (factorsError) {
      setAuthBusy(false);
      toast.error(`Authenticator check failed: ${factorsError.message}`);
      return;
    }

    const verifiedTotp = factorsData.totp.find((factor) => factor.status === "verified");
    if (verifiedTotp) {
      setFactorId(verifiedTotp.id);
      setTotpCode("");
      setAuthBusy(false);
      setStage("mfa-verify");
      return;
    }

    const staleUnverified = factorsData.all.filter(
      (factor) => factor.factor_type === "totp" && factor.status === "unverified",
    );
    for (const stale of staleUnverified) {
      await supabase.auth.mfa.unenroll({ factorId: stale.id });
    }

    const { data: enrollData, error: enrollError } = await supabase.auth.mfa.enroll({
      factorType: "totp",
      friendlyName: "AMBLAZE Admin Authenticator",
    });

    setAuthBusy(false);
    if (enrollError || !enrollData) {
      toast.error(
        `Authenticator setup error: ${enrollError?.message ?? "Enable TOTP MFA in Supabase Auth settings."}`,
      );
      return;
    }

    setFactorId(enrollData.id);
    setQrCodeSvg(enrollData.totp.qr_code);
    setTotpSecret(enrollData.totp.secret);
    setTotpCode("");
    setStage("mfa-enroll");
  }

  async function handleTotpVerify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = totpCode.replace(/\s+/g, "");
    if (!/^\d{6}$/.test(code)) {
      toast.error("Enter the 6-digit code from your Authenticator app.");
      return;
    }

    setAuthBusy(true);
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
    setAuthBusy(false);
    if (error) {
      setTotpCode("");
      toast.error("Incorrect authenticator code. Try the current 6-digit code.");
      return;
    }

    const { data: assuranceData, error: assuranceError } =
      await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (assuranceError || !hasAdminMfaAssurance(assuranceData.currentLevel)) {
      setTotpCode("");
      toast.error("Authenticator verification is required to unlock admin access.");
      return;
    }

    setAdminPassword("");
    setTotpCode("");
    setStage("unlocked");
    toast.success("Verified. Welcome to AMBLAZE Operations Console.");
  }

  if (stage === "credentials") {
    return (
      <main className="flex min-h-[85vh] items-center justify-center bg-[#060A13] px-4 py-14 text-white">
        <div className="w-full max-w-md rounded-3xl border border-white/10 bg-[#0E1626] p-8 shadow-2xl shadow-black/50">
          <div className="mb-6 flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#245FFF]/40 bg-[#245FFF]/15 px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-[#9FC5FF]">
              <Lock className="h-3 w-3 text-[#FF6538]" /> Step 1 of 2
            </span>
            <span className="text-[11px] font-medium text-slate-400">AMBLAZE Vault</span>
          </div>

          <h1 className="font-display text-2xl font-bold tracking-tight text-white">
            Operations Sign In
          </h1>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
            Protected by Supabase Auth rate-limiting, PostgreSQL role RLS, and Authenticator 2FA.
          </p>

          <form onSubmit={(e) => void handleCredentialsSubmit(e)} className="mt-6 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="vault-email" className="text-xs text-slate-300">
                Admin Email
              </Label>
              <Input
                id="vault-email"
                type="email"
                autoComplete="username"
                value={adminEmail}
                onChange={(e) => setAdminEmail(e.target.value)}
                placeholder="admin@domain.com"
                className="h-11 rounded-xl border-white/10 bg-[#060A13] text-white placeholder:text-slate-600 focus-visible:ring-[#245FFF]"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="vault-password" className="text-xs text-slate-300">
                Password
              </Label>
              <Input
                id="vault-password"
                type="password"
                autoComplete="current-password"
                value={adminPassword}
                onChange={(e) => setAdminPassword(e.target.value)}
                placeholder="••••••••••••"
                className="h-11 rounded-xl border-white/10 bg-[#060A13] text-white placeholder:text-slate-600 focus-visible:ring-[#245FFF]"
              />
            </div>
            <Button
              type="submit"
              disabled={authBusy}
              className="mt-2 h-11 w-full rounded-xl bg-[#FF6538] font-semibold text-white hover:bg-[#FF8A54]"
            >
              {authBusy ? "Authenticating..." : "Continue to Authenticator"}
            </Button>
          </form>
        </div>
      </main>
    );
  }

  if (stage === "mfa-enroll" || stage === "mfa-verify") {
    return (
      <main className="flex min-h-[85vh] items-center justify-center bg-[#060A13] px-4 py-14 text-white">
        <form
          onSubmit={(e) => void handleTotpVerify(e)}
          className="w-full max-w-md space-y-5 rounded-3xl border border-white/10 bg-[#0E1626] p-8 shadow-2xl shadow-black/50"
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-emerald-300">
              <Smartphone className="h-3 w-3" /> Step 2 of 2
            </span>
            <span className="text-[11px] text-slate-400">TOTP 2FA</span>
          </div>

          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-white">
              {stage === "mfa-enroll" ? "Link Authenticator App" : "Enter 6-Digit Code"}
            </h1>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
              {stage === "mfa-enroll"
                ? "Scan this QR code in Google Authenticator or Authy, then enter the 6-digit code below."
                : "Open your Authenticator app and enter the current 6-digit verification code."}
            </p>
          </div>

          {stage === "mfa-enroll" && qrCodeSvg && (
            <div className="space-y-3 rounded-2xl bg-white p-4 text-center text-[#080D19]">
              <img src={qrCodeSvg} alt="Authenticator QR" className="mx-auto h-44 w-44 object-contain" />
              {totpSecret && (
                <div className="rounded-lg bg-slate-100 px-3 py-2 text-[11px]">
                  <span className="block text-slate-500">Manual setup key:</span>
                  <code className="break-all font-mono font-bold tracking-wider">{totpSecret}</code>
                </div>
              )}
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="totp-code" className="text-xs text-slate-300">
              Authenticator Code
            </Label>
            <div className="relative flex items-center">
              <KeyRound className="pointer-events-none absolute left-3.5 h-4 w-4 text-slate-500" />
              <Input
                id="totp-code"
                inputMode="numeric"
                maxLength={6}
                autoFocus
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ""))}
                placeholder="000000"
                className="h-12 rounded-xl border-white/10 bg-[#060A13] pl-10 text-center font-mono text-lg tracking-[0.35em] text-white"
              />
            </div>
          </div>

          <Button
            type="submit"
            disabled={authBusy}
            className="h-11 w-full rounded-xl bg-[#245FFF] font-semibold text-white hover:bg-[#4789FF]"
          >
            <ShieldCheck className="h-4 w-4" /> {authBusy ? "Verifying..." : "Verify & Unlock Console"}
          </Button>
        </form>
      </main>
    );
  }

  return (
    <UnlockedAdminConsole
      adminEmail={adminEmail}
      onLockVault={() => {
        setStage("credentials");
        setAdminPassword("");
        setTotpCode("");
      }}
    />
  );
}

function UnlockedAdminConsole({
  adminEmail,
  onLockVault,
}: {
  adminEmail: string;
  onLockVault: () => void;
}) {
  const queryClient = useQueryClient();
  const [section, setSection] = useState<AdminSection>("overview");

  // Full Product Studio state
  const [studioState, setStudioState] = useState<{
    open: boolean;
    mode: ProductStudioMode;
    product: AdminProductWithImages | null;
  }>({ open: false, mode: "create", product: null });

  const categoriesQuery = useQuery({
    queryKey: ["admin-categories"],
    queryFn: async () => {
      const { data, error } = await supabase.from("categories").select("*").order("sort_order");
      if (error) throw error;
      return data ?? [];
    },
  });

  const productsQuery = useQuery<AdminProductWithImages[]>({
    queryKey: ["admin-products"],
    staleTime: 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("products")
        .select("*, product_images(*)")
        .order("sort_order");
      if (error) throw error;
      return (data ?? []) as AdminProductWithImages[];
    },
  });

  const ordersQuery = useQuery<OrderWithItems[]>({
    queryKey: ["admin-orders"],
    staleTime: 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("orders")
        .select("*, order_items(*), payments(id, gateway, gateway_reference, status)")
        .order("placed_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as OrderWithItems[];
    },
  });

  const reviewsQuery = useQuery<ReviewWithProduct[]>({
    queryKey: ["admin-reviews"],
    staleTime: 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("reviews")
        .select("*, products(name, slug)")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as ReviewWithProduct[];
    },
  });

  const couponsQuery = useQuery({
    queryKey: ["admin-coupons"],
    staleTime: 0,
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
    staleTime: 0,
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

  const movementsQuery = useQuery({
    queryKey: ["admin-movements"],
    staleTime: 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("inventory_movements")
        .select("*, products(name, slug)")
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return (data ?? []) as (Tables<"inventory_movements"> & {
        products: { name: string; slug: string } | null;
      })[];
    },
  });

  const subscribersQuery = useQuery({
    queryKey: ["admin-subscribers"],
    staleTime: 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("newsletter_subscribers")
        .select("*")
        .order("subscribed_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return data ?? [];
    },
  });

  const settingsQuery = useQuery({
    queryKey: ["admin-settings"],
    staleTime: 0,
    queryFn: async () => {
      const { data, error } = await supabase.from("site_settings").select("*");
      if (error) throw error;
      return data ?? [];
    },
  });

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [productSearch, setProductSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [stockFilter, setStockFilter] = useState<StockFilter>("all");
  const [orderSearch, setOrderSearch] = useState("");
  const [orderStatusFilter, setOrderStatusFilter] = useState<"all" | OrderStatus>("all");
  const [reviewFilter, setReviewFilter] = useState<"all" | "pending" | "published">("all");

  const [priceDrafts, setPriceDrafts] = useState<Record<string, string>>({});
  const [stockDrafts, setStockDrafts] = useState<Record<string, string>>({});
  const [deliveredDateDrafts, setDeliveredDateDrafts] = useState<Record<string, string>>({});
  const [courierDrafts, setCourierDrafts] = useState<
    Record<string, { courier: string; tracking: string }>
  >({});

  // Coupons / Banners / Campaign state
  const [couponCode, setCouponCode] = useState("");
  const [couponKind, setCouponKind] = useState<DiscountType>("percentage");
  const [couponValue, setCouponValue] = useState("10");
  const [couponMinOrder, setCouponMinOrder] = useState("0");
  const [couponExpiry, setCouponExpiry] = useState("");

  const [bannerBadge, setBannerBadge] = useState("FLASH DEAL");
  const [bannerHeadline, setBannerHeadline] = useState("Use AMBLAZE10 for 10% OFF Launch Offer");
  const [bannerSubtext, setBannerSubtext] = useState("Free Express Shipping on orders over ₹999");
  const [bannerCtaLabel, setBannerCtaLabel] = useState("Shop Now");
  const [bannerCtaLink, setBannerCtaLink] = useState("/shop");
  const [bannerGradient, setBannerGradient] = useState<string>(BANNER_GRADIENT_PRESETS[0].value);

  const [campaignHeadline, setCampaignHeadline] = useState("");
  const [campaignSubhead, setCampaignSubhead] = useState("");

  const categories = categoriesQuery.data ?? [];
  const products = productsQuery.data ?? [];
  const orders = ordersQuery.data ?? [];
  const reviews = reviewsQuery.data ?? [];
  const coupons = couponsQuery.data ?? [];
  const banners = bannersQuery.data ?? [];
  const movements = movementsQuery.data ?? [];
  const subscribers = subscribersQuery.data ?? [];
  const settings = settingsQuery.data ?? [];

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryFilter !== "all" && p.category_id !== categoryFilter) return false;
      if (q && !`${p.name} ${p.slug}`.toLowerCase().includes(q)) return false;
      if (stockFilter === "in-stock") return p.stock_qty !== null && p.stock_qty >= 6;
      if (stockFilter === "low-stock")
        return p.stock_qty !== null && p.stock_qty >= 3 && p.stock_qty <= 5;
      if (stockFilter === "critical") return p.stock_qty === 1 || p.stock_qty === 2;
      if (stockFilter === "out-of-stock") return p.stock_qty === 0;
      return true;
    });
  }, [products, categoryFilter, productSearch, stockFilter]);

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return orders.filter((o) => {
      if (orderStatusFilter !== "all" && o.status !== orderStatusFilter) return false;
      if (!q) return true;
      return `${o.order_number} ${o.recipient_name} ${o.email} ${o.phone}`
        .toLowerCase()
        .includes(q);
    });
  }, [orders, orderSearch, orderStatusFilter]);

  const filteredReviews = useMemo(() => {
    if (reviewFilter === "pending") return reviews.filter((r) => !r.is_published);
    if (reviewFilter === "published") return reviews.filter((r) => r.is_published);
    return reviews;
  }, [reviews, reviewFilter]);

  // KPI metrics
  const paidRevenue = orders
    .filter((o) => o.payment_status === "paid" && o.status !== "cancelled")
    .reduce((sum, o) => sum + (o.total_inr ?? o.subtotal_inr), 0);
  const activeOrdersCount = orders.filter(
    (o) => o.status === "placed" || o.status === "processing" || o.status === "shipped",
  ).length;
  const deliveredOrders = orders.filter((o) => o.status === "delivered").length;
  const criticalOrLowStock = products.filter(
    (p) => p.stock_qty !== null && p.stock_qty <= 5,
  ).length;
  const pendingReviewsCount = reviews.filter((r) => !r.is_published).length;

  async function syncStorefront() {
    setBusyKey("refresh");
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["admin-products"] }),
      queryClient.invalidateQueries({ queryKey: ["admin-orders"] }),
      queryClient.invalidateQueries({ queryKey: ["admin-warranties"] }),
      queryClient.invalidateQueries({ queryKey: ["admin-reviews"] }),
      queryClient.invalidateQueries({ queryKey: ["admin-coupons"] }),
      queryClient.invalidateQueries({ queryKey: ["admin-banners"] }),
      queryClient.invalidateQueries({ queryKey: ["admin-movements"] }),
      queryClient.invalidateQueries({ queryKey: ["admin-subscribers"] }),
      queryClient.invalidateQueries({ queryKey: ["catalog", "products"] }),
      queryClient.invalidateQueries({ queryKey: ["catalog", "promotional-banners"] }),
      queryClient.invalidateQueries({ queryKey: ["catalog", "public-settings"] }),
    ]);
    setBusyKey(null);
    toast.success("Storefront & console synced live.");
  }

  function openProductStudio(mode: ProductStudioMode, product: AdminProductWithImages | null = null) {
    setSection("products");
    setStudioState({ open: true, mode, product });
  }

  async function updateProductPrice(product: AdminProductWithImages, rawPrice: string) {
    const parsed = Number(rawPrice);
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
    if (error || !data?.length) {
      toast.error(error?.message ?? "Price update blocked.");
      return;
    }
    toast.success(`Updated ${product.name} to ${formatPrice(Math.round(parsed))}`);
    await syncStorefront();
  }

  async function updateProductStock(product: AdminProductWithImages, nextQty: number) {
    const prevQty = product.stock_qty ?? 0;
    const safeQty = Math.max(0, Math.round(nextQty));
    const delta = safeQty - prevQty;
    setBusyKey(`stock-${product.id}`);
    const { data, error } = await supabase
      .from("products")
      .update({ stock_qty: safeQty })
      .eq("id", product.id)
      .select("id");
    if (error || !data?.length) {
      setBusyKey(null);
      toast.error(error?.message ?? "Stock update blocked.");
      return;
    }
    if (delta !== 0) {
      const { data: userData } = await supabase.auth.getUser();
      await supabase.from("inventory_movements").insert({
        product_id: product.id,
        quantity_delta: delta,
        reason: `Admin stock update: ${product.name} (${prevQty} → ${safeQty})`,
        performed_by: userData.user?.id ?? null,
      });
    }
    setBusyKey(null);
    setStockDrafts((prev) => ({ ...prev, [product.id]: String(safeQty) }));
    toast.success(`${product.name} stock set to ${safeQty}`);
    await syncStorefront();
  }

  async function toggleProductActive(product: AdminProductWithImages) {
    setBusyKey(`active-${product.id}`);
    const { error } = await supabase
      .from("products")
      .update({ is_active: !product.is_active })
      .eq("id", product.id);
    setBusyKey(null);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(product.is_active ? "Product moved to Draft." : "Product published Live!");
    await syncStorefront();
  }

  async function deleteProduct(product: AdminProductWithImages) {
    if (!window.confirm(`Permanently delete "${product.name}"?`)) return;
    setBusyKey(`del-${product.id}`);
    const { error } = await supabase.from("products").delete().eq("id", product.id);
    setBusyKey(null);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Product deleted.");
    await syncStorefront();
  }

  async function updateOrderStatus(order: OrderWithItems, nextStatus: OrderStatus) {
    setBusyKey(`order-${order.id}`);
    const updatePayload =
      nextStatus === "delivered"
        ? { status: nextStatus, delivered_at: order.delivered_at ?? new Date().toISOString() }
        : { status: nextStatus };
    const { data, error } = await supabase
      .from("orders")
      .update(updatePayload as never)
      .eq("id", order.id)
      .select("id");
    setBusyKey(null);
    if (error || !data?.length) {
      toast.error(error?.message ?? "Order update blocked.");
      return;
    }

    if (
      order.payment_status === "paid" &&
      order.status !== "cancelled" &&
      nextStatus === "cancelled"
    ) {
      toast.success(`Order ${order.order_number} cancelled — stock restored!`);
    } else {
      toast.success(`Order ${order.order_number} updated to ${nextStatus}.`);
    }
    await syncStorefront();
  }

  async function updateOrderDeliveredAt(order: OrderWithItems, dateValue: string) {
    const cleaned = dateValue.trim();
    if (!cleaned) {
      toast.error("Pick a delivery date first.");
      return;
    }
    setBusyKey(`delivered-${order.id}`);
    try {
      const isoDate = new Date(`${cleaned}T12:00:00.000Z`).toISOString();
      const { data, error } = await supabase
        .from("orders")
        .update({ delivered_at: isoDate } as never)
        .eq("id", order.id)
        .select("id");
      if (error || !data?.length) {
        toast.error(error?.message ?? "Could not save delivery date.");
        return;
      }
      setDeliveredDateDrafts((prev) => ({ ...prev, [order.id]: cleaned }));
      toast.success(`Delivery date saved for ${order.order_number}.`);
      await syncStorefront();
    } finally {
      setBusyKey(null);
    }
  }

  async function saveOrderFulfillment(order: OrderWithItems) {
    const draft = courierDrafts[order.id];
    const courier = (draft?.courier ?? readJsonField(order.shipping_address, "courier_name")).trim();
    const tracking = (
      draft?.tracking ?? readJsonField(order.shipping_address, "tracking_number")
    ).trim();
    if (!courier && !tracking) {
      toast.error("Enter a courier name or tracking number first.");
      return;
    }
    setBusyKey(`ship-${order.id}`);
    const nextAddress = {
      ...readJsonObject(order.shipping_address),
      courier_name: courier,
      tracking_number: tracking,
    };
    const { error } = await supabase
      .from("orders")
      .update({ shipping_address: nextAddress })
      .eq("id", order.id);
    setBusyKey(null);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(`Fulfillment tracking saved for ${order.order_number}.`);
    await syncStorefront();
  }

  async function toggleReview(review: ReviewWithProduct, next: boolean) {
    setBusyKey(`rev-${review.id}`);
    const { error } = await supabase
      .from("reviews")
      .update({ is_published: next })
      .eq("id", review.id);
    setBusyKey(null);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(next ? "Review published live!" : "Review hidden from storefront.");
    await syncStorefront();
  }

  async function deleteReview(reviewId: string) {
    setBusyKey(`revdel-${reviewId}`);
    const { error } = await supabase.from("reviews").delete().eq("id", reviewId);
    setBusyKey(null);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Review deleted.");
    await syncStorefront();
  }

  async function createCoupon(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = couponCode.trim().toUpperCase();
    const value = Number(couponValue);
    const minOrder = Number(couponMinOrder) || 0;
    if (!code || !Number.isFinite(value) || value <= 0) {
      toast.error("Enter a valid coupon code and discount value.");
      return;
    }
    setBusyKey("create-coupon");
    const { data, error } = await supabase
      .from("coupons")
      .insert({
        code,
        discount_kind: couponKind,
        discount_value: Math.round(value),
        minimum_order_inr: Math.max(0, Math.round(minOrder)),
        expires_at: couponExpiry ? new Date(`${couponExpiry}T23:59:59Z`).toISOString() : null,
        is_active: true,
      })
      .select("id");
    setBusyKey(null);
    if (error || !data?.length) {
      toast.error(error?.message ?? "Coupon creation blocked. Check admin RLS policy.");
      return;
    }
    setCouponCode("");
    toast.success(`Coupon ${code} created!`);
    await syncStorefront();
  }

  async function toggleCoupon(coupon: Tables<"coupons">) {
    setBusyKey(`coup-${coupon.id}`);
    const { error } = await supabase
      .from("coupons")
      .update({ is_active: !coupon.is_active })
      .eq("id", coupon.id);
    setBusyKey(null);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(`Coupon ${coupon.code} ${coupon.is_active ? "paused" : "activated"}.`);
    await syncStorefront();
  }

  async function deleteCoupon(couponId: string) {
    setBusyKey(`coupdel-${couponId}`);
    const { error } = await supabase.from("coupons").delete().eq("id", couponId);
    setBusyKey(null);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Coupon deleted.");
    await syncStorefront();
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
      badge_text: bannerBadge.trim() || "PROMO",
      headline: bannerHeadline.trim(),
      subtext: bannerSubtext.trim(),
      cta_label: bannerCtaLabel.trim() || "Shop Now",
      cta_link: bannerCtaLink.trim() || "/shop",
      bg_gradient: bannerGradient,
      is_active: true,
      sort_order: banners.length + 1,
    });
    setBusyKey(null);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Announcement banner published live!");
    await syncStorefront();
  }

  async function toggleBanner(banner: PromotionalBanner) {
    setBusyKey(`ban-${banner.id}`);
    const client = supabase as unknown as BannersTableClient;
    const { error } = await client
      .from("promotional_banners")
      .update({ is_active: !banner.is_active })
      .eq("id", banner.id);
    setBusyKey(null);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(banner.is_active ? "Banner hidden." : "Banner live!");
    await syncStorefront();
  }

  async function deleteBanner(bannerId: string) {
    setBusyKey(`bandel-${bannerId}`);
    const client = supabase as unknown as BannersTableClient;
    const { error } = await client.from("promotional_banners").delete().eq("id", bannerId);
    setBusyKey(null);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Banner deleted.");
    await syncStorefront();
  }

  async function saveCampaignCopy(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const existing = settings.find((s) => s.setting_key === "campaign")?.value;
    const nextHeadline =
      campaignHeadline.trim() || settingText(existing, "headline", "YOUR DAY DOESN'T WAIT.");
    const nextSubhead =
      campaignSubhead.trim() || settingText(existing, "subhead", "WHY SHOULD YOUR CHARGER?");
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
      toast.error(error.message);
      return;
    }
    toast.success("Homepage campaign copy updated live!");
    await syncStorefront();
  }

  function handleExportOrdersCsv() {
    exportRowsToCsv(
      `amblaze-orders-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        "Order Number",
        "Placed At",
        "Status",
        "Payment Status",
        "Customer",
        "Email",
        "Phone",
        "City",
        "State",
        "PIN",
        "Coupon",
        "Total INR",
        "Delivered At",
        "Courier",
        "Tracking No",
      ],
      filteredOrders.map((o) => [
        o.order_number,
        o.placed_at,
        o.status,
        o.payment_status,
        o.recipient_name,
        o.email,
        o.phone,
        readJsonField(o.shipping_address, "city"),
        readJsonField(o.shipping_address, "state"),
        readJsonField(o.shipping_address, "postal_code"),
        o.coupon_code ?? "",
        o.total_inr ?? o.subtotal_inr,
        o.delivered_at ?? "",
        readJsonField(o.shipping_address, "courier_name"),
        readJsonField(o.shipping_address, "tracking_number"),
      ]),
    );
    toast.success(`Exported ${filteredOrders.length} orders to CSV.`);
  }

  function handleExportInventoryCsv() {
    exportRowsToCsv(
      `amblaze-inventory-${new Date().toISOString().slice(0, 10)}.csv`,
      ["Name", "Slug", "Price INR", "Stock Qty", "Status", "Featured"],
      filteredProducts.map((p) => [
        p.name,
        p.slug,
        p.price_inr,
        p.stock_qty ?? 0,
        p.is_active ? "Live" : "Draft",
        p.is_featured ? "Yes" : "No",
      ]),
    );
    toast.success(`Exported ${filteredProducts.length} products to CSV.`);
  }

  const navItems: {
    id: AdminSection;
    label: string;
    icon: typeof LayoutDashboard;
    badge?: number | undefined;
  }[] = [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    {
      id: "products",
      label: "Products & Inventory",
      icon: Package,
      badge: criticalOrLowStock || undefined,
    },
    { id: "orders", label: "Orders", icon: ShoppingBag, badge: activeOrdersCount || undefined },
    { id: "warranties", label: "Warranties", icon: ShieldCheck },
    { id: "reviews", label: "Reviews", icon: MessageSquare, badge: pendingReviewsCount || undefined },
    { id: "banners", label: "Banners & Copy", icon: Megaphone },
    { id: "coupons", label: "Coupons", icon: Tag },
    { id: "activity", label: "Audit & Leads", icon: Activity },
  ];

  const existingCampaign = settings.find((s) => s.setting_key === "campaign")?.value;

  return (
    <main className="min-h-screen bg-[#060A13] text-white">
      {/* Top Operations Command Header */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#080D19]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1520px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <img
              src="/amblaze-logo.png"
              alt="AMBLAZE"
              className="h-6 w-auto object-contain sm:h-7"
            />
            <span className="hidden h-5 w-px bg-white/15 sm:block" />
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-display text-sm font-bold tracking-tight sm:text-base">
                  Operations Console
                </h1>
                <span className="hidden items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300 sm:inline-flex">
                  <ShieldCheck className="h-3 w-3" /> MFA Unlocked
                </span>
              </div>
              <p className="text-[11px] text-slate-400">{adminEmail}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              onClick={() => openProductStudio("create", null)}
              className="h-9 rounded-xl bg-[#FF6538] px-4 text-xs font-bold text-white shadow-md shadow-[#FF6538]/20 hover:bg-[#FF8A54]"
            >
              <Plus className="h-4 w-4" /> Add Product
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busyKey === "refresh"}
              onClick={() => void syncStorefront()}
              className="h-9 rounded-xl border-white/15 bg-[#101A2D] px-3 text-xs text-slate-200 hover:bg-white/10"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${busyKey === "refresh" ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline">Sync</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onLockVault}
              className="h-9 rounded-xl border-red-500/30 bg-red-500/10 px-3 text-xs text-red-300 hover:bg-red-500/20"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Lock</span>
            </Button>
          </div>
        </div>
      </header>

      <div className="mx-auto flex max-w-[1520px] flex-col lg:flex-row">
        {/* Fixed Operations Sidebar (Desktop) / Scrollable Bar (Mobile) */}
        <aside className="border-b border-white/10 bg-[#080D19] lg:min-h-[calc(100vh-64px)] lg:w-64 lg:shrink-0 lg:border-b-0 lg:border-r">
          <nav
            aria-label="Admin sections"
            className="flex gap-1.5 overflow-x-auto p-3 lg:sticky lg:top-[64px] lg:flex-col lg:p-4"
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSection(item.id);
                    if (studioState.open) {
                      setStudioState({ open: false, mode: "create", product: null });
                    }
                  }}
                  className={`flex shrink-0 items-center justify-between gap-2.5 rounded-xl px-3.5 py-2.5 text-xs font-semibold transition ${
                    active
                      ? "bg-[#245FFF] text-white shadow-lg shadow-[#245FFF]/25"
                      : "text-slate-300 hover:bg-white/5 hover:text-white"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {item.badge !== undefined && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        active ? "bg-white/20 text-white" : "bg-[#FF6538]/20 text-[#FF8A54]"
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Main Workspace Canvas */}
        <section className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">
          {/* FULL PRODUCT STUDIO VIEW */}
          {section === "products" && studioState.open ? (
            <AdminProductStudio
              mode={studioState.mode}
              initialProduct={studioState.product}
              categories={categories}
              nextSortOrder={products.length + 1}
              onBack={() => setStudioState({ open: false, mode: "create", product: null })}
              onSaved={syncStorefront}
            />
          ) : (
            <>
              {/* OVERVIEW */}
              {section === "overview" && (
                <div className="space-y-6">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#245FFF]">
                      Command Overview
                    </p>
                    <h2 className="mt-1 font-display text-2xl font-bold text-white">
                      Storefront Operations Pulse
                    </h2>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    <div className="rounded-2xl border border-white/10 bg-[#0E1626] p-5">
                      <div className="flex items-center justify-between text-xs font-semibold text-slate-400">
                        <span>Gross Paid Revenue</span>
                        <IndianRupee className="h-4 w-4 text-emerald-400" />
                      </div>
                      <strong className="mt-2.5 block font-display text-2xl text-white">
                        {formatPrice(paidRevenue)}
                      </strong>
                      <p className="mt-1 text-[11px] text-slate-400">
                        {deliveredOrders} delivered orders
                      </p>
                    </div>

                    <div className="rounded-2xl border border-white/10 bg-[#0E1626] p-5">
                      <div className="flex items-center justify-between text-xs font-semibold text-slate-400">
                        <span>Active Orders</span>
                        <TrendingUp className="h-4 w-4 text-[#245FFF]" />
                      </div>
                      <strong className="mt-2.5 block font-display text-2xl text-white">
                        {activeOrdersCount}
                      </strong>
                      <p className="mt-1 text-[11px] text-slate-400">
                        {orders.length} total orders recorded
                      </p>
                    </div>

                    <div className="rounded-2xl border border-white/10 bg-[#0E1626] p-5">
                      <div className="flex items-center justify-between text-xs font-semibold text-slate-400">
                        <span>Low / Out Stock Alerts</span>
                        <AlertTriangle className="h-4 w-4 text-amber-400" />
                      </div>
                      <strong className="mt-2.5 block font-display text-2xl text-amber-300">
                        {criticalOrLowStock}
                      </strong>
                      <p className="mt-1 text-[11px] text-slate-400">
                        Across {products.length} catalog SKUs
                      </p>
                    </div>

                    <div className="rounded-2xl border border-white/10 bg-[#0E1626] p-5">
                      <div className="flex items-center justify-between text-xs font-semibold text-slate-400">
                        <span>Pending Reviews</span>
                        <MessageSquare className="h-4 w-4 text-[#FF6538]" />
                      </div>
                      <strong className="mt-2.5 block font-display text-2xl text-[#FF8A54]">
                        {pendingReviewsCount}
                      </strong>
                      <p className="mt-1 text-[11px] text-slate-400">
                        {reviews.length - pendingReviewsCount} published live
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
                    {/* Latest Orders */}
                    <div className="rounded-2xl border border-white/10 bg-[#0E1626] p-5 xl:col-span-7">
                      <div className="mb-4 flex items-center justify-between">
                        <h3 className="font-display text-base font-bold text-white">Latest Orders</h3>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setSection("orders")}
                          className="h-8 rounded-lg border-white/15 bg-[#060A13] text-xs text-slate-300"
                        >
                          View All
                        </Button>
                      </div>
                      <div className="divide-y divide-white/10 text-xs">
                        {orders.slice(0, 6).map((o) => (
                          <div
                            key={o.id}
                            className="flex flex-wrap items-center justify-between gap-2 py-3"
                          >
                            <div>
                              <p className="font-mono font-bold text-white">{o.order_number}</p>
                              <p className="text-[11px] text-slate-400">
                                {o.recipient_name} · {o.email}
                              </p>
                            </div>
                            <div className="flex items-center gap-2">
                              <Badge className="bg-white/10 capitalize text-slate-200">
                                {o.status}
                              </Badge>
                              <strong className="font-display text-sm text-white">
                                {formatPrice(o.total_inr ?? o.subtotal_inr)}
                              </strong>
                            </div>
                          </div>
                        ))}
                        {orders.length === 0 && (
                          <p className="py-6 text-center text-slate-400">No orders placed yet.</p>
                        )}
                      </div>
                    </div>

                    {/* Recent Audit Activity Feed */}
                    <div className="rounded-2xl border border-white/10 bg-[#0E1626] p-5 xl:col-span-5">
                      <div className="mb-4 flex items-center justify-between">
                        <h3 className="font-display text-base font-bold text-white">
                          Recent Activity Feed
                        </h3>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setSection("activity")}
                          className="h-8 rounded-lg border-white/15 bg-[#060A13] text-xs text-slate-300"
                        >
                          Full Log
                        </Button>
                      </div>
                      <div className="space-y-2.5 text-xs">
                        {movements.slice(0, 6).map((m) => (
                          <div
                            key={m.id}
                            className="flex items-center justify-between gap-3 rounded-xl border border-white/5 bg-[#060A13] px-3.5 py-2.5"
                          >
                            <div className="min-w-0">
                              <p className="truncate font-semibold text-slate-200">{m.reason}</p>
                              <p className="text-[10px] text-slate-500">
                                {new Date(m.created_at).toLocaleString("en-IN")}
                              </p>
                            </div>
                            <span
                              className={`shrink-0 font-mono font-bold ${
                                m.quantity_delta >= 0 ? "text-emerald-400" : "text-red-400"
                              }`}
                            >
                              {m.quantity_delta >= 0 ? `+${m.quantity_delta}` : m.quantity_delta}
                            </span>
                          </div>
                        ))}
                        {movements.length === 0 && (
                          <p className="py-6 text-center text-slate-400">
                            No recent inventory movements recorded.
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* PRODUCTS & INVENTORY TABLE */}
              {section === "products" && (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#245FFF]">
                        Catalog Management
                      </p>
                      <h2 className="font-display text-2xl font-bold text-white">
                        Products &amp; Inventory ({products.length})
                      </h2>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={handleExportInventoryCsv}
                        className="h-9 rounded-xl border-white/15 bg-[#0E1626] text-xs text-slate-200 hover:bg-white/10"
                      >
                        <Download className="h-3.5 w-3.5" /> Export CSV
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => openProductStudio("create", null)}
                        className="h-9 rounded-xl bg-[#FF6538] px-4 text-xs font-bold text-white hover:bg-[#FF8A54]"
                      >
                        <Plus className="h-4 w-4" /> New Product Studio
                      </Button>
                    </div>
                  </div>

                  {/* Filters */}
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex flex-1 flex-wrap items-center gap-2">
                      <div className="relative w-full sm:max-w-xs">
                        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                        <Input
                          value={productSearch}
                          onChange={(e) => setProductSearch(e.target.value)}
                          placeholder="Search products or slug..."
                          className="h-9 rounded-xl border-white/10 bg-[#0E1626] pl-9 text-xs text-white"
                        />
                      </div>
                      <select
                        value={categoryFilter}
                        onChange={(e) => setCategoryFilter(e.target.value)}
                        className="h-9 rounded-xl border border-white/10 bg-[#0E1626] px-3 text-xs text-slate-200"
                      >
                        <option value="all">All Categories</option>
                        {categories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          ["all", "All"],
                          ["in-stock", "In Stock"],
                          ["low-stock", "Low"],
                          ["critical", "Critical"],
                          ["out-of-stock", "Out"],
                        ] as const
                      ).map(([k, label]) => (
                        <Button
                          key={k}
                          type="button"
                          size="sm"
                          variant={stockFilter === k ? "default" : "outline"}
                          onClick={() => setStockFilter(k)}
                          className={
                            stockFilter === k
                              ? "h-8 rounded-lg bg-[#245FFF] px-3 text-xs text-white"
                              : "h-8 rounded-lg border-white/10 bg-[#0E1626] px-3 text-xs text-slate-300"
                          }
                        >
                          {label}
                        </Button>
                      ))}
                    </div>
                  </div>

                  {/* Enhanced Data Table */}
                  <div className="overflow-x-auto rounded-2xl border border-white/10 bg-[#0E1626]">
                    <table className="w-full min-w-[920px] border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-white/10 bg-[#060A13]/60 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          <th className="px-4 py-3.5">Product</th>
                          <th className="px-4 py-3.5">Status</th>
                          <th className="px-4 py-3.5">Price (INR)</th>
                          <th className="px-4 py-3.5">Stock Control</th>
                          <th className="px-4 py-3.5 text-right">Studio Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/10">
                        {filteredProducts.map((product) => {
                          const thumb = productImage(product);
                          const health = stockHealthPill(product.stock_qty);
                          const priceVal = priceDrafts[product.id] ?? String(product.price_inr);
                          const stockVal =
                            stockDrafts[product.id] ?? String(product.stock_qty ?? 0);

                          return (
                            <tr key={product.id} className="hover:bg-white/[0.02]">
                              <td className="px-4 py-3.5">
                                <div className="flex items-center gap-3">
                                  <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white p-1">
                                    {thumb ? (
                                      <img
                                        src={thumb}
                                        alt={product.name}
                                        className="h-full w-full object-contain"
                                      />
                                    ) : (
                                      <Package className="h-4 w-4 text-slate-400" />
                                    )}
                                  </div>
                                  <div className="min-w-0">
                                    <p className="max-w-[260px] truncate font-semibold text-white">
                                      {product.name}
                                    </p>
                                    <p className="font-mono text-[10px] text-slate-400">
                                      /{product.slug} · {product.product_images.length} photo
                                      {product.product_images.length === 1 ? "" : "s"}
                                    </p>
                                  </div>
                                </div>
                              </td>

                              <td className="px-4 py-3.5">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={busyKey === `active-${product.id}`}
                                    onClick={() => void toggleProductActive(product)}
                                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                                      product.is_active
                                        ? "bg-emerald-500/20 text-emerald-300"
                                        : "bg-slate-600/30 text-slate-300"
                                    }`}
                                  >
                                    {product.is_active ? "Live" : "Draft"}
                                  </button>
                                  <Badge className={`${health.className} text-[10px]`}>
                                    {health.label}
                                  </Badge>
                                </div>
                              </td>

                              <td className="px-4 py-3.5">
                                <div className="flex items-center gap-1.5">
                                  <Input
                                    type="number"
                                    value={priceVal}
                                    onChange={(e) =>
                                      setPriceDrafts((prev) => ({
                                        ...prev,
                                        [product.id]: e.target.value,
                                      }))
                                    }
                                    className="h-8 w-24 border-white/15 bg-[#060A13] text-xs font-bold text-white"
                                  />
                                  <Button
                                    type="button"
                                    size="sm"
                                    disabled={busyKey === `price-${product.id}`}
                                    onClick={() => void updateProductPrice(product, priceVal)}
                                    className="h-8 rounded-lg bg-white/10 px-2.5 text-[11px] text-white hover:bg-[#245FFF]"
                                  >
                                    Save
                                  </Button>
                                </div>
                              </td>

                              <td className="px-4 py-3.5">
                                <div className="flex items-center gap-1">
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    disabled={busyKey === `stock-${product.id}`}
                                    onClick={() =>
                                      void updateProductStock(
                                        product,
                                        (product.stock_qty ?? 0) - 1,
                                      )
                                    }
                                    className="h-8 w-8 rounded-lg border-white/15 bg-[#060A13] p-0 text-xs text-slate-200 hover:bg-white/10"
                                  >
                                    -1
                                  </Button>
                                  <Input
                                    type="number"
                                    value={stockVal}
                                    onChange={(e) =>
                                      setStockDrafts((prev) => ({
                                        ...prev,
                                        [product.id]: e.target.value,
                                      }))
                                    }
                                    onBlur={() => {
                                      const n = Number(stockVal);
                                      if (Number.isFinite(n) && n !== product.stock_qty) {
                                        void updateProductStock(product, n);
                                      }
                                    }}
                                    className="h-8 w-16 border-white/15 bg-[#060A13] text-center text-xs font-bold text-white"
                                  />
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    disabled={busyKey === `stock-${product.id}`}
                                    onClick={() =>
                                      void updateProductStock(
                                        product,
                                        (product.stock_qty ?? 0) + 10,
                                      )
                                    }
                                    className="h-8 rounded-lg border-white/15 bg-[#060A13] px-2 text-xs text-emerald-300 hover:bg-emerald-500/15"
                                  >
                                    +10
                                  </Button>
                                </div>
                              </td>

                              <td className="px-4 py-3.5">
                                <div className="flex justify-end gap-1.5">
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    onClick={() => openProductStudio("edit", product)}
                                    className="h-8 rounded-lg border-white/15 bg-[#060A13] px-2.5 text-[11px] text-white hover:bg-[#245FFF]"
                                  >
                                    <Pencil className="h-3.5 w-3.5" /> Edit
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    onClick={() => openProductStudio("duplicate", product)}
                                    title="Duplicate as template"
                                    className="h-8 rounded-lg border-white/15 bg-[#060A13] px-2 text-[11px] text-slate-300 hover:bg-white/10"
                                  >
                                    <Copy className="h-3.5 w-3.5" />
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    disabled={busyKey === `del-${product.id}`}
                                    onClick={() => void deleteProduct(product)}
                                    title="Delete product"
                                    className="h-8 rounded-lg border-red-500/30 bg-red-500/10 px-2 text-red-300 hover:bg-red-500/20"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </Button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* ORDERS PIPELINE */}
              {section === "orders" && (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#245FFF]">
                        Fulfillment Pipeline
                      </p>
                      <h2 className="font-display text-2xl font-bold text-white">
                        Orders ({orders.length})
                      </h2>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={handleExportOrdersCsv}
                      className="h-9 rounded-xl border-white/15 bg-[#0E1626] text-xs text-slate-200 hover:bg-white/10"
                    >
                      <Download className="h-3.5 w-3.5" /> Export Orders CSV
                    </Button>
                  </div>

                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="relative w-full sm:max-w-sm">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <Input
                        value={orderSearch}
                        onChange={(e) => setOrderSearch(e.target.value)}
                        placeholder="Search order #, name, email, phone..."
                        className="h-9 rounded-xl border-white/10 bg-[#0E1626] pl-9 text-xs text-white"
                      />
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(["all", ...ORDER_STATUSES] as const).map((st) => (
                        <Button
                          key={st}
                          type="button"
                          size="sm"
                          variant={orderStatusFilter === st ? "default" : "outline"}
                          onClick={() => setOrderStatusFilter(st)}
                          className={
                            orderStatusFilter === st
                              ? "h-8 rounded-lg bg-[#FF6538] px-3 text-xs capitalize text-white"
                              : "h-8 rounded-lg border-white/10 bg-[#0E1626] px-3 text-xs capitalize text-slate-300"
                          }
                        >
                          {st}
                        </Button>
                      ))}
                    </div>
                  </div>

                  {filteredOrders.length === 0 ? (
                    <p className="rounded-2xl border border-white/10 bg-[#0E1626] p-8 text-center text-sm text-slate-400">
                      No orders match your filter.
                    </p>
                  ) : (
                    filteredOrders.map((order) => {
                      const shipDraft = courierDrafts[order.id] ?? {
                        courier: readJsonField(order.shipping_address, "courier_name"),
                        tracking: readJsonField(order.shipping_address, "tracking_number"),
                      };

                      return (
                        <div
                          key={order.id}
                          className="space-y-4 rounded-2xl border border-white/10 bg-[#0E1626] p-5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <strong className="font-mono text-sm text-white">
                                  {order.order_number}
                                </strong>
                                <Badge
                                  className={
                                    order.payment_status === "paid"
                                      ? "bg-emerald-500/20 text-emerald-300"
                                      : "bg-red-500/20 text-red-300"
                                  }
                                >
                                  {order.payment_status.toUpperCase()}
                                </Badge>
                                {order.coupon_code && (
                                  <Badge variant="outline" className="border-white/15 text-slate-300">
                                    Coupon: {order.coupon_code}
                                  </Badge>
                                )}
                              </div>
                              <p className="mt-1 text-xs text-slate-400">
                                {order.recipient_name} · {order.email} · {order.phone} ·{" "}
                                {new Date(order.placed_at).toLocaleString("en-IN", {
                                  day: "numeric",
                                  month: "short",
                                  year: "numeric",
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}
                              </p>
                            </div>

                            <div className="flex items-center gap-3">
                              <strong className="font-display text-lg text-white">
                                {formatPrice(order.total_inr ?? order.subtotal_inr)}
                              </strong>
                              <select
                                aria-label={`Status for ${order.order_number}`}
                                value={order.status}
                                disabled={busyKey === `order-${order.id}`}
                                onChange={(e) =>
                                  void updateOrderStatus(order, e.target.value as OrderStatus)
                                }
                                className="h-9 rounded-xl border border-[#245FFF]/40 bg-[#060A13] px-3 text-xs font-semibold capitalize text-white"
                              >
                                {ORDER_STATUSES.map((s) => (
                                  <option key={s} value={s}>
                                    {s}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>

                          {/* Shipped Courier / Tracking Editor */}
                          {(order.status === "shipped" || order.status === "delivered") && (
                            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#245FFF]/25 bg-[#245FFF]/5 px-3.5 py-2.5 text-xs">
                              <Truck className="h-4 w-4 text-[#245FFF]" />
                              <span className="font-semibold text-white">Courier:</span>
                              <Input
                                value={shipDraft.courier}
                                onChange={(e) =>
                                  setCourierDrafts((prev) => ({
                                    ...prev,
                                    [order.id]: { ...shipDraft, courier: e.target.value },
                                  }))
                                }
                                placeholder="Delhivery / BlueDart"
                                className="h-8 w-36 border-white/15 bg-[#060A13] text-xs text-white"
                              />
                              <Input
                                value={shipDraft.tracking}
                                onChange={(e) =>
                                  setCourierDrafts((prev) => ({
                                    ...prev,
                                    [order.id]: { ...shipDraft, tracking: e.target.value },
                                  }))
                                }
                                placeholder="AWB / Tracking #"
                                className="h-8 w-44 border-white/15 bg-[#060A13] font-mono text-xs text-white"
                              />
                              <Button
                                type="button"
                                size="sm"
                                disabled={busyKey === `ship-${order.id}`}
                                onClick={() => void saveOrderFulfillment(order)}
                                className="h-8 rounded-lg bg-[#245FFF] px-3 text-[11px] font-semibold text-white"
                              >
                                Save Tracking
                              </Button>
                            </div>
                          )}

                          {/* Delivered Date Editor (Controls 7-day return & +3M warranty unlock) */}
                          {order.status === "delivered" && (
                            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/5 px-3.5 py-2.5 text-xs text-slate-300">
                              <span className="font-semibold text-emerald-300">Delivered Date:</span>
                              <input
                                type="date"
                                aria-label={`Delivered date for ${order.order_number}`}
                                value={
                                  deliveredDateDrafts[order.id] ??
                                  (order.delivered_at
                                    ? new Date(order.delivered_at).toISOString().slice(0, 10)
                                    : "")
                                }
                                disabled={busyKey === `delivered-${order.id}`}
                                onChange={(e) =>
                                  setDeliveredDateDrafts((prev) => ({
                                    ...prev,
                                    [order.id]: e.target.value,
                                  }))
                                }
                                className="h-8 rounded-lg border border-white/15 bg-[#060A13] px-2.5 text-xs text-white"
                              />
                              <Button
                                type="button"
                                size="sm"
                                disabled={busyKey === `delivered-${order.id}`}
                                onClick={() => {
                                  const nextVal =
                                    deliveredDateDrafts[order.id] ??
                                    (order.delivered_at
                                      ? new Date(order.delivered_at).toISOString().slice(0, 10)
                                      : "");
                                  void updateOrderDeliveredAt(order, nextVal);
                                }}
                                className="h-8 rounded-lg bg-emerald-600 px-3 text-[11px] font-semibold text-white hover:bg-emerald-500"
                              >
                                {busyKey === `delivered-${order.id}` ? "Saving..." : "Save Date"}
                              </Button>
                              <span className="text-[11px] text-slate-400">
                                (Controls the 7-day return window &amp; +3M warranty unlock)
                              </span>
                            </div>
                          )}

                          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                            <div className="rounded-xl border border-white/5 bg-[#060A13] px-4 py-3 text-xs text-slate-300">
                              <p className="mb-1 flex items-center gap-1.5 font-semibold text-white">
                                <MapPin className="h-3.5 w-3.5 text-[#FF6538]" /> Shipping Address
                              </p>
                              <p>
                                {[
                                  readJsonField(order.shipping_address, "street_address"),
                                  readJsonField(order.shipping_address, "city"),
                                  readJsonField(order.shipping_address, "state"),
                                  readJsonField(order.shipping_address, "postal_code"),
                                ]
                                  .filter(Boolean)
                                  .join(", ") || "Address not recorded"}
                              </p>
                              {order.payments?.[0]?.gateway_reference && (
                                <p className="mt-2 flex items-center gap-1.5 font-mono text-[11px] text-emerald-300">
                                  <CreditCard className="h-3.5 w-3.5" />
                                  Razorpay Ref: {order.payments[0].gateway_reference}
                                </p>
                              )}
                            </div>

                            <div className="rounded-xl border border-white/5 bg-[#060A13] px-4 py-3 text-xs text-slate-300">
                              <p className="mb-1 font-semibold text-white">Ordered Items</p>
                              {order.order_items.map((item) => (
                                <div key={item.id} className="flex justify-between py-0.5">
                                  <span>
                                    {item.product_name} × {item.quantity}
                                  </span>
                                  <span className="font-medium text-white">
                                    {formatPrice(item.unit_price_inr * item.quantity)}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {/* WARRANTIES */}
              {section === "warranties" && <AdminWarrantiesTab />}

              {/* REVIEWS MODERATION */}
              {section === "reviews" && (
                <div className="space-y-5">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#245FFF]">
                      Verified Buyer Feedback
                    </p>
                    <h2 className="font-display text-2xl font-bold text-white">
                      Review Moderation ({reviews.length})
                    </h2>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        ["all", `All (${reviews.length})`],
                        ["pending", `Pending (${pendingReviewsCount})`],
                        ["published", `Published (${reviews.length - pendingReviewsCount})`],
                      ] as const
                    ).map(([k, label]) => (
                      <Button
                        key={k}
                        type="button"
                        size="sm"
                        variant={reviewFilter === k ? "default" : "outline"}
                        onClick={() => setReviewFilter(k)}
                        className={
                          reviewFilter === k
                            ? "h-9 rounded-xl bg-[#FF6538] text-white"
                            : "h-9 rounded-xl border-white/10 bg-[#0E1626] text-slate-300"
                        }
                      >
                        {label}
                      </Button>
                    ))}
                  </div>

                  <div className="space-y-3">
                    {filteredReviews.map((review) => (
                      <div
                        key={review.id}
                        className="flex flex-col justify-between gap-4 rounded-2xl border border-white/10 bg-[#0E1626] p-5 sm:flex-row sm:items-start"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge className="bg-amber-500/20 text-amber-300">
                              {review.rating} / 5
                            </Badge>
                            <strong className="text-sm text-white">{review.title}</strong>
                            <span className="text-xs text-slate-400">
                              on {review.products?.name ?? "Product"}
                            </span>
                          </div>
                          <p className="text-xs leading-relaxed text-slate-300">{review.body}</p>
                          <p className="text-[11px] text-slate-500">
                            By {review.reviewer_name ?? "Verified Buyer"} ·{" "}
                            {new Date(review.created_at).toLocaleDateString("en-IN")}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <Button
                            type="button"
                            size="sm"
                            disabled={busyKey === `rev-${review.id}`}
                            onClick={() => void toggleReview(review, !review.is_published)}
                            className={
                              review.is_published
                                ? "h-8 rounded-lg bg-slate-700 text-xs text-white"
                                : "h-8 rounded-lg bg-emerald-600 text-xs text-white hover:bg-emerald-500"
                            }
                          >
                            {review.is_published ? "Hide" : "Publish Live"}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={busyKey === `revdel-${review.id}`}
                            onClick={() => void deleteReview(review.id)}
                            className="h-8 rounded-lg border-red-500/30 bg-red-500/10 px-2 text-red-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* BANNERS & CAMPAIGN COPY (WITH LIVE 1:1 SANDBOX PREVIEW) */}
              {section === "banners" && (
                <div className="space-y-6">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#245FFF]">
                      Merchandising Sandbox
                    </p>
                    <h2 className="font-display text-2xl font-bold text-white">
                      Banners &amp; Homepage Copy
                    </h2>
                  </div>

                  {/* Live 1:1 Banner Preview */}
                  <div className="rounded-2xl border border-white/10 bg-[#0E1626] p-5">
                    <p className="mb-3 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Live 1:1 Top Announcement Bar Preview
                    </p>
                    <div
                      className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/15 bg-gradient-to-r px-4 py-3 text-white ${bannerGradient}`}
                    >
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="rounded-full bg-[#FF6538] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                          {bannerBadge || "PROMO"}
                        </span>
                        <strong className="font-display text-sm">
                          {bannerHeadline || "Your banner headline appears here"}
                        </strong>
                        {bannerSubtext && (
                          <span className="text-slate-300">— {bannerSubtext}</span>
                        )}
                      </div>
                      <span className="rounded-full bg-white px-3.5 py-1 text-[11px] font-bold text-[#080D19]">
                        {bannerCtaLabel || "Shop Now"}
                      </span>
                    </div>

                    <form
                      onSubmit={(e) => void createBanner(e)}
                      className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2"
                    >
                      <Input
                        value={bannerBadge}
                        onChange={(e) => setBannerBadge(e.target.value)}
                        placeholder="Badge (e.g. FLASH DEAL)"
                        className="h-10 border-white/15 bg-[#060A13] text-xs text-white"
                      />
                      <select
                        value={bannerGradient}
                        onChange={(e) => setBannerGradient(e.target.value)}
                        className="h-10 rounded-md border border-white/15 bg-[#060A13] px-3 text-xs text-white"
                      >
                        {BANNER_GRADIENT_PRESETS.map((g) => (
                          <option key={g.label} value={g.value}>
                            {g.label}
                          </option>
                        ))}
                      </select>
                      <Input
                        value={bannerHeadline}
                        onChange={(e) => setBannerHeadline(e.target.value)}
                        placeholder="Headline"
                        className="h-10 border-white/15 bg-[#060A13] text-xs text-white sm:col-span-2"
                      />
                      <Input
                        value={bannerSubtext}
                        onChange={(e) => setBannerSubtext(e.target.value)}
                        placeholder="Subtext"
                        className="h-10 border-white/15 bg-[#060A13] text-xs text-white sm:col-span-2"
                      />
                      <Input
                        value={bannerCtaLabel}
                        onChange={(e) => setBannerCtaLabel(e.target.value)}
                        placeholder="CTA Label"
                        className="h-10 border-white/15 bg-[#060A13] text-xs text-white"
                      />
                      <Input
                        value={bannerCtaLink}
                        onChange={(e) => setBannerCtaLink(e.target.value)}
                        placeholder="CTA Link (/shop)"
                        className="h-10 border-white/15 bg-[#060A13] text-xs text-white"
                      />
                      <Button
                        type="submit"
                        disabled={busyKey === "create-banner"}
                        className="h-10 rounded-xl bg-[#FF6538] text-xs font-bold text-white hover:bg-[#FF8A54] sm:col-span-2"
                      >
                        Publish Announcement Banner
                      </Button>
                    </form>
                  </div>

                  {/* Active Banners List */}
                  <div className="space-y-2.5">
                    {banners.map((b) => (
                      <div
                        key={b.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#0E1626] p-4 text-xs"
                      >
                        <div>
                          <span className="font-bold text-[#FF8A54]">{b.badge_text}</span>{" "}
                          <strong className="text-white">{b.headline}</strong>
                          <p className="text-slate-400">{b.subtext}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          <Switch
                            checked={b.is_active}
                            onCheckedChange={() => void toggleBanner(b)}
                          />
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => void deleteBanner(b.id)}
                            className="h-8 rounded-lg border-red-500/30 bg-red-500/10 px-2 text-red-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Campaign Copy */}
                  <form
                    onSubmit={(e) => void saveCampaignCopy(e)}
                    className="space-y-3 rounded-2xl border border-white/10 bg-[#0E1626] p-5"
                  >
                    <h3 className="font-display text-sm font-bold text-white">
                      Homepage Campaign Headline
                    </h3>
                    <Input
                      value={campaignHeadline}
                      onChange={(e) => setCampaignHeadline(e.target.value)}
                      placeholder={settingText(
                        existingCampaign,
                        "headline",
                        "YOUR DAY DOESN'T WAIT.",
                      )}
                      className="h-10 border-white/15 bg-[#060A13] text-xs text-white"
                    />
                    <Input
                      value={campaignSubhead}
                      onChange={(e) => setCampaignSubhead(e.target.value)}
                      placeholder={settingText(
                        existingCampaign,
                        "subhead",
                        "WHY SHOULD YOUR CHARGER?",
                      )}
                      className="h-10 border-white/15 bg-[#060A13] text-xs text-white"
                    />
                    <Button
                      type="submit"
                      disabled={busyKey === "campaign"}
                      className="h-10 rounded-xl bg-[#245FFF] px-5 text-xs font-bold text-white"
                    >
                      Update Campaign Copy Live
                    </Button>
                  </form>
                </div>
              )}

              {/* COUPONS */}
              {section === "coupons" && (
                <div className="space-y-6">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#245FFF]">
                      Promotions
                    </p>
                    <h2 className="font-display text-2xl font-bold text-white">
                      Coupons &amp; Discounts ({coupons.length})
                    </h2>
                  </div>

                  <form
                    onSubmit={(e) => void createCoupon(e)}
                    className="grid grid-cols-1 gap-3 rounded-2xl border border-white/10 bg-[#0E1626] p-5 sm:grid-cols-5"
                  >
                    <Input
                      value={couponCode}
                      onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                      placeholder="CODE (AMBLAZE10)"
                      className="h-10 border-white/15 bg-[#060A13] font-mono text-xs text-white"
                    />
                    <select
                      value={couponKind}
                      onChange={(e) => setCouponKind(e.target.value as DiscountType)}
                      className="h-10 rounded-md border border-white/15 bg-[#060A13] px-3 text-xs text-white"
                    >
                      <option value="percentage">Percentage (%)</option>
                      <option value="fixed">Fixed (₹)</option>
                    </select>
                    <Input
                      type="number"
                      value={couponValue}
                      onChange={(e) => setCouponValue(e.target.value)}
                      placeholder="Value"
                      className="h-10 border-white/15 bg-[#060A13] text-xs text-white"
                    />
                    <Input
                      type="number"
                      value={couponMinOrder}
                      onChange={(e) => setCouponMinOrder(e.target.value)}
                      placeholder="Min Order ₹"
                      className="h-10 border-white/15 bg-[#060A13] text-xs text-white"
                    />
                    <Input
                      type="date"
                      value={couponExpiry}
                      onChange={(e) => setCouponExpiry(e.target.value)}
                      className="h-10 border-white/15 bg-[#060A13] text-xs text-white"
                    />
                    <Button
                      type="submit"
                      disabled={busyKey === "create-coupon"}
                      className="h-10 rounded-xl bg-[#FF6538] text-xs font-bold text-white sm:col-span-5"
                    >
                      Create Coupon
                    </Button>
                  </form>

                  <div className="space-y-2.5">
                    {coupons.map((c) => (
                      <div
                        key={c.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#0E1626] p-4 text-xs"
                      >
                        <div>
                          <strong className="font-mono text-sm text-white">{c.code}</strong>
                          <p className="text-slate-400">
                            {c.discount_kind === "percentage"
                              ? `${c.discount_value}% OFF`
                              : `${formatPrice(c.discount_value)} OFF`}{" "}
                            · Min {formatPrice(c.minimum_order_inr)} · Used {c.uses_count}x
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <Switch
                            checked={c.is_active}
                            onCheckedChange={() => void toggleCoupon(c)}
                          />
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => void deleteCoupon(c.id)}
                            className="h-8 rounded-lg border-red-500/30 bg-red-500/10 px-2 text-red-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* AUDIT & LEADS */}
              {section === "activity" && (
                <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
                  <div className="rounded-2xl border border-white/10 bg-[#0E1626] p-5">
                    <h2 className="mb-4 font-display text-lg font-bold text-white">
                      Inventory Audit Log ({movements.length})
                    </h2>
                    {movementsQuery.isError ? (
                      <p className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-xs text-red-200">
                        Could not load audit log: {movementsQuery.error.message}
                      </p>
                    ) : movements.length === 0 ? (
                      <p className="rounded-xl border border-white/5 bg-[#060A13] p-6 text-center text-xs text-slate-400">
                        No inventory movements recorded yet. Stock changes and paid orders will log here automatically.
                      </p>
                    ) : (
                      <div className="space-y-2 text-xs">
                        {movements.map((m) => (
                          <div
                            key={m.id}
                            className="flex items-center justify-between gap-3 rounded-xl border border-white/5 bg-[#060A13] px-3.5 py-2.5"
                          >
                            <div className="min-w-0">
                              {m.products?.name && (
                                <p className="truncate text-[11px] font-bold text-[#93B4FF]">
                                  {m.products.name}
                                </p>
                              )}
                              <p className="font-semibold text-white">{m.reason}</p>
                              <p className="text-[10px] text-slate-400">
                                {new Date(m.created_at).toLocaleString("en-IN")}
                              </p>
                            </div>
                            <span
                              className={`shrink-0 font-mono font-bold ${
                                m.quantity_delta >= 0 ? "text-emerald-400" : "text-red-400"
                              }`}
                            >
                              {m.quantity_delta >= 0 ? `+${m.quantity_delta}` : m.quantity_delta}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="rounded-2xl border border-white/10 bg-[#0E1626] p-5">
                    <div className="mb-4 flex items-center justify-between">
                      <h2 className="font-display text-lg font-bold text-white">
                        Newsletter Leads ({subscribers.length})
                      </h2>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={subscribers.length === 0}
                        onClick={() => {
                          exportRowsToCsv(
                            `amblaze-leads-${new Date().toISOString().slice(0, 10)}.csv`,
                            ["Email", "Subscribed At"],
                            subscribers.map((s) => [s.email, s.subscribed_at]),
                          );
                          toast.success(`Exported ${subscribers.length} leads.`);
                        }}
                        className="h-8 rounded-lg border-white/15 bg-[#060A13] text-xs text-slate-200"
                      >
                        <Download className="h-3.5 w-3.5" /> CSV
                      </Button>
                    </div>
                    {subscribersQuery.isError ? (
                      <p className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-xs text-red-200">
                        Could not load newsletter subscribers: {subscribersQuery.error.message}
                      </p>
                    ) : subscribers.length === 0 ? (
                      <p className="rounded-xl border border-white/5 bg-[#060A13] p-6 text-center text-xs text-slate-400">
                        No newsletter subscribers found yet.
                      </p>
                    ) : (
                      <div className="space-y-2 text-xs">
                        {subscribers.map((s) => (
                          <div
                            key={s.id}
                            className="flex items-center justify-between rounded-xl border border-white/5 bg-[#060A13] px-3.5 py-2.5"
                          >
                            <span className="font-medium text-white">{s.email}</span>
                            <span className="text-[10px] text-slate-400">
                              {new Date(s.subscribed_at).toLocaleDateString("en-IN")}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </main>
  );
}
