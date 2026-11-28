import { useEffect, useMemo, useState, type FormEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { ArrowLeft, Clock, Lock, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { formatPrice, productsQueryOptions } from "@/lib/catalog";
import { useAuth, useCart } from "@/components/storefront/app-context";

const COUPON_STORAGE_KEY = "amblaze.coupon.v1";

export const Route = createFileRoute("/checkout")({
  loader: async ({ context }) => {
    await context.queryClient.ensureQueryData(productsQueryOptions);
  },
  head: () => ({
    meta: [
      { title: "Checkout | AMBLAZE" },
      { name: "description", content: "Complete your delivery details for your AMBLAZE order." },
    ],
  }),
  component: CheckoutPage,
});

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

function CheckoutPage() {
  const { data: products } = useSuspenseQuery(productsQueryOptions);
  const { items } = useCart();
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
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [createdOrderNumber, setCreatedOrderNumber] = useState<string | null>(null);
  const [appliedCoupon, setAppliedCoupon] = useState<Tables<"coupons"> | null>(null);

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
      .eq("code", savedCode)
      .eq("is_active", true)
      .maybeSingle()
      .then(({ data }) => {
        if (data) setAppliedCoupon(data);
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
  const grandTotal = Math.max(0, subtotal - discount + deliveryFee);

  function updateField<K extends keyof CheckoutFormState>(key: K, value: CheckoutFormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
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

  async function handlePayNow(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lines.length === 0) {
      toast.error("Your bag is empty.");
      return;
    }

    const validationErrors = validate();
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      toast.error("Please check the highlighted delivery fields.");
      return;
    }

    setSubmitting(true);
    const { data: order, error: orderError } = await supabase
      .from("orders")
      .insert({
        user_id: user?.id ?? null,
        recipient_name: form.fullName.trim(),
        email: form.email.trim().toLocaleLowerCase(),
        phone: form.phone.trim(),
        shipping_address: {
          street_address: form.streetAddress.trim(),
          city: form.city.trim(),
          state: form.state.trim(),
          postal_code: form.pinCode.trim(),
          delivery_notes: form.deliveryNotes.trim(),
        },
        subtotal_inr: subtotal,
        delivery_fee_inr: deliveryFee,
        total_inr: grandTotal,
        coupon_code: appliedCoupon?.code ?? null,
        status: "placed",
        payment_status: "unpaid",
      })
      .select("id, order_number")
      .single();

    if (orderError || !order) {
      setSubmitting(false);
      toast.error("We couldn't save your draft order. Please try again.");
      return;
    }

    const orderItemRows = lines.map(({ product, quantity }) => ({
      order_id: order.id,
      product_id: product.id,
      product_name: product.name,
      product_slug: product.slug,
      quantity,
      unit_price_inr: product.price_inr,
    }));

    const { error: itemsError } = await supabase.from("order_items").insert(orderItemRows);
    setSubmitting(false);

    if (itemsError) {
      toast.error("Order reference created, but some line items failed to save.");
    }

    setCreatedOrderNumber(order.order_number);
    setPaymentModalOpen(true);
  }

  return (
    <main className="mx-auto w-full max-w-[1320px] px-5 py-10 md:py-14">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-border pb-6">
        <div>
          <p className="eyebrow">AMBLAZE / CHECKOUT</p>
          <h1 className="text-3xl font-bold text-[#080D19] md:text-4xl">Delivery Details</h1>
        </div>
        <Link to="/cart" className="text-link">
          <ArrowLeft className="h-4 w-4" /> Back to bag
        </Link>
      </div>

      {lines.length === 0 ? (
        <div className="rounded-2xl border border-border bg-white p-10 text-center">
          <h2 className="text-xl font-semibold text-[#080D19]">Nothing to check out yet</h2>
          <p className="mt-2 text-sm text-muted-foreground">Add products to your bag first.</p>
          <Button asChild className="mt-6 rounded-full bg-[#FF6538] hover:bg-[#FF8A54] text-white">
            <Link to="/shop/{-$category}" params={{}} search={{ q: "", sort: "featured" }}>
              Continue Browsing
            </Link>
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <form
            onSubmit={(event) => void handlePayNow(event)}
            noValidate
            className="space-y-5 rounded-2xl border border-border bg-white p-6 lg:col-span-7"
          >
            <h2 className="text-lg font-bold text-[#080D19]">Shipping Address</h2>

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
                  placeholder="Landmark, preferred delivery window, or gate instructions"
                  rows={3}
                />
              </div>
            </div>

            <div className="rounded-xl bg-[#f5f7fc] p-4 text-xs text-muted-foreground flex items-start gap-2.5">
              <ShieldCheck className="h-4 w-4 shrink-0 text-[#245FFF] mt-0.5" />
              <span>
                No card or UPI details are collected here. Submitting saves your draft order with
                status unpaid while our payment gateway is being finalized.
              </span>
            </div>

            <Button
              type="submit"
              size="lg"
              disabled={submitting}
              className="w-full rounded-full bg-[#FF6538] hover:bg-[#FF8A54] text-white font-semibold"
            >
              <Lock className="h-4 w-4" /> {submitting ? "Saving Order..." : "PAY NOW"}
            </Button>
          </form>

          <aside className="lg:col-span-5">
            <div className="rounded-2xl border border-border bg-white p-6 space-y-4">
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
                  <span>{deliveryFee === 0 ? "Complimentary" : formatPrice(deliveryFee)}</span>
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

      <Dialog open={paymentModalOpen} onOpenChange={setPaymentModalOpen}>
        <DialogContent className="max-w-md text-center">
          <DialogHeader className="items-center text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#FF6538]/15 text-[#FF6538]">
              <Clock className="h-6 w-6" />
            </div>
            <DialogTitle className="font-display text-xl font-bold tracking-tight text-[#080D19]">
              PAYMENTS ARE COMING SOON
            </DialogTitle>
            <DialogDescription className="pt-2 text-sm leading-relaxed text-muted-foreground">
              We&apos;re getting our payment experience ready. Your shopping experience is almost
              there.
            </DialogDescription>
          </DialogHeader>
          {createdOrderNumber && (
            <p className="rounded-lg bg-[#f5f7fc] px-3 py-2 text-xs font-medium text-[#080D19]">
              Draft Order Reference: <strong>{createdOrderNumber}</strong> (Unpaid)
            </p>
          )}
          <div className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
            <Button asChild variant="outline" className="rounded-full">
              <Link to="/cart" onClick={() => setPaymentModalOpen(false)}>
                Back to Cart
              </Link>
            </Button>
            <Button
              asChild
              className="rounded-full bg-[#FF6538] hover:bg-[#FF8A54] text-white"
            >
              <Link
                to="/shop/{-$category}"
                params={{}}
                search={{ q: "", sort: "featured" }}
                onClick={() => setPaymentModalOpen(false)}
              >
                Continue Browsing
              </Link>
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </main>
  );
}
