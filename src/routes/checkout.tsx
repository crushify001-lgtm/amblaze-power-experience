import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  Lock,
  Mail,
  MapPin,
  PackageSearch,
  ShieldCheck,
  Tag,
  Truck,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { formatPrice, productsQueryOptions } from "@/lib/catalog";
import { createGuestVerificationToken, isGuestVerificationToken } from "@/lib/security-guards";
import {
  checkGuestEmailVerificationFn,
  createRazorpayOrderFn,
  verifyRazorpayPaymentFn,
} from "@/lib/razorpay.functions";
import { useAuth, useCart } from "@/components/storefront/app-context";
import { DownloadInvoiceButton } from "@/components/storefront/download-invoice-button";

const COUPON_STORAGE_KEY = "amblaze.coupon.v1";
const OTP_COOLDOWN_KEY = "amblaze_otp_cooldown_expires_at";
const GUEST_VERIFICATION_REQUEST_KEY = "amblaze_guest_verification_request";
const VERIFIED_GUEST_EMAIL_KEY = "amblaze_verified_guest_email";
const VERIFICATION_CHANNEL = "amblaze_email_verification";
const LINK_COOLDOWN_SECONDS = 180;
const POLL_INTERVAL_MS = 2500;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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

function formatCountdown(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

function getEstimatedDaysForPin(pin: string): string {
  const prefix = pin.slice(0, 2);
  if (["11", "20"].includes(prefix)) return "1–2 business days";
  if (["12", "30", "38", "40", "41", "50", "56", "60", "70"].includes(prefix)) {
    return "2–3 business days";
  }
  if (["78", "79", "18", "19"].includes(prefix)) return "4–6 business days";
  return "3–5 business days";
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

interface ConfirmedOrderSummary {
  orderNumber: string;
  email: string;
  destination: string;
  totalPaid: number;
}

type CheckoutErrors = Partial<Record<keyof CheckoutFormState, string>>;

function CheckoutPage() {
  const { data: products } = useSuspenseQuery(productsQueryOptions);
  const { items, remove } = useCart();
  const { user } = useAuth();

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
  const [confirmedOrder, setConfirmedOrder] = useState<ConfirmedOrderSummary | null>(null);
  const [copiedOrder, setCopiedOrder] = useState(false);

  // Guest Email Confirmation Link State
  const [guestEmailVerified, setGuestEmailVerified] = useState(false);
  const [guestVerificationToken, setGuestVerificationToken] = useState<string | null>(null);
  const [linkSent, setLinkSent] = useState(false);
  const [sendingLink, setSendingLink] = useState(false);
  const [cooldownLeft, setCooldownLeft] = useState(0);

  const fullNameInputRef = useRef<HTMLInputElement | null>(null);
  const pollingInFlightRef = useRef(false);

  // Pincode Auto-Fill State
  const [lookingUpPin, setLookingUpPin] = useState(false);
  const [pinDeliveryHint, setPinDeliveryHint] = useState<string | null>(null);

  // Coupon State
  const [couponInput, setCouponInput] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<Tables<"coupons"> | null>(null);
  const [checkingCoupon, setCheckingCoupon] = useState(false);

  const isEmailVerified = Boolean(user?.email) || guestEmailVerified;
  const isEmailValid = EMAIL_REGEX.test(form.email.trim());

  const unlockVerifiedEmail = useCallback((verifiedEmail: string) => {
    const normalized = verifiedEmail.trim().toLowerCase();
    if (!normalized) return;
    setForm((prev) => ({ ...prev, email: normalized }));
    setGuestEmailVerified((already) => {
      if (!already) {
        toast.success("Email confirmed! You can now complete your delivery details.");
        window.setTimeout(() => {
          fullNameInputRef.current?.focus();
        }, 100);
      }
      return true;
    });
    setLinkSent(false);
  }, []);

  // Sync authenticated user email
  useEffect(() => {
    if (user?.email) {
      setForm((prev) => ({ ...prev, email: user.email ?? prev.email }));
    }
  }, [user?.email]);

  // Restore persisted 3-minute confirmation link cooldown across tab refreshes
  useEffect(() => {
    if (typeof window === "undefined") return;
    const raw = window.sessionStorage.getItem(OTP_COOLDOWN_KEY);
    if (!raw) return;
    const expiresAt = Number(raw);
    if (Number.isFinite(expiresAt) && expiresAt > Date.now()) {
      setCooldownLeft(Math.ceil((expiresAt - Date.now()) / 1000));
    } else {
      window.sessionStorage.removeItem(OTP_COOLDOWN_KEY);
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const raw = window.sessionStorage.getItem(GUEST_VERIFICATION_REQUEST_KEY);
    if (!raw) return;

    try {
      const parsed: unknown = JSON.parse(raw);
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
        window.sessionStorage.removeItem(GUEST_VERIFICATION_REQUEST_KEY);
        return;
      }
      const request = parsed as Record<string, unknown>;
      const requestEmail = request["email"];
      const requestToken = request["token"];
      const expiresAt = request["expiresAt"];
      if (
        typeof requestEmail === "string" &&
        requestEmail === form.email.trim().toLowerCase() &&
        isGuestVerificationToken(requestToken) &&
        typeof expiresAt === "number" &&
        expiresAt > Date.now()
      ) {
        setGuestVerificationToken(requestToken);
        setLinkSent(true);
      } else if (typeof expiresAt === "number" && expiresAt <= Date.now()) {
        window.sessionStorage.removeItem(GUEST_VERIFICATION_REQUEST_KEY);
        setGuestVerificationToken(null);
        setLinkSent(false);
      }
    } catch {
      window.sessionStorage.removeItem(GUEST_VERIFICATION_REQUEST_KEY);
    }
  }, [form.email]);

  // Tick cooldown timer every second
  useEffect(() => {
    if (cooldownLeft <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownLeft((prev) => {
        if (prev <= 1) {
          if (typeof window !== "undefined") {
            window.sessionStorage.removeItem(OTP_COOLDOWN_KEY);
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownLeft]);

  // Real-time same-browser sync (Supabase Auth + localStorage + BroadcastChannel)
  useEffect(() => {
    if (typeof window === "undefined") return;

    const storedEmail = window.localStorage.getItem(VERIFIED_GUEST_EMAIL_KEY)?.trim().toLowerCase();
    if (storedEmail && EMAIL_REGEX.test(storedEmail)) {
      setForm((prev) => ({ ...prev, email: prev.email || storedEmail }));
      if (!form.email || form.email.trim().toLowerCase() === storedEmail) {
        setGuestEmailVerified(true);
        setLinkSent(false);
      }
    }

    const { data: authSubscription } = supabase.auth.onAuthStateChange((_event, session) => {
      const sessionEmail = session?.user?.email?.trim().toLowerCase();
      if (sessionEmail) {
        unlockVerifiedEmail(sessionEmail);
      }
    });

    const handleStorage = (event: StorageEvent) => {
      if (event.key !== VERIFIED_GUEST_EMAIL_KEY) return;
      if (event.newValue && EMAIL_REGEX.test(event.newValue.trim())) {
        unlockVerifiedEmail(event.newValue);
      } else if (event.newValue === null) {
        setGuestEmailVerified(false);
      }
    };
    window.addEventListener("storage", handleStorage);

    let channel: BroadcastChannel | null = null;
    try {
      if ("BroadcastChannel" in window) {
        channel = new BroadcastChannel(VERIFICATION_CHANNEL);
        channel.onmessage = (event: MessageEvent<{ type?: string; email?: string }>) => {
          if (event.data?.type === "confirmed" && event.data.email) {
            unlockVerifiedEmail(event.data.email);
          } else if (event.data?.type === "denied") {
            setGuestEmailVerified(false);
            setLinkSent(false);
            toast.error("Email verification was denied.");
          }
        };
      }
    } catch {
      channel = null;
    }

    return () => {
      authSubscription.subscription.unsubscribe();
      window.removeEventListener("storage", handleStorage);
      channel?.close();
    };
  }, [form.email, unlockVerifiedEmail]);

  // Database-backed polling (every 2.5s) + instant visibilitychange/focus re-check
  // Solves mobile in-app browser (Gmail / Apple Mail WebView) -> Chrome / Safari sandbox isolation
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (isEmailVerified || !linkSent) return;
    if (!guestVerificationToken) return;
    const cleanedEmail = form.email.trim().toLowerCase();
    if (!EMAIL_REGEX.test(cleanedEmail)) return;

    let cancelled = false;

    const pollServer = async () => {
      if (cancelled || pollingInFlightRef.current) return;
      pollingInFlightRef.current = true;
      try {
        const res = await checkGuestEmailVerificationFn({
          data: { email: cleanedEmail, verificationToken: guestVerificationToken },
        });
        if (cancelled) return;
        if (res.verified) {
          window.localStorage.setItem(VERIFIED_GUEST_EMAIL_KEY, cleanedEmail);
          unlockVerifiedEmail(cleanedEmail);
        } else if (res.denied) {
          setGuestEmailVerified(false);
          setLinkSent(false);
          toast.error("Email verification was denied. You can request a new link after the cooldown.");
        }
      } catch {
        // Ignore transient network errors during polling
      } finally {
        pollingInFlightRef.current = false;
      }
    };

    void pollServer();
    const intervalId = window.setInterval(() => {
      void pollServer();
    }, POLL_INTERVAL_MS);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === "visible") {
        void pollServer();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityOrFocus);
    window.addEventListener("focus", handleVisibilityOrFocus);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
      window.removeEventListener("focus", handleVisibilityOrFocus);
    };
  }, [form.email, guestVerificationToken, isEmailVerified, linkSent, unlockVerifiedEmail]);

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

  // Auto-fill City & State when a 6-digit Indian pincode is entered
  useEffect(() => {
    const pin = form.pinCode.trim();
    if (!/^[1-9]\d{5}$/.test(pin)) {
      setPinDeliveryHint(null);
      return;
    }

    let cancelled = false;
    setLookingUpPin(true);

    void fetch(`https://api.postalpincode.in/pincode/${pin}`)
      .then((res) => res.json())
      .then((json: unknown) => {
        if (cancelled) return;
        const first = Array.isArray(json)
          ? (json[0] as { Status?: string; PostOffice?: Array<{ District?: string; State?: string }> })
          : null;
        const office = first?.Status === "Success" ? first.PostOffice?.[0] : null;
        const days = getEstimatedDaysForPin(pin);
        if (office?.District && office?.State) {
          setForm((prev) => ({
            ...prev,
            city: office.District ?? prev.city,
            state: office.State ?? prev.state,
          }));
          setErrors((prev) => {
            const next = { ...prev };
            delete next.city;
            delete next.state;
            return next;
          });
          setPinDeliveryHint(`Estimated delivery to ${office.District} (${pin}): ${days} • Free Shipping`);
        } else {
          setPinDeliveryHint(`Estimated delivery to PIN ${pin}: ${days} • Free Shipping`);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPinDeliveryHint(`Estimated delivery to PIN ${pin}: ${getEstimatedDaysForPin(pin)} • Free Shipping`);
        }
      })
      .finally(() => {
        if (!cancelled) setLookingUpPin(false);
      });

    return () => {
      cancelled = true;
    };
  }, [form.pinCode]);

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
    if (
      key === "email" &&
      typeof value === "string" &&
      form.email.trim().toLowerCase() !== value.trim().toLowerCase()
    ) {
      setGuestEmailVerified(false);
      setLinkSent(false);
      setGuestVerificationToken(null);
      window.sessionStorage.removeItem(GUEST_VERIFICATION_REQUEST_KEY);
      window.localStorage.removeItem(VERIFIED_GUEST_EMAIL_KEY);
    }
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  async function handleSendConfirmationLink() {
    const cleanedEmail = form.email.trim().toLowerCase();
    if (!EMAIL_REGEX.test(cleanedEmail) || cooldownLeft > 0 || sendingLink) {
      return;
    }

    setSendingLink(true);
    const verificationToken = createGuestVerificationToken();
    const redirectUrl = new URL("/confirm-email", window.location.origin);
    redirectUrl.searchParams.set("email", cleanedEmail);
    redirectUrl.searchParams.set("verificationToken", verificationToken);
    const { error } = await supabase.auth.signInWithOtp({
      email: cleanedEmail,
      options: {
        shouldCreateUser: true,
        emailRedirectTo: redirectUrl.toString(),
      },
    });
    setSendingLink(false);

    if (error) {
      toast.error(error.message || "Could not send confirmation link. Please try again.");
      return;
    }

    const expiresAt = Date.now() + LINK_COOLDOWN_SECONDS * 1000;
    if (typeof window !== "undefined") {
      window.sessionStorage.setItem(OTP_COOLDOWN_KEY, String(expiresAt));
      window.sessionStorage.setItem(
        GUEST_VERIFICATION_REQUEST_KEY,
        JSON.stringify({
          email: cleanedEmail,
          token: verificationToken,
          expiresAt: Date.now() + 60 * 60 * 1000,
        }),
      );
    }
    setGuestVerificationToken(verificationToken);
    setCooldownLeft(LINK_COOLDOWN_SECONDS);
    setLinkSent(true);
    toast.success("Confirmation link sent to your email. Please check your inbox.");
  }

  function handleChangeVerifiedEmail() {
    const ok = window.confirm("Changing your email will require re-verification. Continue?");
    if (!ok) return;
    setGuestEmailVerified(false);
    setLinkSent(false);
    setGuestVerificationToken(null);
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(VERIFIED_GUEST_EMAIL_KEY);
      window.sessionStorage.removeItem(GUEST_VERIFICATION_REQUEST_KEY);
    }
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
    if (!EMAIL_REGEX.test(form.email.trim())) {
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
    if (!isEmailVerified) {
      toast.error("Please verify your email address before proceeding to payment.");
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
      const accessToken = sessionData.session?.access_token ?? null;

      const orderData = await createRazorpayOrderFn({
        data: {
          accessToken,
          guestEmailVerificationToken: guestVerificationToken,
          items: lines.map((l) => ({ slug: l.product.slug, quantity: l.quantity })),
          couponCode: appliedCoupon?.code ?? null,
          customer: form,
        },
      });

      const snapshotDestination = `${form.city.trim()}, ${form.state.trim()} — ${form.pinCode.trim()}`;
      const snapshotEmail = form.email.trim().toLowerCase();
      const snapshotTotal = grandTotal;

      const rzp = new window.Razorpay({
        key: orderData.keyId,
        amount: orderData.amountPaise,
        currency: orderData.currency,
        name: "AMBLAZE",
        description: `Order ${orderData.orderNumber}`,
        order_id: orderData.razorpayOrderId,
        prefill: {
          name: form.fullName.trim(),
          email: snapshotEmail,
          contact: form.phone.trim(),
        },
        theme: { color: "#080D19" },
        handler: (response: RazorpaySuccessResponse) => {
          void verifyRazorpayPaymentFn({
            data: {
              accessToken,
              guestVerificationToken: orderData.guestVerificationToken,
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            },
          })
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
                window.sessionStorage.removeItem(GUEST_VERIFICATION_REQUEST_KEY);
                window.localStorage.removeItem(VERIFIED_GUEST_EMAIL_KEY);
              }
              setConfirmedOrder({
                orderNumber: orderData.orderNumber,
                email: snapshotEmail,
                destination: snapshotDestination,
                totalPaid: snapshotTotal,
              });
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

  function handleCopyOrderNumber(orderNum: string) {
    void navigator.clipboard?.writeText(orderNum);
    setCopiedOrder(true);
    toast.success("Order number copied to clipboard!");
    window.setTimeout(() => setCopiedOrder(false), 2500);
  }

  if (confirmedOrder) {
    const trackUrl = `/track-order?order=${encodeURIComponent(confirmedOrder.orderNumber)}&email=${encodeURIComponent(confirmedOrder.email)}`;
    return (
      <main className="mx-auto w-full max-w-[680px] px-4 py-12 sm:px-6 sm:py-16">
        <div className="rounded-3xl border border-border bg-white p-6 text-center shadow-sm sm:p-10">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
            <CheckCircle2 className="h-8 w-8" />
          </div>
          <p className="eyebrow">AMBLAZE / PAYMENT VERIFIED</p>
          <h1 className="text-2xl font-bold text-[#080D19] sm:text-3xl">Order Confirmed!</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Your payment has been captured and verified via Razorpay.
          </p>

          <div className="mt-6 rounded-2xl border border-[#245FFF]/25 bg-[#080D19] p-5 text-[#F7F8FA]">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-slate-300">
              Your Order Number
            </p>
            <div className="mt-2 flex flex-wrap items-center justify-center gap-3">
              <span className="font-mono text-xl font-bold tracking-wider text-[#F7F8FA] sm:text-2xl">
                {confirmedOrder.orderNumber}
              </span>
              <button
                type="button"
                onClick={() => handleCopyOrderNumber(confirmedOrder.orderNumber)}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#101A2D] px-3.5 text-xs font-semibold text-[#F7F8FA] ring-1 ring-slate-600/50 transition hover:bg-[#245FFF]"
              >
                {copiedOrder ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" /> Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" /> Copy
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-left text-xs leading-relaxed text-amber-950">
            <strong>Please save this order number.</strong> You will need your Order Number and
            Email (<strong>{confirmedOrder.email}</strong>) to track your package delivery.
          </div>

          <div className="mt-5 grid grid-cols-1 gap-3 rounded-2xl border border-border bg-[#f5f7fc] p-4 text-left text-xs sm:grid-cols-2">
            <div className="flex items-start gap-2.5">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#245FFF]" />
              <div>
                <p className="font-semibold text-[#080D19]">Shipping Destination</p>
                <p className="mt-0.5 text-muted-foreground">{confirmedOrder.destination}</p>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <div>
                <p className="font-semibold text-[#080D19]">Total Paid (Razorpay)</p>
                <p className="mt-0.5 font-bold text-[#080D19]">
                  {formatPrice(confirmedOrder.totalPaid)}
                </p>
              </div>
            </div>
          </div>

          <div className="mt-7 flex flex-col flex-wrap justify-center gap-3 sm:flex-row">
            <DownloadInvoiceButton
              orderNumber={confirmedOrder.orderNumber}
              email={confirmedOrder.email}
              variant="primary"
              className="h-11 px-6"
            />
            <a
              href={trackUrl}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-[#FF6538] px-6 text-sm font-semibold text-[#F7F8FA] transition hover:bg-[#FF8A54]"
            >
              <PackageSearch className="h-4 w-4" /> Track Order Now
            </a>
            {user && (
              <Button asChild variant="outline" className="h-11 rounded-full px-6">
                <Link to="/account/orders">View Your Orders</Link>
              </Button>
            )}
            <Button asChild variant="outline" className="h-11 rounded-full px-6">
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
    <main className="mx-auto w-full max-w-[1320px] px-4 py-8 sm:px-6 md:py-14">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-border pb-5 sm:mb-8 sm:pb-6">
        <div>
          <p className="eyebrow">AMBLAZE / SECURE CHECKOUT</p>
          <h1 className="text-2xl font-bold text-[#080D19] sm:text-3xl md:text-4xl">
            Delivery &amp; Payment
          </h1>
        </div>
        <Link to="/cart" className="text-link inline-flex min-h-[44px] items-center">
          <ArrowLeft className="h-4 w-4" /> Back to bag
        </Link>
      </div>

      {lines.length === 0 ? (
        <div className="rounded-2xl border border-border bg-white p-8 text-center sm:p-10">
          <h2 className="text-lg font-semibold text-[#080D19] sm:text-xl">Nothing to check out yet</h2>
          <p className="mt-2 text-sm text-muted-foreground">Add products to your bag first.</p>
          <Button asChild className="mt-6 h-11 rounded-full bg-[#FF6538] px-6 text-[#F7F8FA] hover:bg-[#FF8A54]">
            <Link to="/shop/{-$category}" params={{}} search={{ q: "", sort: "featured" }}>
              Continue Browsing
            </Link>
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:gap-8">
          <form
            onSubmit={(event) => void handleRazorpayCheckout(event)}
            noValidate
            className="space-y-6 rounded-2xl border border-border bg-white p-5 sm:p-6 lg:col-span-7"
          >
            {/* Step 1: Contact Email Confirmation Link Gate */}
            <div className="rounded-2xl border border-slate-200 bg-[#080D19]/[0.02] p-4 sm:p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Mail className="h-4 w-4 text-[#245FFF]" />
                  <h2 className="text-sm font-bold text-[#080D19] sm:text-base">
                    Contact &amp; Email Verification
                  </h2>
                </div>
                {user ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                    <Check className="h-3.5 w-3.5" /> Verified Account
                  </span>
                ) : guestEmailVerified ? (
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                      <Check className="h-3.5 w-3.5" /> Email Verified
                    </span>
                    <button
                      type="button"
                      onClick={handleChangeVerifiedEmail}
                      className="text-xs font-medium text-[#245FFF] hover:underline"
                    >
                      Change email
                    </button>
                  </div>
                ) : (
                  <Link to="/account" className="text-xs font-semibold text-[#245FFF] hover:underline">
                    Have an account? Sign in
                  </Link>
                )}
              </div>

              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end">
                <div className="flex-1 space-y-1.5">
                  <Label htmlFor="checkout-email">Email Address *</Label>
                  <Input
                    id="checkout-email"
                    type="email"
                    className="h-11 bg-white"
                    value={form.email}
                    disabled={isEmailVerified}
                    onChange={(e) => updateField("email", e.target.value)}
                    placeholder="you@example.com"
                    aria-invalid={Boolean(errors.email)}
                  />
                </div>

                {!isEmailVerified && (
                  <Button
                    type="button"
                    disabled={!isEmailValid || sendingLink || cooldownLeft > 0}
                    onClick={() => void handleSendConfirmationLink()}
                    className="h-11 shrink-0 rounded-full bg-[#080D19] px-5 text-xs font-semibold text-[#F7F8FA] hover:bg-[#101A2D] disabled:opacity-50"
                  >
                    {sendingLink ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" /> Sending link...
                      </>
                    ) : cooldownLeft > 0 ? (
                      `Resend Link in ${formatCountdown(cooldownLeft)}`
                    ) : linkSent ? (
                      "Resend Confirmation Link"
                    ) : (
                      "Send Confirmation Link"
                    )}
                  </Button>
                )}
              </div>
              {errors.email && <p className="mt-1.5 text-xs text-destructive">{errors.email}</p>}

              {!isEmailVerified && !linkSent && (
                <p className="mt-2.5 text-xs text-muted-foreground">
                  Please verify your email address to unlock shipping details and place your order.
                </p>
              )}

              {!isEmailVerified && linkSent && (
                <div className="mt-3.5 flex items-start gap-2.5 rounded-xl border border-[#245FFF]/25 bg-[#245FFF]/5 px-4 py-3 text-xs leading-relaxed text-[#080D19]">
                  <Loader2 className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin text-[#245FFF]" />
                  <span>
                    Verification link sent to <strong>{form.email.trim()}</strong>. Open the link in
                    your inbox, tap <strong>Confirm</strong>, and return here — checkout will unlock
                    automatically.
                  </span>
                </div>
              )}
            </div>

            {/* Step 2: Shipping Address (Locked until email verified) */}
            <fieldset
              disabled={!isEmailVerified}
              className={`space-y-4 transition-opacity ${
                isEmailVerified ? "opacity-100" : "pointer-events-none opacity-55"
              }`}
            >
              <h2 className="text-base font-bold text-[#080D19] sm:text-lg">Shipping Address</h2>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="checkout-name">Full Name *</Label>
                  <Input
                    ref={fullNameInputRef}
                    id="checkout-name"
                    className="h-11"
                    value={form.fullName}
                    onChange={(e) => updateField("fullName", e.target.value)}
                    placeholder="Your full name"
                    aria-invalid={Boolean(errors.fullName)}
                  />
                  {errors.fullName && <p className="text-xs text-destructive">{errors.fullName}</p>}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="checkout-phone">Phone Number *</Label>
                  <Input
                    id="checkout-phone"
                    type="tel"
                    className="h-11"
                    value={form.phone}
                    onChange={(e) => updateField("phone", e.target.value)}
                    placeholder="+91 98765 43210"
                    aria-invalid={Boolean(errors.phone)}
                  />
                  {errors.phone && <p className="text-xs text-destructive">{errors.phone}</p>}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="checkout-pin">6-Digit PIN Code * (Auto-fills City &amp; State)</Label>
                  <div className="relative">
                    <Input
                      id="checkout-pin"
                      className="h-11"
                      inputMode="numeric"
                      maxLength={6}
                      value={form.pinCode}
                      onChange={(e) => updateField("pinCode", e.target.value.replace(/\D/g, ""))}
                      placeholder="e.g. 400001"
                      aria-invalid={Boolean(errors.pinCode)}
                    />
                    {lookingUpPin && (
                      <Loader2 className="absolute right-3 top-3.5 h-4 w-4 animate-spin text-[#245FFF]" />
                    )}
                  </div>
                  {errors.pinCode && <p className="text-xs text-destructive">{errors.pinCode}</p>}
                </div>

                {pinDeliveryHint && (
                  <div className="flex items-center gap-2 rounded-xl bg-emerald-50/90 px-3.5 py-2.5 text-xs font-medium text-emerald-800 sm:col-span-2">
                    <Truck className="h-4 w-4 shrink-0" />
                    <span>{pinDeliveryHint}</span>
                  </div>
                )}

                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="checkout-street">Street Address *</Label>
                  <Input
                    id="checkout-street"
                    className="h-11"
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
                    className="h-11"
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
                    className="h-11"
                    value={form.state}
                    onChange={(e) => updateField("state", e.target.value)}
                    placeholder="State"
                    aria-invalid={Boolean(errors.state)}
                  />
                  {errors.state && <p className="text-xs text-destructive">{errors.state}</p>}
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
            </fieldset>

            <div className="flex items-start gap-2.5 rounded-xl bg-[#f5f7fc] p-4 text-xs leading-relaxed text-muted-foreground">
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
              disabled={!isEmailVerified || submitting}
              className="h-12 w-full rounded-full bg-[#FF6538] text-sm font-semibold text-[#F7F8FA] hover:bg-[#FF8A54] disabled:opacity-50 sm:text-base"
            >
              <Lock className="h-4 w-4" />{" "}
              {!isEmailVerified
                ? "Verify Email to Pay"
                : submitting
                  ? "Opening Razorpay..."
                  : `Pay ${formatPrice(grandTotal)} with Razorpay`}
            </Button>
          </form>

          <aside className="lg:col-span-5">
            <div className="space-y-5 rounded-2xl border border-border bg-white p-5 sm:p-6">
              <h2 className="text-base font-bold text-[#080D19] sm:text-lg">Order Summary</h2>
              <div className="divide-y divide-border">
                {lines.map(({ product, quantity }) => (
                  <div key={product.id} className="flex items-start justify-between gap-3 py-3 text-sm">
                    <div className="min-w-0">
                      <p className="font-medium text-[#080D19]">{product.name}</p>
                      <p className="text-xs text-muted-foreground">Qty: {quantity}</p>
                    </div>
                    <span className="shrink-0 font-semibold text-[#080D19]">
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
                    className="h-11"
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value)}
                    placeholder="e.g. AMBLAZE10"
                    disabled={checkingCoupon}
                  />
                  <Button type="submit" variant="outline" className="h-11 px-5" disabled={checkingCoupon}>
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
                      className="p-1"
                    >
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
