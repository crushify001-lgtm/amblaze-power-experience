```react
import { useMemo, useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  CreditCard,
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
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import type { Database, Json, Tables } from "@/integrations/supabase/types";
import { formatPrice, settingText } from "@/lib/catalog";
import { hasAdminMfaAssurance } from "@/lib/security-guards";
import type { PromotionalBanner } from "@/components/storefront/top-banner-slider";
import { AdminWarrantiesTab } from "@/components/admin/warranties-tab";

export const Route = createFileRoute("/admin/")({
  head: () => ({
    meta: [
      { title: "AMBLAZE | Operations Console" },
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

function readJsonField(obj: Json, key: string): string {
  if (typeof obj !== "object" || obj === null || Array.isArray(obj)) return "";
  const val = (obj as Record<string, Json>)[key];
  return typeof val === "string" ? val : "";
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function stockHealthPill(qty: number | null): { label: string; className: string } {
  if (qty === null) return { label: "Unset", className: "bg-slate-500/20 text-slate-300" };
  if (qty <= 0) return { label: "Out of stock (0)", className: "bg-red-500/20 text-red-300" };
  if (qty <= 2) return { label: `Critical (${qty})`, className: "bg-red-500/20 text-red-300" };
  if (qty <= 5) return { label: `Low (${qty})`, className: "bg-amber-500/20 text-amber-300" };
  return { label: `In stock (${qty})`, className: "bg-emerald-500/20 text-emerald-300" };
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

  const categoriesQuery = useQuery({
    queryKey: ["admin-categories"],
    queryFn: async () => {
      const { data, error } = await supabase.from("categories").select("*").order("sort_order");
      if (error) throw error;
      return data ?? [];
    },
  });

  const productsQuery = useQuery({
    queryKey: ["admin-products"],
    staleTime: 0,
    queryFn: async () => {
      const { data, error } = await supabase.from("products").select("*").order("sort_order");
      if (error) throw error;
      return data ?? [];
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
        .select("*")
        .order("created_at", { ascending: false })
        .limit(40);
      if (error) return [];
      return data ?? [];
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
        .limit(50);
      if (error) return [];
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
  const [stockFilter, setStockFilter] = useState<StockFilter>("all");
  const [orderSearch, setOrderSearch] = useState("");
  const [orderStatusFilter, setOrderStatusFilter] = useState<"all" | OrderStatus>("all");
  const [reviewFilter, setReviewFilter] = useState<"all" | "pending" | "published">("all");

  const [priceDrafts, setPriceDrafts] = useState<Record<string, string>>({});
  const [stockDrafts, setStockDrafts] = useState<Record<string, string>>({});
  const [deliveredDateDrafts, setDeliveredDateDrafts] = useState<Record<string, string>>({});

  // Add Product modal
  const [addOpen, setAddOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newSlug, setNewSlug] = useState("");
  const [newCategoryId, setNewCategoryId] = useState("");
  const [newPrice, setNewPrice] = useState("499");
  const [newStock, setNewStock] = useState("25");
  const [newWattage, setNewWattage] = useState("");
  const [newConnector, setNewConnector] = useState("");
  const [newImageUrl, setNewImageUrl] = useState("");
  const [newDescription, setNewDescription] = useState("");

  // Edit Product modal
  const [editProductTarget, setEditProductTarget] = useState<Tables<"products"> | null>(null);
  const [editName, setEditName] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editWattage, setEditWattage] = useState("");
  const [editConnector, setEditConnector] = useState("");
  const [editImageUrl, setEditImageUrl] = useState("");

  // Coupons / Banners / Campaign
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
      if (q && !`${p.name} ${p.slug}`.toLowerCase().includes(q)) return false;
      if (stockFilter === "in-stock") return p.stock_qty !== null && p.stock_qty >= 6;
      if (stockFilter === "low-stock") return p.stock_qty !== null && p.stock_qty >= 3 && p.stock_qty <= 5;
      if (stockFilter === "critical") return p.stock_qty === 1 || p.stock_qty === 2;
      if (stockFilter === "out-of-stock") return p.stock_qty === 0;
      return true;
    });
  }, [products, productSearch, stockFilter]);

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return orders.filter((o) => {
      if (orderStatusFilter !== "all" && o.status !== orderStatusFilter) return false;
      if (q && !`${o.order_number} ${o.recipient_name} ${o.email}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [orders, orderSearch, orderStatusFilter]);

  const filteredReviews = useMemo(
    () =>
      reviews.filter((r) => {
        if (reviewFilter === "pending") return !r.is_published;
        if (reviewFilter === "published") return r.is_published;
        return true;
      }),
    [reviews, reviewFilter],
  );

  const paidRevenue = orders
    .filter((o) => o.payment_status === "paid" && o.status !== "cancelled")
    .reduce((sum, o) => sum + (o.total_inr ?? o.subtotal_inr), 0);
  const activeOrdersCount = orders.filter(
    (o) =>
      o.payment_status === "paid" &&
      (o.status === "placed" || o.status === "processing" || o.status === "shipped"),
  ).length;
  const deliveredOrders = orders.filter((o) => o.status === "delivered").length;
  const pendingReviewsCount = reviews.filter((r) => !r.is_published).length;
  const criticalOrLowStock = products.filter((p) => p.stock_qty !== null && p.stock_qty <= 5).length;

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

  function openEditProduct(product: Tables<"products">) {
    setEditProductTarget(product);
    setEditName(product.name);
    setEditDesc(product.description);
    const specs =
      typeof product.specifications === "object" &&
      product.specifications !== null &&
      !Array.isArray(product.specifications)
        ? (product.specifications as Record<string, Json>)
        : {};
    setEditWattage(specs["wattage_w"] !== undefined ? String(specs["wattage_w"]) : "");
    setEditConnector(typeof specs["connector"] === "string" ? specs["connector"] : "");
    setEditImageUrl("");
  }

  async function saveEditedProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editProductTarget || !editName.trim()) {
      toast.error("Product name is required.");
      return;
    }
    const existingSpecs =
      typeof editProductTarget.specifications === "object" &&
      editProductTarget.specifications !== null &&
      !Array.isArray(editProductTarget.specifications)
        ? { ...(editProductTarget.specifications as Record<string, Json>) }
        : {};
    if (editWattage.trim() && Number.isFinite(Number(editWattage))) {
      existingSpecs["wattage_w"] = Number(editWattage);
    }
    if (editConnector.trim()) {
      existingSpecs["connector"] = editConnector.trim();
    }

    setBusyKey(`edit-${editProductTarget.id}`);
    const { data, error } = await supabase
      .from("products")
      .update({
        name: editName.trim(),
        description: editDesc.trim() || editProductTarget.description,
        specifications: existingSpecs,
      })
      .eq("id", editProductTarget.id)
      .select("id");

    if (error || !data?.length) {
      setBusyKey(null);
      toast.error(error?.message ?? "Product update blocked by RLS.");
      return;
    }

    if (editImageUrl.trim()) {
      await supabase
        .from("product_images")
        .update({ is_primary: false })
        .eq("product_id", editProductTarget.id);
      await supabase.from("product_images").insert({
        product_id: editProductTarget.id,
        asset_key: `${editProductTarget.slug}-custom-${Date.now()}`,
        image_url: editImageUrl.trim(),
        alt_text: `${editName.trim()} studio photo`,
        is_primary: true,
        sort_order: 0,
        source_url: "https://amblaze.store",
      });
    }

    setBusyKey(null);
    setEditProductTarget(null);
    toast.success("Product details updated live!");
    await syncStorefront();
  }

  async function createProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanedName = newName.trim();
    const cleanedSlug = slugify(newSlug || cleanedName);
    const categoryId = newCategoryId || categories[0]?.id || "";
    const parsedPrice = Number(newPrice);
    const parsedStock = Number(newStock);
    if (!cleanedName || !cleanedSlug || !categoryId || !Number.isFinite(parsedPrice) || parsedPrice < 1) {
      toast.error("Fill in product name, category, and a valid INR price.");
      return;
    }
    const specs: Record<string, Json> = {};
    if (newWattage.trim() && Number.isFinite(Number(newWattage))) specs["wattage_w"] = Number(newWattage);
    if (newConnector.trim()) specs["connector"] = newConnector.trim();

    setBusyKey("create-product");
    const { data: inserted, error } = await supabase
      .from("products")
      .insert({
        name: cleanedName,
        slug: cleanedSlug,
        category_id: categoryId,
        price_inr: Math.round(parsedPrice),
        stock_qty: Number.isInteger(parsedStock) && parsedStock >= 0 ? parsedStock : 0,
        description: newDescription.trim() || `${cleanedName} by AMBLAZE.`,
        specifications: specs,
        source_listing_url: "https://amblaze.store",
        is_active: true,
        is_featured: false,
        sort_order: products.length + 1,
      })
      .select("id")
      .single();

    if (error || !inserted) {
      setBusyKey(null);
      toast.error(`Couldn't add product: ${error?.message ?? "RLS error"}`);
      return;
    }

    if (newImageUrl.trim()) {
      await supabase.from("product_images").insert({
        product_id: inserted.id,
        asset_key: `${cleanedSlug}-view-01`,
        image_url: newImageUrl.trim(),
        alt_text: `${cleanedName} studio photo`,
        is_primary: true,
        sort_order: 0,
        source_url: "https://amblaze.store",
      });
    }

    setBusyKey(null);
    setAddOpen(false);
    setNewName("");
    setNewSlug("");
    setNewPrice("499");
    setNewStock("25");
    setNewWattage("");
    setNewConnector("");
    setNewImageUrl("");
    setNewDescription("");
    toast.success(`${cleanedName} published live!`);
    await syncStorefront();
  }

  async function deleteProduct(product: Tables<"products">) {
    if (typeof window !== "undefined" && !window.confirm(`Permanently remove "${product.name}"?`)) {
      return;
    }
    setBusyKey(`del-prod-${product.id}`);
    await supabase.from("product_images").delete().eq("product_id", product.id);
    const { error } = await supabase.from("products").delete().eq("id", product.id);
    setBusyKey(null);
    if (error) {
      toast.error(`Remove failed: ${error.message}`);
      return;
    }
    toast.success(`Removed "${product.name}".`);
    await syncStorefront();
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
    if (error || !data?.length) {
      toast.error(error?.message ?? "Update blocked by RLS.");
      return;
    }
    toast.success(`Price updated to ${formatPrice(Math.round(parsed))}`);
    await syncStorefront();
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
      const fb = await supabase
        .from("products")
        .update({ stock_qty: safeQty })
        .eq("id", product.id)
        .select("id");
      setBusyKey(null);
      if (fb.error || !fb.data?.length) {
        toast.error(fb.error?.message ?? "Stock update blocked by RLS.");
        return;
      }
    } else {
      setBusyKey(null);
    }
    setStockDrafts((prev) => ({ ...prev, [product.id]: String(safeQty) }));
    toast.success(`Stock updated to ${safeQty}`);
    await syncStorefront();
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
    if (error || !data?.length) {
      toast.error(error?.message ?? "Toggle blocked by RLS.");
      return;
    }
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

    if (order.payment_status === "paid" && order.status !== "cancelled" && nextStatus === "cancelled") {
      toast.success(`Order ${order.order_number} cancelled — item quantities restored to stock!`);
    } else if (order.payment_status === "paid" && order.status === "cancelled" && nextStatus !== "cancelled") {
      toast.success(`Order ${order.order_number} set to ${nextStatus} — stock re-deducted.`);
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
        toast.error(error?.message ?? "Could not save delivery date. Check admin permissions.");
        return;
      }
      setDeliveredDateDrafts((prev) => ({ ...prev, [order.id]: cleaned }));
      toast.success(`Delivery date updated for ${order.order_number}.`);
      await syncStorefront();
    } finally {
      setBusyKey(null);
    }
  }

  async function toggleReview(review: ReviewWithProduct, next: boolean) {
    setBusyKey(`rev-${review.id}`);
    const { error } = await supabase
      .from("reviews")
      .update({ is_published: next })
      .eq("id", review.id);
    setBusyKey(null);
    if (error) {
      toast.error(`Review update failed: ${error.message}`);
      return;
    }
    toast.success(next ? "Review published live!" : "Review hidden from storefront.");
    await queryClient.invalidateQueries({ queryKey: ["admin-reviews"] });
    await queryClient.invalidateQueries({ queryKey: ["product-reviews", review.product_id] });
  }

  async function deleteReview(review: ReviewWithProduct) {
    setBusyKey(`del-rev-${review.id}`);
    const { error } = await supabase.from("reviews").delete().eq("id", review.id);
    setBusyKey(null);
    if (error) {
      toast.error(`Delete failed: ${error.message}`);
      return;
    }
    toast.success("Review deleted.");
    await queryClient.invalidateQueries({ queryKey: ["admin-reviews"] });
    await queryClient.invalidateQueries({ queryKey: ["product-reviews", review.product_id] });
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
    toast.success("Banner added live!");
    await syncStorefront();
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
      toast.error(error.message);
      return;
    }
    await syncStorefront();
  }

  async function deleteBanner(id: string) {
    setBusyKey(`del-banner-${id}`);
    const client = supabase as unknown as BannersTableClient;
    const { error } = await client.from("promotional_banners").delete().eq("id", id);
    setBusyKey(null);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Banner removed.");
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
    toast.success(`Coupon ${code} is now live!`);
    await queryClient.invalidateQueries({ queryKey: ["admin-coupons"] });
  }

  async function toggleCoupon(coupon: Tables<"coupons">, next: boolean) {
    setBusyKey(`coupon-${coupon.id}`);
    const { error } = await supabase.from("coupons").update({ is_active: next }).eq("id", coupon.id);
    setBusyKey(null);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(`Coupon ${coupon.code} ${next ? "enabled" : "disabled"}.`);
    await queryClient.invalidateQueries({ queryKey: ["admin-coupons"] });
  }

  async function deleteCoupon(id: string) {
    setBusyKey(`del-cpn-${id}`);
    const { error } = await supabase.from("coupons").delete().eq("id", id);
    setBusyKey(null);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Coupon deleted.");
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
      toast.error(error.message);
      return;
    }
    toast.success("Homepage campaign copy updated live!");
    await syncStorefront();
  }

  const navItems: { id: AdminSection; label: string; icon: typeof LayoutDashboard; badge?: number | undefined }[] = [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    { id: "products", label: "Inventory", icon: Package, badge: criticalOrLowStock || undefined },
    { id: "orders", label: "Orders", icon: ShoppingBag, badge: activeOrdersCount || undefined },
    { id: "warranties", label: "Warranties", icon: ShieldCheck },
    { id: "reviews", label: "Reviews", icon: MessageSquare, badge: pendingReviewsCount || undefined },
    { id: "banners", label: "Banners & Copy", icon: Megaphone },
    { id: "coupons", label: "Coupons", icon: Tag },
    { id: "activity", label: "Audit & Leads", icon: Activity },
  ];

  return (
    <main className="min-h-screen bg-[#060A13] text-white">
      {/* Top Sleek Bar */}
      <div className="sticky top-0 z-30 border-b border-white/10 bg-[#060A13]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#245FFF] to-[#FF6538] font-display text-sm font-black">
              A
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-display text-base font-bold tracking-tight sm:text-lg">
                  AMBLAZE Console
                </h1>
                <span className="hidden items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300 sm:inline-flex">
                  <ShieldCheck className="h-3 w-3" /> 2FA Verified
                </span>
              </div>
              <p className="text-[11px] text-slate-400">{adminEmail}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              onClick={() => setAddOpen(true)}
              className="h-9 rounded-xl bg-[#FF6538] px-4 text-xs font-semibold text-white hover:bg-[#FF8A54]"
            >
              <Plus className="h-4 w-4" /> Add Product
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busyKey === "refresh"}
              onClick={() => void syncStorefront()}
              className="h-9 rounded-xl border-white/10 bg-white/5 text-xs text-white hover:bg-white/10"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${busyKey === "refresh" ? "animate-spin" : ""}`} /> Sync
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onLockVault}
              className="h-9 rounded-xl border-red-500/25 bg-red-500/10 text-xs text-red-300 hover:bg-red-500/20"
            >
              <LogOut className="h-3.5 w-3.5" /> Lock
            </Button>
          </div>
        </div>
      </div>

      {/* Console Shell */}
      <div className="mx-auto grid max-w-[1440px] grid-cols-1 gap-6 px-4 py-6 sm:px-6 lg:grid-cols-12">
        {/* Left Sidebar */}
        <aside className="lg:col-span-3 xl:col-span-2">
          <nav aria-label="Console navigation" className="flex gap-1.5 overflow-x-auto pb-1 lg:sticky lg:top-20 lg:flex-col">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  className={`flex shrink-0 items-center justify-between gap-2.5 rounded-xl px-3.5 py-2.5 text-left text-xs font-semibold transition sm:text-sm ${
                    active
                      ? "bg-[#245FFF] text-white shadow-lg shadow-[#245FFF]/25"
                      : "text-slate-400 hover:bg-white/5 hover:text-white"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4 shrink-0" />
                    {item.label}
                  </span>
                  {item.badge !== undefined && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        active ? "bg-white/20 text-white" : "bg-[#FF6538] text-white"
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

        {/* Main Content Area */}
        <div className="min-w-0 lg:col-span-9 xl:col-span-10">
          {/* OVERVIEW */}
          {section === "overview" && (
            <div className="space-y-6">
              <section className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 xl:grid-cols-6">
                <div className="rounded-2xl border border-white/10 bg-[#0E1626] p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium text-slate-400">Paid Revenue</span>
                    <IndianRupee className="h-4 w-4 text-emerald-400" />
                  </div>
                  <strong className="mt-2.5 block font-display text-2xl">{formatPrice(paidRevenue)}</strong>
                </div>
                <div className="rounded-2xl border border-white/10 bg-[#0E1626] p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium text-slate-400">Active Paid</span>
                    <ShoppingBag className="h-4 w-4 text-[#FF6538]" />
                  </div>
                  <strong className="mt-2.5 block font-display text-2xl">{activeOrdersCount}</strong>
                </div>
                <div className="rounded-2xl border border-white/10 bg-[#0E1626] p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium text-slate-400">Delivered</span>
                    <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  </div>
                  <strong className="mt-2.5 block font-display text-2xl">{deliveredOrders}</strong>
                </div>
                <div className="rounded-2xl border border-white/10 bg-[#0E1626] p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium text-slate-400">Low / Out Stock</span>
                    <AlertTriangle className="h-4 w-4 text-amber-400" />
                  </div>
                  <strong className="mt-2.5 block font-display text-2xl">{criticalOrLowStock}</strong>
                </div>
                <div className="rounded-2xl border border-white/10 bg-[#0E1626] p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium text-slate-400">Pending Reviews</span>
                    <MessageSquare className="h-4 w-4 text-[#4789FF]" />
                  </div>
                  <strong className="mt-2.5 block font-display text-2xl">{pendingReviewsCount}</strong>
                </div>
                <div className="rounded-2xl border border-white/10 bg-[#0E1626] p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium text-slate-400">Subscribers</span>
                    <Mail className="h-4 w-4 text-violet-400" />
                  </div>
                  <strong className="mt-2.5 block font-display text-2xl">{subscribers.length}</strong>
                </div>
              </section>

              <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
                <div className="rounded-2xl border border-white/10 bg-[#0E1626] p-5">
                  <div className="mb-4 flex items-center justify-between">
                    <h2 className="font-display text-sm font-bold uppercase tracking-wider text-slate-200">
                      Action Queue
                    </h2>
                    <TrendingUp className="h-4 w-4 text-[#4789FF]" />
                  </div>
                  <div className="space-y-2.5 text-sm">
                    <button
                      type="button"
                      onClick={() => {
                        setReviewFilter("pending");
                        setSection("reviews");
                      }}
                      className="flex w-full items-center justify-between rounded-xl border border-white/5 bg-white/[0.03] px-4 py-3 text-left transition hover:border-white/15 hover:bg-white/[0.06]"
                    >
                      <span className="text-slate-200">Reviews waiting for approval</span>
                      <Badge className="bg-[#FF6538] text-white">{pendingReviewsCount}</Badge>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setStockFilter("critical");
                        setSection("products");
                      }}
                      className="flex w-full items-center justify-between rounded-xl border border-white/5 bg-white/[0.03] px-4 py-3 text-left transition hover:border-white/15 hover:bg-white/[0.06]"
                    >
                      <span className="text-slate-200">Products with low or critical stock (≤5)</span>
                      <Badge className="bg-amber-500 text-black">{criticalOrLowStock}</Badge>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSection("orders")}
                      className="flex w-full items-center justify-between rounded-xl border border-white/5 bg-white/[0.03] px-4 py-3 text-left transition hover:border-white/15 hover:bg-white/[0.06]"
                    >
                      <span className="text-slate-200">Paid orders in fulfillment</span>
                      <Badge className="bg-[#245FFF] text-white">{activeOrdersCount}</Badge>
                    </button>
                  </div>
                </div>

                <div className="rounded-2xl border border-white/10 bg-[#0E1626] p-5">
                  <h2 className="mb-4 font-display text-sm font-bold uppercase tracking-wider text-slate-200">
                    Latest Orders
                  </h2>
                  {orders.length === 0 ? (
                    <p className="text-xs text-slate-400">No orders yet.</p>
                  ) : (
                    <div className="space-y-2.5">
                      {orders.slice(0, 5).map((o) => (
                        <div
                          key={o.id}
                          className="flex items-center justify-between rounded-xl border border-white/5 bg-white/[0.03] px-4 py-2.5 text-xs"
                        >
                          <div>
                            <strong className="font-mono text-white">{o.order_number}</strong>
                            <p className="text-slate-400">{o.recipient_name}</p>
                          </div>
                          <div className="text-right">
                            <strong className="text-emerald-400">
                              {formatPrice(o.total_inr ?? o.subtotal_inr)}
                            </strong>
                            <p className="capitalize text-slate-400">
                              {o.status} · {o.payment_status}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* INVENTORY / PRODUCTS */}
          {section === "products" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="relative min-w-[220px] max-w-sm flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                  <Input
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    placeholder="Search products..."
                    className="h-10 rounded-xl border-white/10 bg-[#0E1626] pl-9 text-white"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ["all", "All"],
                      ["in-stock", "In Stock (6+)"],
                      ["low-stock", "Low (3–5)"],
                      ["critical", "Critical (1–2)"],
                      ["out-of-stock", "Out (0)"],
                    ] as const
                  ).map(([key, label]) => (
                    <Button
                      key={key}
                      type="button"
                      size="sm"
                      variant={stockFilter === key ? "default" : "outline"}
                      className={
                        stockFilter === key
                          ? "h-9 rounded-xl bg-[#FF6538] text-white"
                          : "h-9 rounded-xl border-white/10 bg-[#0E1626] text-slate-300 hover:bg-white/10 hover:text-white"
                      }
                      onClick={() => setStockFilter(key)}
                    >
                      {label}
                    </Button>
                  ))}
                </div>
              </div>

              <div className="space-y-3">
                {filteredProducts.map((product) => {
                  const health = stockHealthPill(product.stock_qty);
                  return (
                    <div
                      key={product.id}
                      className="grid grid-cols-1 gap-4 rounded-2xl border border-white/10 bg-[#0E1626] p-4 transition hover:border-white/20 xl:grid-cols-12 xl:items-center"
                    >
                      <div className="space-y-1 xl:col-span-4">
                        <p className="text-sm font-semibold text-white">{product.name}</p>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[11px] text-slate-400">{product.slug}</span>
                          <Badge className={`text-[10px] ${health.className}`}>{health.label}</Badge>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 xl:col-span-3">
                        <Input
                          type="number"
                          aria-label={`Price for ${product.name}`}
                          value={priceDrafts[product.id] ?? String(product.price_inr)}
                          onChange={(e) =>
                            setPriceDrafts((prev) => ({ ...prev, [product.id]: e.target.value }))
                          }
                          className="h-9 w-24 rounded-xl border-white/10 bg-[#060A13] text-white"
                        />
                        <Button
                          type="button"
                          size="sm"
                          disabled={busyKey === `price-${product.id}`}
                          variant="outline"
                          className="h-9 rounded-xl border-white/10 bg-white/5 text-xs text-white hover:bg-white/10"
                          onClick={() => void saveProductPrice(product)}
                        >
                          Save ₹
                        </Button>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 xl:col-span-3">
                        <Button
                          type="button"
                          size="sm"
                          disabled={busyKey === `stock-${product.id}`}
                          variant="outline"
                          className="h-9 rounded-xl border-white/10 bg-white/5 px-2.5 text-white hover:bg-white/10"
                          onClick={() =>
                            void setProductStockExact(product, (product.stock_qty ?? 0) - 1, "Quick -1")
                          }
                        >
                          -1
                        </Button>
                        <Input
                          type="number"
                          aria-label={`Stock for ${product.name}`}
                          value={stockDrafts[product.id] ?? String(product.stock_qty ?? 0)}
                          onChange={(e) =>
                            setStockDrafts((prev) => ({ ...prev, [product.id]: e.target.value }))
                          }
                          className="h-9 w-18 rounded-xl border-white/10 bg-[#060A13] text-center text-white"
                        />
                        <Button
                          type="button"
                          size="sm"
                          disabled={busyKey === `stock-${product.id}`}
                          variant="outline"
                          className="h-9 rounded-xl border-white/10 bg-white/5 px-2.5 text-white hover:bg-white/10"
                          onClick={() =>
                            void setProductStockExact(product, (product.stock_qty ?? 0) + 10, "Quick +10")
                          }
                        >
                          +10
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          disabled={busyKey === `stock-${product.id}`}
                          className="h-9 rounded-xl bg-[#245FFF] px-3 text-xs text-white hover:bg-[#4789FF]"
                          onClick={() => {
                            const raw = stockDrafts[product.id] ?? String(product.stock_qty ?? 0);
                            void setProductStockExact(product, Number(raw) || 0, "Inline set");
                          }}
                        >
                          Set
                        </Button>
                      </div>

                      <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-3 xl:col-span-2 xl:justify-end xl:border-0 xl:pt-0">
                        <div className="flex items-center gap-3">
                          <label className="flex cursor-pointer items-center gap-1.5 text-xs text-slate-300">
                            <Switch
                              checked={product.is_active}
                              onCheckedChange={(v) => void toggleProductFlag(product, "is_active", v)}
                            />
                            Live
                          </label>
                          <label className="flex cursor-pointer items-center gap-1.5 text-xs text-slate-300">
                            <Switch
                              checked={product.is_featured}
                              onCheckedChange={(v) => void toggleProductFlag(product, "is_featured", v)}
                            />
                            Star
                          </label>
                        </div>
                        <div className="flex items-center gap-1">
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            aria-label={`Edit ${product.name}`}
                            className="h-8 w-8 rounded-lg text-slate-400 hover:bg-[#245FFF]/20 hover:text-[#9FC5FF]"
                            onClick={() => openEditProduct(product)}
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            aria-label={`Remove ${product.name}`}
                            className="h-8 w-8 rounded-lg text-slate-400 hover:bg-red-500/15 hover:text-red-400"
                            onClick={() => void deleteProduct(product)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ORDERS */}
          {section === "orders" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Input
                  value={orderSearch}
                  onChange={(e) => setOrderSearch(e.target.value)}
                  placeholder="Search order #, customer, or email..."
                  className="h-10 max-w-sm rounded-xl border-white/10 bg-[#0E1626] text-white"
                />
                <div className="flex flex-wrap gap-1.5">
                  {(["all", ...ORDER_STATUSES] as const).map((st) => (
                    <Button
                      key={st}
                      type="button"
                      size="sm"
                      variant={orderStatusFilter === st ? "default" : "outline"}
                      className={
                        orderStatusFilter === st
                          ? "h-9 rounded-xl bg-[#FF6538] capitalize text-white"
                          : "h-9 rounded-xl border-white/10 bg-[#0E1626] capitalize text-slate-300"
                      }
                      onClick={() => setOrderStatusFilter(st)}
                    >
                      {st}
                    </Button>
                  ))}
                </div>
              </div>

              {filteredOrders.length === 0 ? (
                <p className="rounded-2xl border border-white/10 bg-[#0E1626] p-6 text-sm text-slate-400">
                  No orders match your filter.
                </p>
              ) : (
                filteredOrders.map((order) => (
                  <div
                    key={order.id}
                    className="space-y-4 rounded-2xl border border-white/10 bg-[#0E1626] p-5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <strong className="font-mono text-sm text-white">{order.order_number}</strong>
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
                          (Controls the 7-day return window &amp; +3M warranty unlock date)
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
                        {readJsonField(order.shipping_address, "delivery_notes") && (
                          <p className="mt-1 text-[11px] text-amber-300">
                            Note: {readJsonField(order.shipping_address, "delivery_notes")}
                          </p>
                        )}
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
                        {order.payment_status === "paid" && order.status !== "cancelled" && (
                          <p className="mt-2 text-[10px] text-slate-500">
                            Changing status to Cancelled automatically restores item quantities to stock.
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* WARRANTIES WORKSPACE */}
          {section === "warranties" && <AdminWarrantiesTab />}

          {/* REVIEWS MODERATION */}
          {section === "reviews" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    ["all", `All (${reviews.length})`],
                    ["pending", `Pending Approval (${pendingReviewsCount})`],
                    ["published", `Published (${reviews.length - pendingReviewsCount})`],
                  ] as const
                ).map(([key, label]) => (
                  <Button
                    key={key}
                    type="button"
                    size="sm"
                    variant={reviewFilter === key ? "default" : "outline"}
                    className={
                      reviewFilter === key
                        ? "h-9 rounded-xl bg-[#FF6538] text-white"
                        : "h-9 rounded-xl border-white/10 bg-[#0E1626] text-slate-300"
                    }
                    onClick={() => setReviewFilter(key)}
                  >
                    {label}
                  </Button>
                ))}
              </div>

              {filteredReviews.length === 0 ? (
                <p className="rounded-2xl border border-white/10 bg-[#0E1626] p-6 text-sm text-slate-400">
                  No reviews in this view.
                </p>
              ) : (
                filteredReviews.map((review) => (
                  <div
                    key={review.id}
                    className="flex flex-col gap-4 rounded-2xl border border-white/10 bg-[#0E1626] p-5 sm:flex-row sm:items-start sm:justify-between"
                  >
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge className="bg-[#245FFF]/20 text-[#9FC5FF]">
                          {review.products?.name ?? "Product"}
                        </Badge>
                        <Badge
                          className={
                            review.is_published
                              ? "bg-emerald-500/20 text-emerald-300"
                              : "bg-amber-500/20 text-amber-300"
                          }
                        >
                          {review.is_published ? "Published" : "Hidden (Pending Approval)"}
                        </Badge>
                        <time className="text-xs text-slate-400">
                          {new Date(review.created_at).toLocaleDateString("en-IN", {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          })}
                        </time>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-amber-400">{"★".repeat(review.rating)}</span>
                        <strong className="text-sm text-white">{review.title}</strong>
                        <span className="text-[11px] text-slate-400">
                          by {review.reviewer_name || "Verified Buyer"}
                        </span>
                      </div>
                      <p className="text-xs leading-relaxed text-slate-300">{review.body}</p>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        disabled={busyKey === `rev-${review.id}`}
                        className={
                          review.is_published
                            ? "h-9 rounded-xl border border-white/15 bg-white/5 text-white hover:bg-white/10"
                            : "h-9 rounded-xl bg-emerald-600 text-white hover:bg-emerald-500"
                        }
                        onClick={() => void toggleReview(review, !review.is_published)}
                      >
                        {review.is_published ? (
                          <>
                            <EyeOff className="h-3.5 w-3.5" /> Hide
                          </>
                        ) : (
                          <>
                            <Eye className="h-3.5 w-3.5" /> Publish
                          </>
                        )}
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        disabled={busyKey === `del-rev-${review.id}`}
                        aria-label="Delete review"
                        className="h-9 w-9 rounded-xl text-slate-400 hover:bg-red-500/15 hover:text-red-400"
                        onClick={() => void deleteReview(review)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* BANNERS & CAMPAIGN */}
          {section === "banners" && (
            <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
              <form
                onSubmit={(e) => void createBanner(e)}
                className="space-y-3.5 rounded-2xl border border-white/10 bg-[#0E1626] p-5 xl:col-span-5"
              >
                <h2 className="flex items-center gap-2 font-display text-sm font-bold uppercase tracking-wider">
                  <Sparkles className="h-4 w-4 text-[#FF6538]" /> Add Top Banner Slide
                </h2>
                <Input
                  value={bannerBadge}
                  onChange={(e) => setBannerBadge(e.target.value)}
                  placeholder="Badge (e.g. ⚡ FLASH DEAL)"
                  className="rounded-xl border-white/10 bg-[#060A13] text-white"
                />
                <Input
                  value={bannerHeadline}
                  onChange={(e) => setBannerHeadline(e.target.value)}
                  placeholder="Headline *"
                  className="rounded-xl border-white/10 bg-[#060A13] text-white"
                />
                <Input
                  value={bannerSubtext}
                  onChange={(e) => setBannerSubtext(e.target.value)}
                  placeholder="Subtext (e.g. Code: AMBLAZE10)"
                  className="rounded-xl border-white/10 bg-[#060A13] text-white"
                />
                <div className="grid grid-cols-2 gap-3">
                  <Input
                    value={bannerCtaLabel}
                    onChange={(e) => setBannerCtaLabel(e.target.value)}
                    placeholder="CTA Label"
                    className="rounded-xl border-white/10 bg-[#060A13] text-white"
                  />
                  <Input
                    value={bannerCtaLink}
                    onChange={(e) => setBannerCtaLink(e.target.value)}
                    placeholder="/shop/chargers"
                    className="rounded-xl border-white/10 bg-[#060A13] text-white"
                  />
                </div>
                <select
                  value={bannerGradient}
                  onChange={(e) => setBannerGradient(e.target.value)}
                  className="flex h-10 w-full rounded-xl border border-white/10 bg-[#060A13] px-3 text-sm text-white"
                >
                  {BANNER_GRADIENT_PRESETS.map((preset) => (
                    <option key={preset.label} value={preset.value}>
                      {preset.label}
                    </option>
                  ))}
                </select>
                <Button
                  type="submit"
                  disabled={busyKey === "create-banner"}
                  className="h-10 w-full rounded-xl bg-[#FF6538] text-white hover:bg-[#FF8A54]"
                >
                  <Plus className="h-4 w-4" /> Add Banner Slide
                </Button>
              </form>

              <div className="space-y-4 xl:col-span-7">
                {banners.map((banner) => (
                  <div
                    key={banner.id}
                    className="flex items-center justify-between gap-4 rounded-2xl border border-white/10 bg-[#0E1626] p-4"
                  >
                    <div className="min-w-0">
                      <strong className="block truncate text-sm text-white">{banner.headline}</strong>
                      <p className="text-xs text-slate-400">
                        {banner.badge_text} · {banner.subtext}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Switch
                        checked={banner.is_active}
                        onCheckedChange={(v) => void toggleBanner(banner, v)}
                      />
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        onClick={() => void deleteBanner(banner.id)}
                        className="text-slate-400 hover:text-red-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                ))}

                <form
                  onSubmit={(e) => void saveCampaignCopy(e)}
                  className="space-y-3 rounded-2xl border border-white/10 bg-[#0E1626] p-5"
                >
                  <h3 className="font-display text-sm font-bold uppercase tracking-wider">
                    Homepage Campaign Section
                  </h3>
                  <Input
                    value={campaignHeadline}
                    onChange={(e) => setCampaignHeadline(e.target.value)}
                    placeholder={settingText(
                      settings.find((s) => s.setting_key === "campaign")?.value,
                      "headline",
                      "YOUR DAY DOESN'T WAIT.",
                    )}
                    className="rounded-xl border-white/10 bg-[#060A13] text-white"
                  />
                  <Input
                    value={campaignSubhead}
                    onChange={(e) => setCampaignSubhead(e.target.value)}
                    placeholder={settingText(
                      settings.find((s) => s.setting_key === "campaign")?.value,
                      "subhead",
                      "WHY SHOULD YOUR CHARGER?",
                    )}
                    className="rounded-xl border-white/10 bg-[#060A13] text-white"
                  />
                  <Button type="submit" size="sm" className="rounded-xl bg-[#245FFF] px-5 text-white">
                    Save Campaign Copy
                  </Button>
                </form>
              </div>
            </div>
          )}

          {/* COUPONS */}
          {section === "coupons" && (
            <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
              <form
                onSubmit={(e) => void createCoupon(e)}
                className="space-y-3.5 rounded-2xl border border-white/10 bg-[#0E1626] p-5 xl:col-span-5"
              >
                <h2 className="flex items-center gap-2 font-display text-sm font-bold uppercase tracking-wider">
                  <Tag className="h-4 w-4 text-[#FF6538]" /> Create Coupon
                </h2>
                <Input
                  value={couponCode}
                  onChange={(e) => setCouponCode(e.target.value)}
                  placeholder="Code (e.g. AMBLAZE15)"
                  className="rounded-xl border-white/10 bg-[#060A13] text-white"
                />
                <div className="grid grid-cols-2 gap-3">
                  <select
                    value={couponKind}
                    onChange={(e) => setCouponKind(e.target.value as DiscountType)}
                    className="flex h-10 w-full rounded-xl border border-white/10 bg-[#060A13] px-3 text-sm text-white"
                  >
                    <option value="percentage">Percentage (%)</option>
                    <option value="fixed">Flat (₹)</option>
                  </select>
                  <Input
                    type="number"
                    value={couponValue}
                    onChange={(e) => setCouponValue(e.target.value)}
                    placeholder="Value"
                    className="rounded-xl border-white/10 bg-[#060A13] text-white"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Input
                    type="number"
                    value={couponMinOrder}
                    onChange={(e) => setCouponMinOrder(e.target.value)}
                    placeholder="Min order ₹"
                    className="rounded-xl border-white/10 bg-[#060A13] text-white"
                  />
                  <Input
                    type="date"
                    value={couponExpiry}
                    onChange={(e) => setCouponExpiry(e.target.value)}
                    className="rounded-xl border-white/10 bg-[#060A13] text-white"
                  />
                </div>
                <Button
                  type="submit"
                  disabled={busyKey === "create-coupon"}
                  className="h-10 w-full rounded-xl bg-[#245FFF] text-white hover:bg-[#4789FF]"
                >
                  Create Coupon
                </Button>
              </form>

              <div className="space-y-3 xl:col-span-7">
                {coupons.map((coupon) => (
                  <div
                    key={coupon.id}
                    className="flex items-center justify-between gap-4 rounded-2xl border border-white/10 bg-[#0E1626] p-4"
                  >
                    <div>
                      <strong className="font-mono text-sm text-white">{coupon.code}</strong>
                      <p className="text-xs text-slate-400">
                        {coupon.discount_kind === "percentage"
                          ? `${coupon.discount_value}% off`
                          : `${formatPrice(coupon.discount_value)} off`}{" "}
                        · Min {formatPrice(coupon.minimum_order_inr)} · Used {coupon.uses_count}×
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Switch
                        checked={coupon.is_active}
                        onCheckedChange={(v) => void toggleCoupon(coupon, v)}
                      />
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        onClick={() => void deleteCoupon(coupon.id)}
                        className="text-slate-400 hover:text-red-400"
                      >
                        <Trash2 className="h-4 w-4" />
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
                <h2 className="mb-4 font-display text-sm font-bold uppercase tracking-wider">
                  Inventory Movements Log
                </h2>
                {movements.length === 0 ? (
                  <p className="text-xs text-slate-400">No stock movements logged yet.</p>
                ) : (
                  <div className="space-y-2 text-xs">
                    {movements.map((m) => (
                      <div
                        key={m.id}
                        className="flex items-center justify-between rounded-xl border border-white/5 bg-[#060A13] px-3.5 py-2.5"
                      >
                        <span className="text-slate-300">{m.reason}</span>
                        <strong
                          className={m.quantity_delta >= 0 ? "text-emerald-400" : "text-red-400"}
                        >
                          {m.quantity_delta >= 0 ? `+${m.quantity_delta}` : m.quantity_delta}
                        </strong>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-white/10 bg-[#0E1626] p-5">
                <h2 className="mb-4 font-display text-sm font-bold uppercase tracking-wider">
                  Newsletter Subscribers ({subscribers.length})
                </h2>
                {subscribers.length === 0 ? (
                  <p className="text-xs text-slate-400">No subscribers yet.</p>
                ) : (
                  <div className="space-y-2 text-xs">
                    {subscribers.map((s) => (
                      <div
                        key={s.id}
                        className="flex items-center justify-between rounded-xl border border-white/5 bg-[#060A13] px-3.5 py-2.5"
                      >
                        <span className="text-white">{s.email}</span>
                        <span className="text-slate-400">
                          {new Date(s.subscribed_at).toLocaleDateString("en-IN", {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          })}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ADD PRODUCT MODAL */}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="max-w-lg border-white/10 bg-[#0E1626] text-white">
          <DialogHeader>
            <DialogTitle className="font-display text-xl uppercase text-white">
              Add New Product
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-400">
              Publish a new charger or cable directly to your AMBLAZE store.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void createProduct(e)} className="space-y-3.5">
            <Input
              value={newName}
              onChange={(e) => {
                setNewName(e.target.value);
                if (!newSlug) setNewSlug(slugify(e.target.value));
              }}
              placeholder="Product Name *"
              className="rounded-xl border-white/10 bg-[#060A13] text-white"
            />
            <div className="grid grid-cols-2 gap-3">
              <Input
                value={newSlug}
                onChange={(e) => setNewSlug(slugify(e.target.value))}
                placeholder="slug *"
                className="rounded-xl border-white/10 bg-[#060A13] text-white"
              />
              <select
                value={newCategoryId || categories[0]?.id || ""}
                onChange={(e) => setNewCategoryId(e.target.value)}
                className="flex h-9 w-full rounded-xl border border-white/10 bg-[#060A13] px-3 text-sm text-white"
              >
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Input
                type="number"
                value={newPrice}
                onChange={(e) => setNewPrice(e.target.value)}
                placeholder="Price ₹ *"
                className="rounded-xl border-white/10 bg-[#060A13] text-white"
              />
              <Input
                type="number"
                value={newStock}
                onChange={(e) => setNewStock(e.target.value)}
                placeholder="Stock Qty *"
                className="rounded-xl border-white/10 bg-[#060A13] text-white"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Input
                type="number"
                value={newWattage}
                onChange={(e) => setNewWattage(e.target.value)}
                placeholder="Wattage (W)"
                className="rounded-xl border-white/10 bg-[#060A13] text-white"
              />
              <Input
                value={newConnector}
                onChange={(e) => setNewConnector(e.target.value)}
                placeholder="Connector (e.g. Type-C PD)"
                className="rounded-xl border-white/10 bg-[#060A13] text-white"
              />
            </div>
            <Input
              value={newImageUrl}
              onChange={(e) => setNewImageUrl(e.target.value)}
              placeholder="Primary Image URL (optional)"
              className="rounded-xl border-white/10 bg-[#060A13] text-white"
            />
            <Textarea
              value={newDescription}
              onChange={(e) => setNewDescription(e.target.value)}
              rows={2}
              placeholder="Description..."
              className="rounded-xl border-white/10 bg-[#060A13] text-white"
            />
            <Button
              type="submit"
              disabled={busyKey === "create-product"}
              className="h-11 w-full rounded-xl bg-[#FF6538] font-semibold text-white hover:bg-[#FF8A54]"
            >
              {busyKey === "create-product" ? "Publishing..." : "Publish Product"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      {/* EDIT PRODUCT MODAL */}
      <Dialog
        open={Boolean(editProductTarget)}
        onOpenChange={(open) => !open && setEditProductTarget(null)}
      >
        <DialogContent className="max-w-lg border-white/10 bg-[#0E1626] text-white">
          <DialogHeader>
            <DialogTitle className="font-display text-xl uppercase text-white">
              Edit Product Details
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-400">
              Update title, specs, description, or primary photo. Changes go live immediately.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void saveEditedProduct(e)} className="space-y-3.5">
            <Input
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              placeholder="Product Name *"
              className="rounded-xl border-white/10 bg-[#060A13] text-white"
            />
            <div className="grid grid-cols-2 gap-3">
              <Input
                type="number"
                value={editWattage}
                onChange={(e) => setEditWattage(e.target.value)}
                placeholder="Wattage (W)"
                className="rounded-xl border-white/10 bg-[#060A13] text-white"
              />
              <Input
                value={editConnector}
                onChange={(e) => setEditConnector(e.target.value)}
                placeholder="Connector (e.g. Type-C PD)"
                className="rounded-xl border-white/10 bg-[#060A13] text-white"
              />
            </div>
            <Input
              value={editImageUrl}
              onChange={(e) => setEditImageUrl(e.target.value)}
              placeholder="New Primary Image URL (leave blank to keep current)"
              className="rounded-xl border-white/10 bg-[#060A13] text-white"
            />
            <Textarea
              value={editDesc}
              onChange={(e) => setEditDesc(e.target.value)}
              rows={3}
              placeholder="Product description..."
              className="rounded-xl border-white/10 bg-[#060A13] text-white"
            />
            <Button
              type="submit"
              disabled={busyKey === `edit-${editProductTarget?.id ?? ""}`}
              className="h-11 w-full rounded-xl bg-[#245FFF] font-semibold text-white hover:bg-[#4789FF]"
            >
              {busyKey === `edit-${editProductTarget?.id ?? ""}` ? "Saving..." : "Save Changes Live"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </main>
  );
}
```