import { useEffect, useMemo, useState, type FormEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  CheckCircle2,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
  Tag,
  UserCheck,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";
import type { Tables } from "@/integrations/supabase/types";
import { formatPrice, productsQueryOptions } from "@/lib/catalog";
import { createRazorpayOrderFn, verifyRazorpayPaymentFn } from "@/lib/razorpay.functions";
import { useAuth, useCart } from "@/components/storefront/app-context";

const COUPON_STORAGE_KEY = "amblaze.coupon.v1";

export const Route = createFileRoute("/checkout")({
  loader: async ({ context }) => {
    await context.queryClient.ensureQueryData(productsQueryOptions);
  },
  head: () => ({
    meta: [
      { title: "Checkout | AMBLAZE" },
      {
        name: "description",
        content: "Complete your AMBLAZE order securely with Razorpay UPI, Cards, and Netbanking.",
      },
    ],
  }),
  component: CheckoutPage,
});

interface RazorpaySuccessResponse {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

interface RazorpayOptions {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  prefill: { name: string; email: string; contact: string };
  theme: { color: string };
  handler: (response: RazorpaySuccessResponse) => void;
  modal?: { ondismiss?: () => void };
}

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayOptions) => { open: () => void };
  }
}

function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof window === "undefined") {
      resolve(false);
      return;
    }
    if (window.Razorpay) {
      resolve(true);
      return;
    }
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

interface CheckoutFormState {
  fullName: string;
  email: string;
  phone: string;
  streetAddress: string;
  city: string;
  state: string;
  pinCode: string;
  deliveryNotes: string;
}

type CheckoutErrors = Partial<Record<keyof CheckoutFormState, string>>;

function CheckoutAuthGate() {
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authBusy, setAuthBusy] = useState(false);

  async function handleSignIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!authEmail.trim() || !authPassword) {
      toast.error("Enter both email and password.");
      return;
    }
    setAuthBusy(true);
    const { error } = await supabase.auth.signInWithPassword({
      email: authEmail.trim(),
      password: authPassword,
    });
    setAuthBusy(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Signed in! You can now complete your order.");
  }

  async function handleSignUp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!authEmail.trim() || authPassword.length < 6) {
      toast.error("Enter a valid email and a password of at least 6 characters.");
      return;
    }
    setAuthBusy(true);
    const { error } = await supabase.auth.signUp({
      email: authEmail.trim(),
      password: authPassword,
    });
    setAuthBusy(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Account created! If email confirmation is enabled, check your inbox.");
  }

  async function handleMagicLink() {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(authEmail.trim())) {
      toast.error("Enter a valid email address.");
      return;
    }
    setAuthBusy(true);
    const { error } = await supabase.auth.signInWithOtp({
      email: authEmail.trim(),
      options: {
        emailRedirectTo:
          typeof window !== "undefined" ? `${window.location.origin}/checkout` : undefined,
      },
    });
    setAuthBusy(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Magic sign-in link sent! Check your email.");
  }

  async function handleGoogleSignIn() {
    setAuthBusy(true);
    const result = await lovable.auth.signInWithOAuth("google", {
      redirect_uri:
        typeof window !== "undefined" ? `${window.location.origin}/checkout` : "/checkout",
    });
    setAuthBusy(false);
    if ("error" in result && result.error) {
      toast.error("Google sign-in could not be completed. Please try again.");
    }
  }

  return (
    <div className="mx-auto max-w-[500px] rounded-3xl border border-border bg-white p-7 shadow-sm">
      <div className="mb-4 inline-flex items-center gap-1.5 rounded-full bg-[#245FFF]/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#245FFF]">
        <UserCheck className="h-3.5 w-3.5" /> Account Required to Order
      </div>
      <h2 className="text-2xl font-bold text-[#080D19]">Sign in or create an account</h2>
      <p className="mt-1.5 text-sm text-muted-foreground">
        An AMBLAZE account is required to place orders, track live delivery status, and leave
        verified product reviews. Your bag is safely preserved.
      </p>

      <Button
        type="button"
        variant="outline"
        disabled={authBusy}
        className="mt-5 w-full rounded-full"
        onClick={() => void handleGoogleSignIn()}
      >
        <Sparkles className="h-4 w-4 text-[#245FFF]" /> Continue with Google
      </Button>

      <div className="my-5 flex items-center gap-3 text-xs text-muted-foreground">
        <span className="h-px flex-1 bg-border" />
        <span>OR CONTINUE WITH EMAIL</span>
        <span className="h-px flex-1 bg-border" />
      </div>

      <Tabs defaultValue="signin">
        <TabsList className="grid w-full grid-cols-2">
          <TabsTrigger value="signin">Sign In</TabsTrigger>
          <TabsTrigger value="signup">Create Account</TabsTrigger>
        </TabsList>

        <TabsContent value="signin" className="mt-4">
          <form onSubmit={(e) => void handleSignIn(e)} className="space-y-3.5">
            <div className="space-y-1.5">
              <Label htmlFor="chk-signin-email">Email</Label>
              <Input
                id="chk-signin-email"
                type="email"
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                placeholder="you@example.com"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="chk-signin-password">Password</Label>
              <Input
                id="chk-signin-password"
                type="password"
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                placeholder="••••••••"
              />
            </div>
            <Button
              type="submit"
              disabled={authBusy}
              className="w-full rounded-full bg-[#080D19] text-white hover:bg-[#101A2D]"
            >
              {authBusy ? "Signing in..." : "Sign In & Continue to Checkout"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={authBusy}
              className="w-full text-xs text-[#245FFF]"
              onClick={() => void handleMagicLink()}
            >
              <Mail className="h-3.5 w-3.5" /> Email me a Magic Sign-In Link
            </Button>
          </form>
        </TabsContent>

        <TabsContent value="signup" className="mt-4">
          <form onSubmit={(e) => void handleSignUp(e)} className="space-y-3.5">
            <div className="space-y-1.5">
              <Label htmlFor="chk-signup-email">Email</Label>
              <Input
                id="chk-signup-email"
                type="email"
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                placeholder="you@example.com"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="chk-signup-password">Password (min 6 characters)</Label>
              <Input
                id="chk-signup-password"
                type="password"
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                placeholder="Create a password"
              />
            </div>
            <Button
              type="submit"
              disabled={authBusy}
              className="w-full rounded-full bg-[#FF6538] text-white hover:bg-[#FF8A54]"
            >
              {authBusy ? "Creating account..." : "Create Account & Continue"}
            </Button>
          </form>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function CheckoutPage() {
  const { data: products } = useSuspenseQuery(productsQueryOptions);
  const { items, remove } = useCart();
  const { user, loading: authLoading } = useAuth();

  const [form, setForm] = useState<CheckoutFormState>({
    fullName: "",
    email: user?.email ?? "",
    phone: "",
    streetAddress: "",
    city: "",
    state: "",
    pinCode: "",
    deliveryNotes: "",
  });
  const [errors, setErrors] = useState<CheckoutErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [confirmedOrderNumber, setConfirmedOrderNumber] = useState<string | null>(null);

  const [couponInput, setCouponInput] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<Tables<"coupons"> | null>(null);
  const [checkingCoupon, setCheckingCoupon] = useState(false);

  useEffect(() => {
    if (user?.email) {
      setForm((prev) => ({ ...prev, email: prev.email || user.email || "" }));
    }
  }, [user?.email]);

  const savedAddressesQuery = useQuery({
    queryKey: ["checkout-addresses", user?.id],
    enabled: Boolean(user?.id),
    queryFn: async () => {
      if (!user) return [];
      const { data, error } = await supabase
        .from("addresses")
        .select("*")
        .eq("user_id", user.id)
        .order("is_default", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  useEffect(() => {
    const defaultAddress = savedAddressesQuery.data?.[0];
    if (!defaultAddress) return;
    setForm((prev) => ({
      fullName: prev.fullName || defaultAddress.recipient_name,
      email: prev.email || defaultAddress.email,
      phone: prev.phone || defaultAddress.phone,
      streetAddress:
        prev.streetAddress ||
        [defaultAddress.address_line_1, defaultAddress.address_line_2].filter(Boolean).join(", "),
      city: prev.city || defaultAddress.city,
      state: prev.state || defaultAddress.state,
      pinCode: prev.pinCode || defaultAddress.postal_code,
      deliveryNotes: prev.deliveryNotes || defaultAddress.delivery_instructions,
    }));
  }, [savedAddressesQuery.data]);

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
  const discount =
    appliedCoupon && subtotal >= appliedCoupon.minimum_order_inr
      ? appliedCoupon.discount_kind === "percentage"
        ? Math.min(subtotal, Math.round((subtotal * appliedCoupon.discount_value) / 100))
        : Math.min(subtotal, appliedCoupon.discount_value)
      : 0;
  const deliveryFee = 0;
  const grandTotal = Math.max(1, subtotal - discount + deliveryFee);

  function updateField<K extends keyof CheckoutFormState>(key: K, value: CheckoutFormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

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
      toast.error(`Coupon check failed: ${error.message}`);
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
      toast.error("This coupon has reached its usage limit.");
      return;
    }
    if (subtotal < data.minimum_order_inr) {
      toast.error(`Minimum order of ${formatPrice(data.minimum_order_inr)} required.`);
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

  function validate(): CheckoutErrors {
    const next: CheckoutErrors = {};
    if (!form.fullName.trim()) next.fullName = "Full name is required.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      next.email = "Enter a valid email address.";
    }
    if (!/^[0-9+\-\s]{10,15}$/.test(form.phone.trim())) {
      next.phone = "Enter a valid 10-digit phone number.";
    }
    if (!form.streetAddress.trim()) next.streetAddress = "Street address is required.";
    if (!form.city.trim()) next.city = "City is required.";
    if (!form.state.trim()) next.state = "State is required.";
    if (!/^\d{6}$/.test(form.pinCode.trim())) {
      next.pinCode = "Enter a valid 6-digit Indian PIN code.";
    }
    return next;
  }

  async function handleRazorpayCheckout(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) {
      toast.error("Please sign in or create an account to place your order.");
      return;
    }
    if (lines.length === 0) {
      toast.error("Your bag is empty.");
      return;
    }

    const validationErrors = validate();
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      toast.error("Please fix the highlighted delivery fields.");
      return;
    }

    setSubmitting(true);

    try {
      const sdkLoaded = await loadRazorpayScript();
      if (!sdkLoaded || !window.Razorpay) {
        setSubmitting(false);
        toast.error("Unable to load Razorpay Checkout. Check your internet connection and retry.");
        return;
      }

      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token;
      if (!accessToken) {
        setSubmitting(false);
        toast.error("Your session expired. Please sign in again.");
        return;
      }

      const orderData = await createRazorpayOrderFn({
        data: {
          accessToken,
          items: lines.map((l) => ({ slug: l.product.slug, quantity: l.quantity })),
          couponCode: appliedCoupon?.code ?? null,
          customer: form,
        },
      });

      const rzp = new window.Razorpay({
        key: orderData.keyId,
        amount: orderData.amountPaise,
        currency: orderData.currency,
        name: "AMBLAZE",
        description: `Order ${orderData.orderNumber}`,
        order_id: orderData.razorpayOrderId,
        prefill: {
          name: form.fullName.trim(),
          email: form.email.trim(),
          contact: form.phone.trim(),
        },
        theme: { color: "#080D19" },
        handler: (response: RazorpaySuccessResponse) => {
          void verifyRazorpayPaymentFn({ data: { accessToken, ...response } })
            .then((result) => {
              setSubmitting(false);
              if (!result.verified) {
                toast.error("Payment verification failed. Contact support with your order number.");
                return;
              }
              for (const line of lines) {
                remove(line.product.slug);
              }
              if (typeof window !== "undefined") {
                window.sessionStorage.removeItem(COUPON_STORAGE_KEY);
              }
              setConfirmedOrderNumber(orderData.orderNumber);
              toast.success(`Payment verified! Order ${orderData.orderNumber} placed.`);
            })
            .catch((err: unknown) => {
              setSubmitting(false);
              toast.error(
                err instanceof Error
                  ? err.message
                  : "Payment verification failed. Please check Your Orders.",
              );
            });
        },
        modal: {
          ondismiss: () => {
            setSubmitting(false);
            toast.message("Payment cancelled. Your bag is still saved.");
          },
        },
      });

      rzp.open();
    } catch (err) {
      setSubmitting(false);
      toast.error(
        err instanceof Error ? err.message : "Could not initialize Razorpay checkout.",
      );
    }
  }

  if (confirmedOrderNumber) {
    return (
      <main className="mx-auto w-full max-w-[680px] px-5 py-16 text-center">
        <div className="rounded-3xl border border-border bg-white p-10 shadow-sm">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
            <CheckCircle2 className="h-8 w-8" />
          </div>
          <p className="eyebrow">AMBLAZE / PAYMENT VERIFIED</p>
          <h1 className="text-3xl font-bold text-[#080D19]">Order Placed!</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Your payment has been captured and verified via Razorpay. Order reference:{" "}
            <strong className="text-[#080D19]">{confirmedOrderNumber}</strong>
          </p>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <Button asChild className="rounded-full bg-[#080D19] px-6 text-white">
              <Link to="/account/orders">View Your Orders</Link>
            </Button>
            <Button asChild variant="outline" className="rounded-full px-6">
              <Link to="/shop/{-$category}" params={{}} search={{ q: "", sort: "featured" }}>
                Continue Shopping
              </Link>
            </Button>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-[1320px] px-5 py-10 md:py-14">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-border pb-6">
        <div>
          <p className="eyebrow">AMBLAZE / SECURE CHECKOUT</p>
          <h1 className="text-3xl font-bold text-[#080D19] md:text-4xl">Delivery &amp; Payment</h1>
        </div>
        <Link to="/cart" className="text-link">
          <ArrowLeft className="h-4 w-4" /> Back to bag
        </Link>
      </div>

      {authLoading ? (
        <div className="py-16 text-center text-sm text-muted-foreground">Checking account...</div>
      ) : !user ? (
        <CheckoutAuthGate />
      ) : lines.length === 0 ? (
        <div className="rounded-2xl border border-border bg-white p-10 text-center">
          <h2 className="text-xl font-semibold text-[#080D19]">Nothing to check out yet</h2>
          <p className="mt-2 text-sm text-muted-foreground">Add products to your bag first.</p>
          <Button asChild className="mt-6 rounded-full bg-[#FF6538] text-white hover:bg-[#FF8A54]">
            <Link to="/shop/{-$category}" params={{}} search={{ q: "", sort: "featured" }}>
              Continue Browsing
            </Link>
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <form
            onSubmit={(event) => void handleRazorpayCheckout(event)}
            noValidate
            className="space-y-5 rounded-2xl border border-border bg-white p-6 lg:col-span-7"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-[#080D19]">Shipping Address</h2>
              <span className="text-xs text-muted-foreground">Signed in as {user.email}</span>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="checkout-name">Full Name *</Label>
                <Input
                  id="checkout-name"
                  value={form.fullName}
                  onChange={(e) => updateField("fullName", e.target.value)}
                  placeholder="Your full name"
                  aria-invalid={Boolean(errors.fullName)}
                />
                {errors.fullName && <p className="text-xs text-destructive">{errors.fullName}</p>}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="checkout-email">Email *</Label>
                <Input
                  id="checkout-email"
                  type="email"
                  value={form.email}
                  onChange={(e) => updateField("email", e.target.value)}
                  placeholder="you@example.com"
                  aria-invalid={Boolean(errors.email)}
                />
                {errors.email && <p className="text-xs text-destructive">{errors.email}</p>}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="checkout-phone">Phone Number *</Label>
                <Input
                  id="checkout-phone"
                  type="tel"
                  value={form.phone}
                  onChange={(e) => updateField("phone", e.target.value)}
                  placeholder="+91 98765 43210"
                  aria-invalid={Boolean(errors.phone)}
                />
                {errors.phone && <p className="text-xs text-destructive">{errors.phone}</p>}
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="checkout-street">Street Address *</Label>
                <Input
                  id="checkout-street"
                  value={form.streetAddress}
                  onChange={(e) => updateField("streetAddress", e.target.value)}
                  placeholder="House/Flat no., Street, Locality"
                  aria-invalid={Boolean(errors.streetAddress)}
                />
                {errors.streetAddress && (
                  <p className="text-xs text-destructive">{errors.streetAddress}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="checkout-city">City *</Label>
                <Input
                  id="checkout-city"
                  value={form.city}
                  onChange={(e) => updateField("city", e.target.value)}
                  placeholder="City"
                  aria-invalid={Boolean(errors.city)}
                />
                {errors.city && <p className="text-xs text-destructive">{errors.city}</p>}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="checkout-state">State *</Label>
                <Input
                  id="checkout-state"
                  value={form.state}
                  onChange={(e) => updateField("state", e.target.value)}
                  placeholder="State"
                  aria-invalid={Boolean(errors.state)}
                />
                {errors.state && <p className="text-xs text-destructive">{errors.state}</p>}
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="checkout-pin">6-Digit PIN Code *</Label>
                <Input
                  id="checkout-pin"
                  inputMode="numeric"
                  maxLength={6}
                  value={form.pinCode}
                  onChange={(e) => updateField("pinCode", e.target.value.replace(/\D/g, ""))}
                  placeholder="e.g. 201310"
                  aria-invalid={Boolean(errors.pinCode)}
                />
                {errors.pinCode && <p className="text-xs text-destructive">{errors.pinCode}</p>}
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="checkout-notes">Delivery Notes (Optional)</Label>
                <Textarea
                  id="checkout-notes"
                  value={form.deliveryNotes}
                  onChange={(e) => updateField("deliveryNotes", e.target.value)}
                  placeholder="Landmark or gate instructions"
                  rows={2}
                />
              </div>
            </div>

            <div className="flex items-start gap-2.5 rounded-xl bg-[#f5f7fc] p-4 text-xs text-muted-foreground">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#245FFF]" />
              <span>
                Secured by <strong>Razorpay</strong> — pay via UPI, Google Pay, PhonePe,
                Credit/Debit Cards, or Netbanking. Orders are confirmed only after server-side
                gateway capture verification.
              </span>
            </div>

            <Button
              type="submit"
              size="lg"
              disabled={submitting}
              className="h-12 w-full rounded-full bg-[#FF6538] font-semibold text-white hover:bg-[#FF8A54]"
            >
              <Lock className="h-4 w-4" />{" "}
              {submitting ? "Opening Razorpay..." : `Pay ${formatPrice(grandTotal)} with Razorpay`}
            </Button>
          </form>

          <aside className="lg:col-span-5">
            <div className="space-y-5 rounded-2xl border border-border bg-white p-6">
              <h2 className="text-lg font-bold text-[#080D19]">Order Summary</h2>
              <div className="divide-y divide-border">
                {lines.map(({ product, quantity }) => (
                  <div key={product.id} className="flex items-start justify-between gap-3 py-3 text-sm">
                    <div>
                      <p className="font-medium text-[#080D19]">{product.name}</p>
                      <p className="text-xs text-muted-foreground">Qty: {quantity}</p>
                    </div>
                    <span className="font-semibold text-[#080D19]">
                      {formatPrice(product.price_inr * quantity)}
                    </span>
                  </div>
                ))}
              </div>

              <form onSubmit={(e) => void applyCoupon(e)} className="space-y-2 border-t border-border pt-4">
                <Label htmlFor="chk-coupon" className="text-xs uppercase tracking-wider text-muted-foreground">
                  Coupon Code
                </Label>
                <div className="flex gap-2">
                  <Input
                    id="chk-coupon"
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value)}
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
                    <button type="button" onClick={removeCoupon} aria-label="Remove coupon">
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </form>

              <div className="space-y-2 border-t border-border pt-4 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Subtotal</span>
                  <span>{formatPrice(subtotal)}</span>
                </div>
                {discount > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>Coupon ({appliedCoupon?.code})</span>
                    <span>−{formatPrice(discount)}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Delivery Fee</span>
                  <span>Complimentary</span>
                </div>
                <div className="flex justify-between border-t border-border pt-3 text-base font-bold text-[#080D19]">
                  <span>Grand Total</span>
                  <span>{formatPrice(grandTotal)}</span>
                </div>
              </div>
            </div>
          </aside>
        </div>
      )}
    </main>
  );
}
