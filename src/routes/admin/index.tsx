import { useState, type FormEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  IndianRupee,
  KeyRound,
  Lock,
  LogOut,
  Megaphone,
  MessageSquare,
  Package,
  Plus,
  RefreshCw,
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
import type { PromotionalBanner } from "@/components/storefront/top-banner-slider";

export const Route = createFileRoute("/admin/")({
  head: () => ({
    meta: [
      { title: "AMBLAZE | Admin Vault" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: AdminVaultRoute,
});

type OrderStatus = Database["public"]["Enums"]["order_status"];
type DiscountType = Database["public"]["Enums"]["discount_type"];
type StockFilter = "all" | "in-stock" | "low-stock" | "out-of-stock";
type VaultStage = "credentials" | "mfa-enroll" | "mfa-verify" | "locked" | "unlocked";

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

interface LockoutRow {
  is_locked: boolean;
  failed_attempts: number;
}

interface SecurityRpcClient {
  rpc: (
    fn: "check_admin_lockout" | "record_admin_login_attempt",
    args: Record<string, unknown>,
  ) => Promise<{ data: LockoutRow[] | null; error: { message: string } | null }>;
}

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

async function checkLockout(email: string): Promise<LockoutRow> {
  const client = supabase as unknown as SecurityRpcClient;
  const { data, error } = await client.rpc("check_admin_lockout", { _email: email });
  if (error || !data || !data[0]) {
    return { is_locked: false, failed_attempts: 0 };
  }
  return data[0];
}

async function recordAttempt(email: string, success: boolean): Promise<LockoutRow> {
  const client = supabase as unknown as SecurityRpcClient;
  const { data, error } = await client.rpc("record_admin_login_attempt", {
    _email: email,
    _success: success,
  });
  if (error || !data || !data[0]) {
    return { is_locked: false, failed_attempts: 0 };
  }
  return data[0];
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function AdminVaultRoute() {
  const [stage, setStage] = useState<VaultStage>("credentials");
  const [adminEmail, setAdminEmail] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [attemptsLeft, setAttemptsLeft] = useState<number>(3);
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

    const lockState = await checkLockout(cleanedEmail);
    if (lockState.is_locked) {
      setAuthBusy(false);
      setStage("locked");
      return;
    }

    const { data: signInData, error: signInError } = await supabase.auth.signInWithPassword({
      email: cleanedEmail,
      password: adminPassword,
    });

    if (signInError || !signInData.user) {
      const updated = await recordAttempt(cleanedEmail, false);
      setAuthBusy(false);
      setAdminPassword("");
      if (updated.is_locked) {
        setStage("locked");
        toast.error("Account locked after 3 failed attempts. Manual database reset required.");
      } else {
        const remaining = Math.max(0, 3 - updated.failed_attempts);
        setAttemptsLeft(remaining);
        toast.error(`Invalid credentials. ${remaining} attempt${remaining === 1 ? "" : "s"} remaining.`);
      }
      return;
    }

    const { data: roleOk, error: roleError } = await supabase.rpc("has_role", {
      _role: "admin",
      _user_id: signInData.user.id,
    });

    if (roleError || roleOk !== true) {
      const updated = await recordAttempt(cleanedEmail, false);
      setAuthBusy(false);
      setAdminPassword("");
      if (updated.is_locked) {
        setStage("locked");
        toast.error("Access locked after 3 failed attempts.");
      } else {
        const remaining = Math.max(0, 3 - updated.failed_attempts);
        setAttemptsLeft(remaining);
        toast.error(
          `Not authorized as admin. ${remaining} attempt${remaining === 1 ? "" : "s"} remaining.`,
        );
      }
      return;
    }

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
        `Could not start Authenticator setup: ${enrollError?.message ?? "Enable TOTP MFA in Supabase Auth settings."}`,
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

    const cleanedEmail = adminEmail.trim().toLocaleLowerCase();
    setAuthBusy(true);

    const { error } = await supabase.auth.mfa.challengeAndVerify({
      factorId,
      code,
    });

    if (error) {
      const updated = await recordAttempt(cleanedEmail, false);
      setAuthBusy(false);
      setTotpCode("");
      if (updated.is_locked) {
        setStage("locked");
        toast.error("Admin account locked after 3 failed attempts. Manual SQL reset required.");
      } else {
        const remaining = Math.max(0, 3 - updated.failed_attempts);
        setAttemptsLeft(remaining);
        toast.error(
          `Incorrect Authenticator code. ${remaining} attempt${remaining === 1 ? "" : "s"} left.`,
        );
      }
      return;
    }

    await recordAttempt(cleanedEmail, true);
    setAuthBusy(false);
    setAdminPassword("");
    setTotpCode("");
    setStage("unlocked");
    toast.success("Authenticator verified. Welcome to AMBLAZE Command Center.");
  }

  if (stage === "locked") {
    return (
      <main className="min-h-[82vh] bg-[#080D19] px-4 py-16 text-white flex items-center justify-center">
        <div className="w-full max-w-md rounded-3xl border border-red-500/40 bg-[#101A2D] p-8 text-center shadow-2xl">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-red-500/20 text-red-400">
            <Lock className="h-7 w-7" />
          </div>
          <h1 className="font-display text-2xl font-bold uppercase tracking-tight text-white">
            Admin Account Locked
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[#9FB0CC]">
            Locked after 3 failed verification attempts. Reset the lockout record manually via SQL
            in your Supabase database to restore access.
          </p>
          <Button
            asChild
            variant="outline"
            className="mt-6 rounded-full border-white/20 bg-white/5 text-white hover:bg-white/10"
          >
            <Link to="/">Return to Storefront</Link>
          </Button>
        </div>
      </main>
    );
  }

  if (stage === "credentials") {
    return (
      <main className="min-h-[82vh] bg-gradient-to-b from-[#080D19] via-[#0C1426] to-[#080D19] px-4 py-14 text-white flex items-center justify-center">
        <form
          onSubmit={(e) => void handleCredentialsSubmit(e)}
          className="w-full max-w-md space-y-5 rounded-3xl border border-[#245FFF]/35 bg-[#101A2D]/95 p-7 shadow-2xl shadow-[#245FFF]/10 backdrop-blur-md"
        >
          <div className="inline-flex items-center gap-1.5 rounded-full border border-[#4789FF]/30 bg-[#245FFF]/20 px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-[#9FC5FF]">
            <Lock className="h-3 w-3 text-[#FF6538]" /> ADMIN VAULT · STEP 1 OF 2
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold uppercase tracking-tight text-white">
              Admin Authentication
            </h1>
            <p className="mt-1 text-xs text-[#9FB0CC]">
              Fresh admin credentials are always required. Account locks after 3 failed attempts.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="vault-email" className="text-white/80">Admin Email</Label>
            <Input
              id="vault-email"
              type="email"
              autoComplete="username"
              value={adminEmail}
              onChange={(e) => setAdminEmail(e.target.value)}
              placeholder="admin@domain.com"
              className="h-11 border-white/15 bg-[#080D19] text-white placeholder:text-white/35"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="vault-password" className="text-white/80">Admin Password</Label>
            <Input
              id="vault-password"
              type="password"
              autoComplete="current-password"
              value={adminPassword}
              onChange={(e) => setAdminPassword(e.target.value)}
              placeholder="••••••••••••"
              className="h-11 border-white/15 bg-[#080D19] text-white placeholder:text-white/35"
            />
          </div>

          {attemptsLeft < 3 && (
            <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-300">
              Warning: {attemptsLeft} attempt{attemptsLeft === 1 ? "" : "s"} remaining before
              database lockout.
            </p>
          )}

          <Button
            type="submit"
            disabled={authBusy}
            className="h-11 w-full rounded-full bg-[#FF6538] font-semibold text-white hover:bg-[#FF8A54]"
          >
            {authBusy ? "Verifying..." : "Continue to Authenticator"}
          </Button>
        </form>
      </main>
    );
  }

  if (stage === "mfa-enroll" || stage === "mfa-verify") {
    return (
      <main className="min-h-[82vh] bg-[#080D19] px-4 py-14 text-white flex items-center justify-center">
        <form
          onSubmit={(e) => void handleTotpVerify(e)}
          className="w-full max-w-md space-y-5 rounded-3xl border border-[#245FFF]/35 bg-[#101A2D] p-7 shadow-2xl shadow-[#245FFF]/10"
        >
          <div className="inline-flex items-center gap-1.5 rounded-full border border-[#4789FF]/30 bg-[#245FFF]/20 px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-[#9FC5FF]">
            <Smartphone className="h-3 w-3 text-[#FF6538]" /> ADMIN VAULT · STEP 2 OF 2
          </div>

          <div>
            <h1 className="font-display text-2xl font-bold uppercase tracking-tight text-white">
              {stage === "mfa-enroll" ? "Link Authenticator App" : "Enter Authenticator Code"}
            </h1>
            <p className="mt-1 text-xs text-[#9FB0CC]">
              {stage === "mfa-enroll"
                ? "Scan this QR code in Google Authenticator or Authy, then enter the 6-digit code below."
                : "Enter the current 6-digit code from your linked Authenticator app."}
            </p>
          </div>

          {stage === "mfa-enroll" && qrCodeSvg && (
            <div className="space-y-3 rounded-2xl border border-white/10 bg-white p-4 text-center text-[#080D19]">
              <img
                src={qrCodeSvg}
                alt="Scan with Authenticator App"
                className="mx-auto h-44 w-44 object-contain"
              />
              {totpSecret && (
                <div className="rounded-lg bg-slate-100 px-3 py-2 text-[11px]">
                  <span className="block text-slate-500">Manual setup key:</span>
                  <code className="font-mono font-bold tracking-wider text-[#080D19] break-all">
                    {totpSecret}
                  </code>
                </div>
              )}
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="totp-code" className="text-white/80">6-Digit Authenticator Code</Label>
            <div className="relative flex items-center">
              <KeyRound className="pointer-events-none absolute left-3.5 h-4 w-4 text-white/40" />
              <Input
                id="totp-code"
                inputMode="numeric"
                maxLength={6}
                autoFocus
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ""))}
                placeholder="000000"
                className="h-12 border-white/15 bg-[#080D19] pl-10 text-center font-mono text-lg tracking-[0.35em] text-white"
              />
            </div>
          </div>

          <Button
            type="submit"
            disabled={authBusy}
            className="h-11 w-full rounded-full bg-[#245FFF] font-semibold text-white hover:bg-[#4789FF]"
          >
            <ShieldCheck className="h-4 w-4" />{" "}
            {authBusy
              ? "Verifying..."
              : stage === "mfa-enroll"
                ? "Link & Unlock Panel"
                : "Verify & Unlock Panel"}
          </Button>
        </form>
      </main>
    );
  }

  return (
    <UnlockedAdminDashboard
      adminEmail={adminEmail}
      onLockVault={() => {
        setStage("credentials");
        setAdminPassword("");
        setTotpCode("");
      }}
    />
  );
}

function UnlockedAdminDashboard({
  adminEmail,
  onLockVault,
}: {
  adminEmail: string;
  onLockVault: () => void;
}) {
  const queryClient = useQueryClient();

  const categoriesQuery = useQuery({
    queryKey: ["admin-categories"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("categories")
        .select("*")
        .order("sort_order", { ascending: true });
      if (error) throw error;
      return data ?? [];
    },
  });

  const productsQuery = useQuery({
    queryKey: ["admin-products"],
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

  const reviewsQuery = useQuery({
    queryKey: ["admin-reviews"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("reviews")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const settingsQuery = useQuery({
    queryKey: ["admin-settings"],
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

  // Add Product modal state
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

  // Coupon state
  const [couponCode, setCouponCode] = useState("");
  const [couponKind, setCouponKind] = useState<DiscountType>("percentage");
  const [couponValue, setCouponValue] = useState("10");
  const [couponMinOrder, setCouponMinOrder] = useState("0");
  const [couponExpiry, setCouponExpiry] = useState("");

  // Banner state
  const [bannerBadge, setBannerBadge] = useState("⚡ FLASH DEAL");
  const [bannerHeadline, setBannerHeadline] = useState("");
  const [bannerSubtext, setBannerSubtext] = useState("");
  const [bannerCtaLabel, setBannerCtaLabel] = useState("Shop Now");
  const [bannerCtaLink, setBannerCtaLink] = useState("/shop");
  const [bannerGradient, setBannerGradient] = useState<string>(BANNER_GRADIENT_PRESETS[0].value);

  // Campaign state
  const [campaignHeadline, setCampaignHeadline] = useState("");
  const [campaignSubhead, setCampaignSubhead] = useState("");

  const categories = categoriesQuery.data ?? [];
  const products = productsQuery.data ?? [];
  const orders = ordersQuery.data ?? [];
  const coupons = couponsQuery.data ?? [];
  const banners = bannersQuery.data ?? [];
  const reviews = reviewsQuery.data ?? [];
  const settings = settingsQuery.data ?? [];

  const filteredProducts = products.filter((product) => {
    if (stockFilter === "in-stock") return product.stock_qty === null || product.stock_qty > 5;
    if (stockFilter === "low-stock")
      return product.stock_qty !== null && product.stock_qty > 0 && product.stock_qty <= 5;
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
      queryClient.invalidateQueries({ queryKey: ["admin-reviews"] }),
      queryClient.invalidateQueries({ queryKey: ["admin-settings"] }),
      queryClient.invalidateQueries({ queryKey: ["catalog", "products"] }),
    ]);
    setBusyKey(null);
    toast.success("Dashboard synced.");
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
    if (newWattage.trim() && Number.isFinite(Number(newWattage))) {
      specs["wattage_w"] = Number(newWattage);
    }
    if (newConnector.trim()) {
      specs["connector"] = newConnector.trim();
    }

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
      toast.error(`Couldn't add product: ${error?.message ?? "Check RLS permissions."}`);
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
    toast.success(`${cleanedName} added to AMBLAZE store!`);
    await queryClient.invalidateQueries({ queryKey: ["admin-products"] });
    await queryClient.invalidateQueries({ queryKey: ["catalog", "products"] });
  }

  async function deleteProduct(product: Tables<"products">) {
    if (typeof window !== "undefined") {
      const confirmed = window.confirm(
        `Permanently remove "${product.name}" from the website? This cannot be undone.`,
      );
      if (!confirmed) return;
    }

    setBusyKey(`del-prod-${product.id}`);
    await supabase.from("product_images").delete().eq("product_id", product.id);
    const { error } = await supabase.from("products").delete().eq("id", product.id);
    setBusyKey(null);

    if (error) {
      toast.error(`Couldn't remove product: ${error.message}`);
      return;
    }
    toast.success(`Removed "${product.name}" from the catalog.`);
    await queryClient.invalidateQueries({ queryKey: ["admin-products"] });
    await queryClient.invalidateQueries({ queryKey: ["catalog", "products"] });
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
      toast.error("Update blocked by database RLS policy.");
      return;
    }
    toast.success(`Price updated to ${formatPrice(Math.round(parsed))}`);
    await queryClient.invalidateQueries({ queryKey: ["admin-products"] });
    await queryClient.invalidateQueries({ queryKey: ["catalog", "products"] });
  }

  async function setProductStockExact(product: Tables<"products">, nextQty: number, reason: string) {
    const safeQty = Math.max(0, Math.round(nextQty));
    setBusyKey(`stock-${product.id}`);

    // Strictly uses stock_qty
    const rpcRes = await supabase.rpc("set_product_stock", {
      _product_id: product.id,
      _quantity: safeQty,
      _reason: reason,
    });

    if (rpcRes.error) {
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
        toast.error("Stock update blocked by database RLS policy.");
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
      toast.error("Toggle blocked by database RLS policy.");
      return;
    }
    toast.success(`${product.name} updated.`);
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
      toast.error("Order update blocked by database RLS policy.");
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

  async function toggleReview(review: Tables<"reviews">, next: boolean) {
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
    toast.success(next ? "Review published." : "Review hidden.");
    await queryClient.invalidateQueries({ queryKey: ["admin-reviews"] });
  }

  async function deleteReview(id: string) {
    setBusyKey(`del-rev-${id}`);
    const { error } = await supabase.from("reviews").delete().eq("id", id);
    setBusyKey(null);
    if (error) {
      toast.error(`Delete failed: ${error.message}`);
      return;
    }
    toast.success("Review deleted.");
    await queryClient.invalidateQueries({ queryKey: ["admin-reviews"] });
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
      toast.error("Coupon update blocked by database RLS policy.");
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
    <main className="min-h-screen bg-[#080D19] px-3 py-8 text-white sm:px-6 md:py-12">
      <div className="mx-auto w-full max-w-[1360px]">
        {/* Header Bar */}
        <div className="mb-8 flex flex-col gap-4 rounded-3xl border border-[#245FFF]/25 bg-gradient-to-r from-[#101A2D] via-[#0E182B] to-[#162849] p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3 py-0.5 text-[10px] font-bold uppercase tracking-widest text-emerald-300">
              <ShieldCheck className="h-3 w-3" /> 2FA VERIFIED SESSION
            </div>
            <h1 className="mt-2 font-display text-2xl font-bold tracking-tight uppercase text-white sm:text-3xl">
              AMBLAZE Command Center
            </h1>
            <p className="mt-0.5 text-xs text-[#9FB0CC]">{adminEmail}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              onClick={() => setAddOpen(true)}
              className="h-10 rounded-full bg-[#FF6538] px-5 text-xs font-bold uppercase tracking-wider text-white hover:bg-[#FF8A54]"
            >
              <Plus className="h-4 w-4" /> Add Product
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busyKey === "refresh"}
              onClick={() => void refreshAll()}
              className="h-10 rounded-full border-white/20 bg-white/5 text-white hover:bg-white/10"
            >
              <RefreshCw className={`h-4 w-4 ${busyKey === "refresh" ? "animate-spin" : ""}`} /> Sync
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={onLockVault}
              className="h-10 rounded-full border-red-400/30 bg-red-500/10 text-red-200 hover:bg-red-500/20"
            >
              <LogOut className="h-4 w-4" /> Lock
            </Button>
          </div>
        </div>

        {/* KPI Cards */}
        <section className="mb-8 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <div className="rounded-2xl border border-[#245FFF]/25 bg-[#101A2D] p-4 sm:p-5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
              <IndianRupee className="h-5 w-5" />
            </div>
            <p className="mt-3 text-[11px] font-semibold uppercase tracking-wider text-[#9FB0CC]">
              Total Revenue
            </p>
            <strong className="mt-1 block font-display text-xl text-white sm:text-2xl">
              {formatPrice(totalRevenue)}
            </strong>
          </div>
          <div className="rounded-2xl border border-[#245FFF]/25 bg-[#101A2D] p-4 sm:p-5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FF6538]/15 text-[#FF6538]">
              <ShoppingBag className="h-5 w-5" />
            </div>
            <p className="mt-3 text-[11px] font-semibold uppercase tracking-wider text-[#9FB0CC]">
              Pending Orders
            </p>
            <strong className="mt-1 block font-display text-xl text-white sm:text-2xl">
              {pendingFulfillment}
            </strong>
          </div>
          <div className="rounded-2xl border border-[#245FFF]/25 bg-[#101A2D] p-4 sm:p-5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#245FFF]/20 text-[#4789FF]">
              <TrendingUp className="h-5 w-5" />
            </div>
            <p className="mt-3 text-[11px] font-semibold uppercase tracking-wider text-[#9FB0CC]">
              Avg Order Value
            </p>
            <strong className="mt-1 block font-display text-xl text-white sm:text-2xl">
              {formatPrice(averageOrderValue)}
            </strong>
          </div>
          <div className="rounded-2xl border border-[#245FFF]/25 bg-[#101A2D] p-4 sm:p-5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <p className="mt-3 text-[11px] font-semibold uppercase tracking-wider text-[#9FB0CC]">
              Low Stock Alerts
            </p>
            <strong className="mt-1 block font-display text-xl text-white sm:text-2xl">
              {lowStockCount}{" "}
              <span className="text-xs font-normal text-[#9FB0CC]">/ {products.length} SKUs</span>
            </strong>
          </div>
        </section>

        {/* Main Tabs */}
        <Tabs defaultValue="products">
          <div className="overflow-x-auto pb-1">
            <TabsList className="inline-flex h-auto min-w-full justify-start gap-1 rounded-2xl border border-[#245FFF]/25 bg-[#101A2D] p-1.5 text-white/75 sm:min-w-0">
              <TabsTrigger value="products" className="rounded-xl px-4 py-2 text-xs sm:text-sm">
                Products ({products.length})
              </TabsTrigger>
              <TabsTrigger value="orders" className="rounded-xl px-4 py-2 text-xs sm:text-sm">
                Orders ({orders.length})
              </TabsTrigger>
              <TabsTrigger value="banners" className="rounded-xl px-4 py-2 text-xs sm:text-sm">
                Banners ({banners.length})
              </TabsTrigger>
              <TabsTrigger value="reviews" className="rounded-xl px-4 py-2 text-xs sm:text-sm">
                Reviews ({reviews.length})
              </TabsTrigger>
              <TabsTrigger value="coupons" className="rounded-xl px-4 py-2 text-xs sm:text-sm">
                Coupons
              </TabsTrigger>
              <TabsTrigger value="marketing" className="rounded-xl px-4 py-2 text-xs sm:text-sm">
                Campaign
              </TabsTrigger>
            </TabsList>
          </div>

          {/* PRODUCTS TAB */}
          <TabsContent value="products" className="mt-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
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
                        ? "h-9 rounded-full bg-[#FF6538] px-4 text-white hover:bg-[#FF8A54]"
                        : "h-9 rounded-full border-white/20 bg-white/5 px-4 text-white hover:bg-white/10"
                    }
                    onClick={() => setStockFilter(key)}
                  >
                    {label}
                  </Button>
                ))}
              </div>
              <Button
                type="button"
                size="sm"
                onClick={() => setAddOpen(true)}
                className="h-9 rounded-full bg-[#245FFF] px-4 text-white hover:bg-[#4789FF]"
              >
                <Plus className="h-4 w-4" /> New Product
              </Button>
            </div>

            <div className="space-y-3">
              {filteredProducts.map((product) => (
                <div
                  key={product.id}
                  className="grid grid-cols-1 gap-4 rounded-2xl border border-[#245FFF]/25 bg-[#101A2D] p-4 sm:p-5 lg:grid-cols-12 lg:items-center"
                >
                  <div className="lg:col-span-4">
                    <div className="flex items-start gap-2.5">
                      <Package className="mt-0.5 h-4 w-4 shrink-0 text-[#4789FF]" />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold leading-snug text-white">
                          {product.name}
                        </p>
                        <p className="mt-0.5 text-xs text-[#9FB0CC]">{product.slug}</p>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 lg:col-span-3">
                    <Input
                      type="number"
                      aria-label={`Price for ${product.name}`}
                      value={priceDrafts[product.id] ?? String(product.price_inr)}
                      onChange={(e) =>
                        setPriceDrafts((prev) => ({ ...prev, [product.id]: e.target.value }))
                      }
                      className="h-10 w-24 border-white/15 bg-[#080D19] text-white"
                    />
                    <Button
                      type="button"
                      size="sm"
                      disabled={busyKey === `price-${product.id}`}
                      variant="outline"
                      className="h-10 border-white/20 bg-white/5 px-3 text-white hover:bg-white/10"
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
                      className="h-10 border-white/20 bg-white/5 px-3 text-white hover:bg-white/10"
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
                      className="h-10 w-20 border-white/15 bg-[#080D19] text-center text-white"
                    />
                    <Button
                      type="button"
                      size="sm"
                      disabled={busyKey === `stock-${product.id}`}
                      variant="outline"
                      className="h-10 border-white/20 bg-white/5 px-3 text-white hover:bg-white/10"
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
                      className="h-10 bg-[#245FFF] px-3 text-white hover:bg-[#4789FF]"
                      onClick={() => void saveProductStock(product)}
                    >
                      {busyKey === `stock-${product.id}` ? "..." : "Set"}
                    </Button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-3 lg:col-span-2 lg:justify-end lg:border-0 lg:pt-0">
                    <div className="flex items-center gap-3">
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
                        Star
                      </label>
                    </div>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      disabled={busyKey === `del-prod-${product.id}`}
                      aria-label={`Remove ${product.name}`}
                      className="h-9 w-9 text-white/50 hover:bg-red-500/15 hover:text-red-400"
                      onClick={() => void deleteProduct(product)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </TabsContent>

          {/* ORDERS TAB */}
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
                    <div className="flex flex-wrap items-center gap-2">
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
                      className="h-10 rounded-xl border border-[#245FFF]/40 bg-[#080D19] px-3 text-sm capitalize text-white"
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

          {/* BANNERS TAB */}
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
                  className="h-10 border-white/15 bg-[#080D19] text-white"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="bn-head" className="text-white/80">Headline *</Label>
                <Input
                  id="bn-head"
                  value={bannerHeadline}
                  onChange={(e) => setBannerHeadline(e.target.value)}
                  placeholder="FLAT 15% OFF ON 65W & 80W CHARGERS"
                  className="h-10 border-white/15 bg-[#080D19] text-white"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="bn-sub" className="text-white/80">Subtext</Label>
                <Input
                  id="bn-sub"
                  value={bannerSubtext}
                  onChange={(e) => setBannerSubtext(e.target.value)}
                  placeholder="Use Code: BLAZE15"
                  className="h-10 border-white/15 bg-[#080D19] text-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="bn-cta" className="text-white/80">CTA Label</Label>
                  <Input
                    id="bn-cta"
                    value={bannerCtaLabel}
                    onChange={(e) => setBannerCtaLabel(e.target.value)}
                    className="h-10 border-white/15 bg-[#080D19] text-white"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="bn-link" className="text-white/80">CTA Route</Label>
                  <Input
                    id="bn-link"
                    value={bannerCtaLink}
                    onChange={(e) => setBannerCtaLink(e.target.value)}
                    placeholder="/shop/chargers"
                    className="h-10 border-white/15 bg-[#080D19] text-white"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="bn-grad" className="text-white/80">Gradient Theme</Label>
                <select
                  id="bn-grad"
                  value={bannerGradient}
                  onChange={(e) => setBannerGradient(e.target.value)}
                  className="flex h-10 w-full rounded-md border border-white/15 bg-[#080D19] px-3 text-sm text-white"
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
                className="h-11 w-full rounded-full bg-[#FF6538] text-white hover:bg-[#FF8A54]"
              >
                <Plus className="h-4 w-4" />{" "}
                {busyKey === "create-banner" ? "Adding..." : "Add Banner Slide"}
              </Button>
            </form>

            <div className="space-y-3 lg:col-span-7">
              {banners.map((banner) => (
                <div
                  key={banner.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#245FFF]/25 bg-[#101A2D] p-4"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {banner.badge_text && (
                        <Badge className="bg-[#245FFF]/30 text-[#9FC5FF]">
                          {banner.badge_text}
                        </Badge>
                      )}
                      <strong className="text-sm text-white">{banner.headline}</strong>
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
                      className="text-white/60 hover:bg-red-500/15 hover:text-red-400"
                      onClick={() => void deleteBanner(banner.id)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </TabsContent>

          {/* REVIEWS TAB */}
          <TabsContent value="reviews" className="mt-6 space-y-3">
            {reviews.length === 0 ? (
              <p className="rounded-2xl border border-[#245FFF]/25 bg-[#101A2D] p-6 text-sm text-[#9FB0CC]">
                No customer reviews submitted yet.
              </p>
            ) : (
              reviews.map((review) => (
                <div
                  key={review.id}
                  className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-[#245FFF]/25 bg-[#101A2D] p-5"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2">
                      <MessageSquare className="h-4 w-4 text-[#4789FF]" />
                      <span className="text-amber-400">{"★".repeat(review.rating)}</span>
                      <strong className="text-sm text-white">{review.title}</strong>
                    </div>
                    <p className="text-xs text-[#9FB0CC]">{review.body}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <label className="flex cursor-pointer items-center gap-1.5 text-xs text-white/80">
                      <Switch
                        checked={review.is_published}
                        disabled={busyKey === `rev-${review.id}`}
                        onCheckedChange={(v) => void toggleReview(review, v)}
                      />
                      Published
                    </label>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      disabled={busyKey === `del-rev-${review.id}`}
                      aria-label="Delete review"
                      className="text-white/60 hover:bg-red-500/15 hover:text-red-400"
                      onClick={() => void deleteReview(review.id)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))
            )}
          </TabsContent>

          {/* COUPONS TAB */}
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
                  className="h-10 border-white/15 bg-[#080D19] text-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="cpn-kind" className="text-white/80">Type</Label>
                  <select
                    id="cpn-kind"
                    value={couponKind}
                    onChange={(e) => setCouponKind(e.target.value as DiscountType)}
                    className="flex h-10 w-full rounded-md border border-white/15 bg-[#080D19] px-3 text-sm text-white"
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
                    className="h-10 border-white/15 bg-[#080D19] text-white"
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
                    className="h-10 border-white/15 bg-[#080D19] text-white"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cpn-exp" className="text-white/80">Expiry Date</Label>
                  <Input
                    id="cpn-exp"
                    type="date"
                    value={couponExpiry}
                    onChange={(e) => setCouponExpiry(e.target.value)}
                    className="h-10 border-white/15 bg-[#080D19] text-white"
                  />
                </div>
              </div>
              <Button
                type="submit"
                disabled={busyKey === "create-coupon"}
                className="h-11 w-full rounded-full bg-[#245FFF] text-white hover:bg-[#4789FF]"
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

          {/* MARKETING TAB */}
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
                  className="h-10 border-white/15 bg-[#080D19] text-white"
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
                  className="h-10 border-white/15 bg-[#080D19] text-white"
                />
              </div>
              <Button
                type="submit"
                disabled={busyKey === "campaign"}
                className="h-11 rounded-full bg-[#FF6538] px-7 text-white hover:bg-[#FF8A54]"
              >
                {busyKey === "campaign" ? "Saving..." : "Save Campaign Copy"}
              </Button>
            </form>
          </TabsContent>
        </Tabs>
      </div>

      {/* ADD PRODUCT MODAL */}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="max-w-lg border-[#245FFF]/35 bg-[#101A2D] text-white">
          <DialogHeader>
            <DialogTitle className="font-display text-xl uppercase text-white">
              Add New Product
            </DialogTitle>
            <DialogDescription className="text-xs text-[#9FB0CC]">
              Publish a new charger or cable directly to your AMBLAZE catalog.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void createProduct(e)} className="space-y-3.5">
            <div className="space-y-1">
              <Label htmlFor="np-name" className="text-white/80">Product Name *</Label>
              <Input
                id="np-name"
                value={newName}
                onChange={(e) => {
                  setNewName(e.target.value);
                  if (!newSlug) setNewSlug(slugify(e.target.value));
                }}
                placeholder="Amblaze 45W PD Wall Charger"
                className="border-white/15 bg-[#080D19] text-white"
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="np-slug" className="text-white/80">Slug *</Label>
                <Input
                  id="np-slug"
                  value={newSlug}
                  onChange={(e) => setNewSlug(slugify(e.target.value))}
                  placeholder="charger-45w-pd"
                  className="border-white/15 bg-[#080D19] text-white"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="np-cat" className="text-white/80">Category *</Label>
                <select
                  id="np-cat"
                  value={newCategoryId || categories[0]?.id || ""}
                  onChange={(e) => setNewCategoryId(e.target.value)}
                  className="flex h-9 w-full rounded-md border border-white/15 bg-[#080D19] px-3 text-sm text-white"
                >
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="np-price" className="text-white/80">Price (₹) *</Label>
                <Input
                  id="np-price"
                  type="number"
                  value={newPrice}
                  onChange={(e) => setNewPrice(e.target.value)}
                  className="border-white/15 bg-[#080D19] text-white"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="np-stock" className="text-white/80">Initial Stock *</Label>
                <Input
                  id="np-stock"
                  type="number"
                  value={newStock}
                  onChange={(e) => setNewStock(e.target.value)}
                  className="border-white/15 bg-[#080D19] text-white"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="np-watt" className="text-white/80">Wattage (W)</Label>
                <Input
                  id="np-watt"
                  type="number"
                  value={newWattage}
                  onChange={(e) => setNewWattage(e.target.value)}
                  placeholder="45"
                  className="border-white/15 bg-[#080D19] text-white"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="np-conn" className="text-white/80">Connector</Label>
                <Input
                  id="np-conn"
                  value={newConnector}
                  onChange={(e) => setNewConnector(e.target.value)}
                  placeholder="Type-C PD"
                  className="border-white/15 bg-[#080D19] text-white"
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="np-img" className="text-white/80">Primary Image URL (Optional)</Label>
              <Input
                id="np-img"
                value={newImageUrl}
                onChange={(e) => setNewImageUrl(e.target.value)}
                placeholder="/products/charger-45w/view-01.jpg"
                className="border-white/15 bg-[#080D19] text-white"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="np-desc" className="text-white/80">Description</Label>
              <Textarea
                id="np-desc"
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
                rows={2}
                placeholder="Key product highlights..."
                className="border-white/15 bg-[#080D19] text-white"
              />
            </div>
            <Button
              type="submit"
              disabled={busyKey === "create-product"}
              className="h-11 w-full rounded-full bg-[#FF6538] font-semibold text-white hover:bg-[#FF8A54]"
            >
              {busyKey === "create-product" ? "Publishing..." : "Publish Product"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </main>
  );
}
