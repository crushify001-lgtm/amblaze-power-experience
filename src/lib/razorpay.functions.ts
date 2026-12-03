import { createServerFn } from "@tanstack/react-start";
import {
  hashTrackingCode,
  matchesTrackingCodeHash,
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
  trackingCode: string;
}

export interface VerifyRazorpayPaymentInput {
  accessToken?: string | null;
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature?: string;
}

export interface VerifyRazorpayPaymentResult {
  verified: boolean;
  orderId: string;
  orderNumber: string;
}

export interface LookupTrackingInput {
  orderNumber: string;
  email: string;
  trackingCode: string;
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

/**
 * Optional zero-cost Store Owner Instant Order Alert (Discord Webhook and/or Telegram Bot).
 * Fires strictly server-side after Razorpay capture verification. Never blocks or fails checkout.
 */
async function sendOwnerOrderAlert(payload: {
  orderNumber: string;
  totalInr: number;
  customerName: string;
  customerPhone: string;
  itemsSummary: string;
}): Promise<void> {
  const message = `New Order Placed! Order: ${payload.orderNumber} • Total: ₹${payload.totalInr} • Items: ${payload.itemsSummary} • Customer: ${payload.customerName} (${payload.customerPhone})`;

  const discordUrl = getServerEnv("ORDER_ALERT_DISCORD_WEBHOOK_URL").trim();
  const telegramToken = getServerEnv("ORDER_ALERT_TELEGRAM_BOT_TOKEN").trim();
  const telegramChatId = getServerEnv("ORDER_ALERT_TELEGRAM_CHAT_ID").trim();

  const tasks: Array<Promise<unknown>> = [];

  if (discordUrl.startsWith("https://")) {
    tasks.push(
      fetch(discordUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: message }),
      }).catch(() => undefined),
    );
  }

  if (telegramToken && telegramChatId) {
    tasks.push(
      fetch(`https://api.telegram.org/bot${encodeURIComponent(telegramToken)}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: telegramChatId,
          text: message,
        }),
      }).catch(() => undefined),
    );
  }

  if (tasks.length > 0) {
    await Promise.allSettled(tasks);
  }
}

export const createRazorpayOrderFn = createServerFn({ method: "POST" })
  .inputValidator((data: CreateRazorpayOrderInput) => data)
  .handler(async ({ data }): Promise<CreateRazorpayOrderResult> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    if (!Array.isArray(data.items) || data.items.length === 0) {
      throw new Error("Your bag is empty.");
    }

    // Derive user_id strictly from the validated server session token (never trust client userId)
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

    const customerEmail = (data.customer.email.trim() || verifiedUserEmail).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) {
      throw new Error("A verified email address is required to place an order.");
    }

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

    // 3. Create unpaid order via supabaseAdmin (unpaid orders default to status: "cancelled")
    const { data: order, error: orderError } = await supabaseAdmin
      .from("orders")
      .insert({
        user_id: verifiedUserId,
        recipient_name: data.customer.fullName.trim(),
        email: customerEmail,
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
    const trackingCode = crypto.randomUUID();
    const { error: payInsertErr } = await supabaseAdmin.from("payments").insert({
      order_id: order.id,
      amount_inr: grandTotalInr,
      currency: "INR",
      gateway: "razorpay",
      gateway_reference: rzpJson.id,
      status: "unpaid",
      guest_confirmation_token_hash: await hashTrackingCode(trackingCode),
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
      trackingCode,
    };
  });

export const verifyRazorpayPaymentFn = createServerFn({ method: "POST" })
  .inputValidator((data: VerifyRazorpayPaymentInput) => data)
  .handler(async ({ data }): Promise<VerifyRazorpayPaymentResult> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    if (!data.razorpay_order_id || !data.razorpay_payment_id) {
      throw new Error("Missing Razorpay order or payment ID.");
    }

    const { headers } = getGatewayHeaders();

    // 1. Look up payment & order record in DB
    const { data: paymentRow, error: lookupError } = await supabaseAdmin
      .from("payments")
      .select("id, order_id, status")
      .or(
        `gateway_reference.eq.${data.razorpay_order_id},gateway_reference.eq.${data.razorpay_payment_id}`,
      )
      .maybeSingle();

    if (lookupError || !paymentRow) {
      throw new Error("Matching payment record not found.");
    }

    const { data: orderRow, error: orderFetchError } = await supabaseAdmin
      .from("orders")
      .select(
        "id, user_id, order_number, recipient_name, phone, total_inr, subtotal_inr, coupon_code, payment_status",
      )
      .eq("id", paymentRow.order_id)
      .single();

    if (orderFetchError || !orderRow) {
      throw new Error("Matching order not found.");
    }

    if (orderRow.user_id && data.accessToken && data.accessToken.trim()) {
      const { data: userData } = await supabaseAdmin.auth.getUser(data.accessToken.trim());
      if (userData.user && userData.user.id !== orderRow.user_id) {
        throw new Error("You are not authorized to verify this order.");
      }
    }

    // 2. Authoritative server-to-server Gateway verification (no local HMAC)
    const [orderRes, paymentRes] = await Promise.all([
      fetch(`${GATEWAY_BASE_URL}/orders/${encodeURIComponent(data.razorpay_order_id)}`, {
        method: "GET",
        headers,
      }),
      fetch(`${GATEWAY_BASE_URL}/payments/${encodeURIComponent(data.razorpay_payment_id)}`, {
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

    // 3. Idempotent fulfillment: mark paid, set status "placed", deduct stock, increment coupon, alert owner
    if (paymentRow.status !== "paid" && orderRow.payment_status !== "paid") {
      await supabaseAdmin
        .from("payments")
        .update({
          status: "paid",
          gateway_reference: rzpPayment.id,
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
        .select("product_id, product_name, quantity")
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

      const itemsSummary =
        orderItems && orderItems.length > 0
          ? orderItems.map((i) => `${i.product_name} x${i.quantity}`).join(", ")
          : "AMBLAZE Order";

      await sendOwnerOrderAlert({
        orderNumber: orderRow.order_number,
        totalInr: orderRow.total_inr ?? orderRow.subtotal_inr,
        customerName: orderRow.recipient_name,
        customerPhone: orderRow.phone,
        itemsSummary,
      });
    }

    return {
      verified: true,
      orderId: orderRow.id,
      orderNumber: orderRow.order_number,
    };
  });

export const lookupOrderByTrackingFn = createServerFn({ method: "POST" })
  .inputValidator((data: unknown): LookupTrackingInput => {
    const lookup = normalizeTrackingLookup(data);
    if (!lookup) throw new Error("Enter a valid order number, checkout email, and tracking code.");
    return lookup;
  })
  .handler(async ({ data }): Promise<LookupTrackingResult | null> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: orderReference, error: orderReferenceError } = await supabaseAdmin
      .from("orders")
      .select("id")
      .eq("order_number", data.orderNumber)
      .eq("email", data.email)
      .maybeSingle();

    if (orderReferenceError || !orderReference) {
      return null;
    }

    const { data: payment, error: paymentError } = await supabaseAdmin
      .from("payments")
      .select("guest_confirmation_token_hash")
      .eq("order_id", orderReference.id)
      .eq("gateway", "razorpay")
      .not("guest_confirmation_token_hash", "is", null)
      .maybeSingle();

    if (paymentError || !payment?.guest_confirmation_token_hash) return null;

    if (!(await matchesTrackingCodeHash(data.trackingCode, payment.guest_confirmation_token_hash))) {
      return null;
    }

    const { data: order, error: orderError } = await supabaseAdmin
      .from("orders")
      .select(
        "order_number, status, payment_status, placed_at, subtotal_inr, total_inr, order_items(id, product_name, quantity, unit_price_inr)",
      )
      .eq("id", orderReference.id)
      .maybeSingle();

    if (orderError || !order) return null;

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
