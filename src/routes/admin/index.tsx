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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";
import type { Database, Tables } from "@/integrations/supabase/types";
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

function AdminVaultRoute() {
  // Always starts locked on every visit — storefront login never bypasses this gate
  const [stage, setStage] = useState<VaultStage>("credentials");
  const [adminEmail, setAdminEmail] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [attemptsLeft, setAttemptsLeft] = useState<number>(3);
  const [authBusy, setAuthBusy] = useState(false);

  // TOTP Authenticator state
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

    // 1. Check server-side 3-strike lockout BEFORE attempting login
    const lockState = await checkLockout(cleanedEmail);
    if (lockState.is_locked) {
      setAuthBusy(false);
      setStage("locked");
      return;
    }

    // 2. Always require fresh email + password sign-in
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

    // 3. Verify server-side DB admin role via has_role RPC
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

    // 4. Credentials + DB admin role valid -> Check Authenticator App (TOTP MFA) status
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

    // First-time admin login: clean up any stale unverified TOTP factors, then enroll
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
        `Could not start Authenticator setup: ${enrollError?.message ?? "Ensure TOTP MFA is enabled in Supabase Auth settings."}`,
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
      <main className="min-h-[80vh] bg-[#080D19] px-4 py-16 text-white flex items-center justify-center">
        <div className="w-full max-w-md rounded-3xl border border-red-500/40 bg-[#101A2D] p-8 text-center shadow-2xl">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-red-500/20 text-red-400">
            <Lock className="h-7 w-7" />
          </div>
          <h1 className="font-display text-2xl font-bold uppercase tracking-tight text-white">
            Admin Account Locked
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[#9FB0CC]">
            This admin account has been locked after 3 failed verification attempts. To restore
            access, reset the lockout record manually via SQL in your Supabase database.
          </p>
          <Button asChild variant="outline" className="mt-6 rounded-full border-white/20 bg-white/5 text-white hover:bg-white/10">
            <Link to="/">Return to Storefront</Link>
          </Button>
        </div>
      </main>
    );
  }

  if (stage === "credentials") {
    return (
      <main className="min-h-[80vh] bg-[#080D19] px-4 py-14 text-white flex items-center justify-center">
        <form
          onSubmit={(e) => void handleCredentialsSubmit(e)}
          className="w-full max-w-md space-y-5 rounded-3xl border border-[#245FFF]/35 bg-[#101A2D] p-7 shadow-2xl shadow-[#245FFF]/10"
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
            <Label htmlFor="vault-email" className="text-white/80">
              Admin Email
            </Label>
            <Input
              id="vault-email"
              type="email"
              autoComplete="username"
              value={adminEmail}
              onChange={(e) => setAdminEmail(e.target.value)}
              placeholder="admin@domain.com"
              className="border-white/15 bg-[#080D19] text-white placeholder:text-white/35"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="vault-password" className="text-white/80">
              Admin Password
            </Label>
            <Input
              id="vault-password"
              type="password"
              autoComplete="current-password"
              value={adminPassword}
              onChange={(e) => setAdminPassword(e.target.value)}
              placeholder="••••••••••••"
              className="border-white/15 bg-[#080D19] text-white placeholder:text-white/35"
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
      <main className="min-h-[80vh] bg-[#080D19] px-4 py-14 text-white flex items-center justify-center">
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
                ? "First-time setup: scan this QR code with Google Authenticator, Authy, or 1Password, then enter the 6-digit code below."
                : "Open your linked Authenticator app and enter the current 6-digit code to unlock the panel."}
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
            <Label htmlFor="totp-code" className="text-white/80">
              6-Digit Authenticator Code
            </Label>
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
                className="border-white/15 bg-[#080D19] pl-10 text-center font-mono text-lg tracking-[0.35em] text-white"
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

  const products = productsQuery.data ?? [];
  const orders = ordersQuery.data ?? [];
  const coupons = couponsQuery.data ?? [];
  const banners = bannersQuery.data ?? [];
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
      toast.error("Update blocked by database RLS policy.");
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
    <main className="min-h-screen bg-[#080D19] px-3 py-8 text-white sm:px-6 md:py-14">
      <div className="mx-auto w-full max-w-[1320px]">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-[#245FFF]/25 pb-6">
          <div>
            <p className="eyebrow eyebrow--light">AMBLAZE / VERIFIED 2FA SESSION</p>
            <h1 className="font-display text-2xl font-bold tracking-tight uppercase text-white sm:text-3xl md:text-4xl">
              Store Operations
            </h1>
            <p className="mt-1 text-xs text-[#9FB0CC]">{adminEmail}</p>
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
              type="button"
              variant="outline"
              onClick={onLockVault}
              className="rounded-full border-red-400/30 bg-red-500/10 text-red-200 hover:bg-red-500/20"
            >
              <LogOut className="h-4 w-4" /> Lock Panel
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
