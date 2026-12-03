import { createServerFn } from "@tanstack/react-start";
import {
  canVerifyOrder,
  constantTimeTextEqual,
  normalizeTrackingLookup,
} from "@/lib/security-guards";

export interface RazorpayCartItemInput {
  slug: string;
  quantity: number;
}

export interface CreateRazorpayOrderInput {
  accessToken?: string | null;
  items: RazorpayCartItemInput[];
  couponCode: string | null;
  customer: {
    fullName: string;
    email: string;
    phone: string;
    streetAddress: string;
    city: string;
    state: string;
    pinCode: string;
    deliveryNotes: string;
  };
}

export interface CreateRazorpayOrderResult {
  orderId: string;
  orderNumber: string;
  razorpayOrderId: string;
  amountPaise: number;
  currency: string;
  keyId: string;
  confirmationToken: string | null;
}

export interface VerifyRazorpayPaymentInput {
  accessToken?: string | null;
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature?: string;
  confirmationToken?: string | null;
}

export interface VerifyRazorpayPaymentResult {
  verified: boolean;
}

export interface LookupTrackingInput {
  orderNumber: string;
  email: string;
}

export interface LookupTrackingResult {
  order_number: string;
  status: string;
  payment_status: string;
  placed_at: string;
  subtotal_inr: number;
  total_inr: number | null;
  order_items: Array<{
    id: string;
    product_name: string;
    quantity: number;
    unit_price_inr: number;
  }>;
}

const GATEWAY_BASE_URL = "https://connector-gateway.lovable.dev/razorpay";

function getServerEnv(key: string): string {
  return (typeof process !== "undefined" ? process.env[key] : undefined) ?? "";
}

function createGuestConfirmationToken(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

async function hashGuestConfirmationToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function getGatewayHeaders(): {
  keyId: string;
  headers: Record<string, string>;
} {
  const lovableApiKey = getServerEnv("LOVABLE_API_KEY");
  const connectionKey = getServerEnv("RAZORPAY_CONNECTION_KEY");
  const keyId = getServerEnv("RAZORPAY_CONNECTION_KEY_ID");

  if (!lovableApiKey || !connectionKey || !keyId) {
    throw new Error(
      "Razorpay Connector Gateway is not configured on the server (expected LOVABLE_API_KEY, RAZORPAY_CONNECTION_KEY, and RAZORPAY_CONNECTION_KEY_ID).",
    );
  }

  return {
    keyId,
    headers: {
      Authorization: `Bearer ${lovableApiKey}`,
      "X-Connection-Api-Key": connectionKey,
      "Content-Type": "application/json",
    },
  };
}

export const createRazorpayOrderFn = createServerFn({ method: "POST" })
  .inputValidator((data: CreateRazorpayOrderInput) => data)
  .handler(async ({ data }): Promise<CreateRazorpayOrderResult> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    if (!Array.isArray(data.items) || data.items.length === 0) {
      throw new Error("Your bag is empty.");
    }

    // Derive user_id strictly from validated session token on the server (never trust client userId)
    let verifiedUserId: string | null = null;
    let verifiedUserEmail = "";
    if (data.accessToken && data.accessToken.trim()) {
      const { data: userData, error: userErr } = await supabaseAdmin.auth.getUser(
        data.accessToken.trim(),
      );
      if (!userErr && userData.user) {
        verifiedUserId = userData.user.id;
        verifiedUserEmail = userData.user.email ?? "";
      }
    }

    const confirmationToken = verifiedUserId ? null : createGuestConfirmationToken();
    const confirmationTokenHash = confirmationToken
      ? await hashGuestConfirmationToken(confirmationToken)
      : null;

    const { keyId, headers } = getGatewayHeaders();

    // 1. Validate bag items, authoritative prices, and stock against the database
    const slugs = data.items.map((item) => item.slug);
    const { data: products, error: prodError } = await supabaseAdmin
      .from("products")
      .select("id, slug, name, price_inr, stock_qty, is_active")
      .in("slug", slugs)
      .eq("is_active", true);

    if (prodError || !products || products.length === 0) {
      throw new Error("Unable to verify products from the catalog.");
    }

    let subtotal = 0;
    const verifiedLines: Array<{
      product_id: string;
      product_name: string;
      product_slug: string;
      quantity: number;
      unit_price_inr: number;
    }> = [];

    for (const item of data.items) {
      const qty = Math.max(1, Math.min(99, Math.floor(item.quantity)));
      const product = products.find((p) => p.slug === item.slug);
      if (!product) {
        throw new Error(`Product unavailable: ${item.slug}`);
      }
      if (product.stock_qty !== null && product.stock_qty < qty) {
        throw new Error(`Insufficient stock for ${product.name}.`);
      }
      subtotal += product.price_inr * qty;
      verifiedLines.push({
        product_id: product.id,
        product_name: product.name,
        product_slug: product.slug,
        quantity: qty,
        unit_price_inr: product.price_inr,
      });
    }

    // 2. Validate optional coupon server-side
    let discountInr = 0;
    let appliedCouponCode: string | null = null;
    if (data.couponCode && data.couponCode.trim()) {
      const code = data.couponCode.trim().toUpperCase();
      const { data: coupon } = await supabaseAdmin
        .from("coupons")
        .select("*")
        .ilike("code", code)
        .eq("is_active", true)
        .maybeSingle();

      const now = Date.now();
      const isValid =
        coupon &&
        (!coupon.starts_at || new Date(coupon.starts_at).getTime() <= now) &&
        (!coupon.expires_at || new Date(coupon.expires_at).getTime() >= now) &&
        (coupon.max_uses === null || coupon.uses_count < coupon.max_uses) &&
        subtotal >= coupon.minimum_order_inr;

      if (isValid && coupon) {
        appliedCouponCode = coupon.code;
        discountInr =
          coupon.discount_kind === "percentage"
            ? Math.min(subtotal, Math.round((subtotal * coupon.discount_value) / 100))
            : Math.min(subtotal, coupon.discount_value);
      }
    }

    const deliveryFee = 0;
    const grandTotalInr = Math.max(1, subtotal - discountInr + deliveryFee);
    const amountPaise = Math.round(grandTotalInr * 100);

    // 3. Create unpaid order via supabaseAdmin (defaults to status: "cancelled" until paid)
    const { data: order, error: orderError } = await supabaseAdmin
      .from("orders")
      .insert({
        user_id: verifiedUserId,
        recipient_name: data.customer.fullName.trim(),
        email: (data.customer.email.trim() || verifiedUserEmail).toLowerCase(),
        phone: data.customer.phone.trim(),
        shipping_address: {
          street_address: data.customer.streetAddress.trim(),
          city: data.customer.city.trim(),
          state: data.customer.state.trim(),
          postal_code: data.customer.pinCode.trim(),
          delivery_notes: data.customer.deliveryNotes.trim(),
        },
        subtotal_inr: subtotal,
        delivery_fee_inr: deliveryFee,
        total_inr: grandTotalInr,
        coupon_code: appliedCouponCode,
        status: "cancelled",
        payment_status: "unpaid",
      })
      .select("id, order_number")
      .single();

    if (orderError || !order) {
      throw new Error(orderError?.message ?? "Failed to create order in database.");
    }

    const { error: itemsError } = await supabaseAdmin.from("order_items").insert(
      verifiedLines.map((line) => ({
        order_id: order.id,
        ...line,
      })),
    );
    if (itemsError) {
      throw new Error(`Failed to save order items: ${itemsError.message}`);
    }

    // 4. Create Razorpay Order via Lovable Connector Gateway
    const rzpRes = await fetch(`${GATEWAY_BASE_URL}/orders`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        amount: amountPaise,
        currency: "INR",
        receipt: order.order_number,
        notes: {
          supabase_order_id: order.id,
          order_number: order.order_number,
        },
      }),
    });

    const rzpJson = (await rzpRes.json()) as {
      id?: string;
      error?: { description?: string };
      message?: string;
    };

    if (!rzpRes.ok || !rzpJson.id) {
      throw new Error(
        rzpJson.error?.description ?? rzpJson.message ?? "Razorpay order creation failed.",
      );
    }

    // 5. Record unpaid payment intent in public.payments
    const { error: payInsertErr } = await supabaseAdmin.from("payments").insert({
      order_id: order.id,
      amount_inr: grandTotalInr,
      currency: "INR",
      gateway: "razorpay",
      gateway_reference: rzpJson.id,
      status: "unpaid",
      guest_confirmation_token_hash: confirmationTokenHash,
    });
    if (payInsertErr) {
      throw new Error(`Failed to record payment intent: ${payInsertErr.message}`);
    }

    return {
      orderId: order.id,
      orderNumber: order.order_number,
      razorpayOrderId: rzpJson.id,
      amountPaise,
      currency: "INR",
      keyId,
      confirmationToken,
    };
  });

export const verifyRazorpayPaymentFn = createServerFn({ method: "POST" })
  .inputValidator((data: VerifyRazorpayPaymentInput) => data)
  .handler(async ({ data }): Promise<VerifyRazorpayPaymentResult> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    if (
      typeof data.razorpay_order_id !== "string" ||
      typeof data.razorpay_payment_id !== "string"
    ) {
      throw new Error("Missing Razorpay order or payment ID.");
    }

    const razorpayOrderId = data.razorpay_order_id.trim();
    const razorpayPaymentId = data.razorpay_payment_id.trim();
    if (
      !/^order_[A-Za-z0-9]+$/.test(razorpayOrderId) ||
      !/^pay_[A-Za-z0-9]+$/.test(razorpayPaymentId)
    ) {
      throw new Error("Invalid Razorpay order or payment ID.");
    }

    const { headers } = getGatewayHeaders();

    // 1. Look up payment & order record in DB
    const { data: paymentRow, error: lookupError } = await supabaseAdmin
      .from("payments")
      .select("id, order_id, status, guest_confirmation_token_hash")
      .eq("gateway", "razorpay")
      .or(
        `gateway_reference.eq.${razorpayOrderId},gateway_reference.eq.${razorpayPaymentId}`,
      )
      .maybeSingle();

    if (lookupError || !paymentRow) {
      throw new Error("Matching payment record not found.");
    }

    const { data: orderRow, error: orderFetchError } = await supabaseAdmin
      .from("orders")
      .select("id, user_id, order_number, total_inr, subtotal_inr, coupon_code, payment_status")
      .eq("id", paymentRow.order_id)
      .single();

    if (orderFetchError || !orderRow) {
      throw new Error("Matching order not found.");
    }

    let callerUserId: string | null = null;
    const accessToken = typeof data.accessToken === "string" ? data.accessToken.trim() : "";
    if (accessToken) {
      const { data: userData, error: userError } = await supabaseAdmin.auth.getUser(accessToken);
      if (!userError && userData.user) callerUserId = userData.user.id;
    }

    let guestTokenMatches = false;
    const suppliedConfirmationToken =
      typeof data.confirmationToken === "string" ? data.confirmationToken : "";
    if (
      !orderRow.user_id &&
      /^[a-f0-9]{64}$/.test(suppliedConfirmationToken) &&
      typeof paymentRow.guest_confirmation_token_hash === "string"
    ) {
      const submittedTokenHash = await hashGuestConfirmationToken(suppliedConfirmationToken);
      guestTokenMatches = constantTimeTextEqual(
        paymentRow.guest_confirmation_token_hash,
        submittedTokenHash,
      );
    }

    if (!canVerifyOrder(orderRow.user_id, callerUserId, guestTokenMatches)) {
      throw new Error("You are not authorized to verify this order.");
    }

    // 2. Authoritative server-to-server Gateway verification (no local HMAC)
    const [orderRes, paymentRes] = await Promise.all([
      fetch(`${GATEWAY_BASE_URL}/orders/${encodeURIComponent(razorpayOrderId)}`, {
        method: "GET",
        headers,
      }),
      fetch(`${GATEWAY_BASE_URL}/payments/${encodeURIComponent(razorpayPaymentId)}`, {
        method: "GET",
        headers,
      }),
    ]);

    const rzpOrder = (await orderRes.json()) as {
      id?: string;
      status?: string;
      amount?: number;
      amount_paid?: number;
      currency?: string;
      error?: { description?: string };
      message?: string;
    };

    const rzpPayment = (await paymentRes.json()) as {
      id?: string;
      status?: string;
      order_id?: string;
      amount?: number;
      currency?: string;
      error?: { description?: string };
      message?: string;
    };

    if (!orderRes.ok || !rzpOrder.id) {
      throw new Error(
        rzpOrder.error?.description ?? rzpOrder.message ?? "Could not verify Razorpay order via gateway.",
      );
    }
    if (!paymentRes.ok || !rzpPayment.id) {
      throw new Error(
        rzpPayment.error?.description ??
          rzpPayment.message ??
          "Could not verify Razorpay payment via gateway.",
      );
    }
    if (rzpOrder.id !== razorpayOrderId || rzpPayment.id !== razorpayPaymentId) {
      throw new Error("Razorpay returned a different order or payment.");
    }

    const expectedAmountPaise = Math.round((orderRow.total_inr ?? orderRow.subtotal_inr) * 100);

    if (rzpOrder.status !== "paid" || rzpOrder.amount_paid !== expectedAmountPaise) {
      throw new Error(
        `Order is not paid on Razorpay (status: ${rzpOrder.status ?? "unknown"}).`,
      );
    }
    if (rzpPayment.order_id !== data.razorpay_order_id) {
      throw new Error("Payment does not belong to this Razorpay order.");
    }
    if (rzpPayment.currency !== "INR" || rzpPayment.amount !== expectedAmountPaise) {
      throw new Error("Captured amount does not match the exact order total.");
    }
    if (rzpPayment.status !== "captured") {
      throw new Error(
        `Payment is not captured yet (status: ${rzpPayment.status ?? "unknown"}).`,
      );
    }

    // 3. Idempotent fulfillment: mark paid, set status to "placed", deduct stock, increment coupon
    if (paymentRow.status !== "paid" && orderRow.payment_status !== "paid") {
      await supabaseAdmin
        .from("payments")
        .update({
          status: "paid",
        })
        .eq("id", paymentRow.id);

      await supabaseAdmin
        .from("orders")
        .update({
          payment_status: "paid",
          status: "placed",
        })
        .eq("id", orderRow.id);

      const { data: orderItems } = await supabaseAdmin
        .from("order_items")
        .select("product_id, quantity")
        .eq("order_id", orderRow.id);

      if (orderItems && orderItems.length > 0) {
        for (const item of orderItems) {
          if (!item.product_id) continue;
          const { data: prod } = await supabaseAdmin
            .from("products")
            .select("id, stock_qty")
            .eq("id", item.product_id)
            .maybeSingle();

          if (prod && prod.stock_qty !== null) {
            const nextQty = Math.max(0, prod.stock_qty - item.quantity);
            await supabaseAdmin
              .from("products")
              .update({ stock_qty: nextQty })
              .eq("id", prod.id);

            // Insert ONLY valid inventory_movements columns (no resulting_qty)
            await supabaseAdmin.from("inventory_movements").insert({
              product_id: prod.id,
              quantity_delta: -item.quantity,
              reason: `Order ${orderRow.order_number} paid — stock deducted`,
            });
          }
        }
      }

      if (orderRow.coupon_code) {
        const { data: cpn } = await supabaseAdmin
          .from("coupons")
          .select("id, uses_count")
          .eq("code", orderRow.coupon_code)
          .maybeSingle();
        if (cpn) {
          await supabaseAdmin
            .from("coupons")
            .update({ uses_count: cpn.uses_count + 1 })
            .eq("id", cpn.id);
        }
      }
    }

    return { verified: true };
  });

export const lookupOrderByTrackingFn = createServerFn({ method: "POST" })
  .inputValidator((data: LookupTrackingInput) => data)
  .handler(async ({ data }): Promise<LookupTrackingResult | null> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const lookup = normalizeTrackingLookup(data);
    if (!lookup) return null;

    const { data: order, error } = await supabaseAdmin
      .from("orders")
      .select(
        "order_number, status, payment_status, placed_at, subtotal_inr, total_inr, order_items(id, product_name, quantity, unit_price_inr)",
      )
      .eq("order_number", lookup.orderNumber)
      .eq("email", lookup.email)
      .maybeSingle();

    if (error || !order) {
      return null;
    }

    return {
      order_number: order.order_number,
      status: order.status,
      payment_status: order.payment_status,
      placed_at: order.placed_at,
      subtotal_inr: order.subtotal_inr,
      total_inr: order.total_inr,
      order_items: order.order_items ?? [],
    };
  });
