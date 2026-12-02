import { createServerFn } from "@tanstack/react-start";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

export interface RazorpayCartItemInput {
  slug: string;
  quantity: number;
}

export interface CreateRazorpayOrderInput {
  accessToken: string;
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
}

export interface VerifyRazorpayPaymentInput {
  accessToken: string;
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

export interface VerifyRazorpayPaymentResult {
  verified: boolean;
  orderId: string;
  orderNumber: string;
}

function getServerEnv(key: string): string {
  return (typeof process !== "undefined" ? process.env[key] : undefined) ?? "";
}

function getRazorpayCredentials(): { keyId: string; keySecret: string } {
  const keyId =
    getServerEnv("RAZORPAY_CONNECTION_KEY_ID") || getServerEnv("RAZORPAY_KEY_ID");
  const keySecret =
    getServerEnv("RAZORPAY_CONNECTION_KEY") || getServerEnv("RAZORPAY_KEY_SECRET");
  if (!keyId || !keySecret) {
    throw new Error(
      "Razorpay credentials are not configured on the server (expected RAZORPAY_CONNECTION_KEY_ID and RAZORPAY_CONNECTION_KEY).",
    );
  }
  return { keyId, keySecret };
}

function encodeBasicAuth(keyId: string, keySecret: string): string {
  return typeof Buffer !== "undefined"
    ? Buffer.from(`${keyId}:${keySecret}`).toString("base64")
    : btoa(`${keyId}:${keySecret}`);
}

async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const enc = new TextEncoder();
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", cryptoKey, enc.encode(message));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Verifies the Supabase session JWT on the server so clients can never
 * impersonate another account by passing an arbitrary userId.
 */
async function resolveAuthenticatedUser(accessToken: string): Promise<{ id: string; email: string }> {
  if (!accessToken || !accessToken.trim()) {
    throw new Error("Please sign in or create an account before placing an order.");
  }
  const { data, error } = await supabaseAdmin.auth.getUser(accessToken.trim());
  if (error || !data.user) {
    throw new Error("Your session has expired. Please sign in again to continue.");
  }
  return {
    id: data.user.id,
    email: data.user.email ?? "",
  };
}

export const createRazorpayOrderFn = createServerFn({ method: "POST" })
  .inputValidator((data: CreateRazorpayOrderInput) => data)
  .handler(async ({ data }): Promise<CreateRazorpayOrderResult> => {
    // Vulnerability B fix: derive userId strictly from verified server session JWT
    const authenticatedUser = await resolveAuthenticatedUser(data.accessToken);

    if (!Array.isArray(data.items) || data.items.length === 0) {
      throw new Error("Your bag is empty.");
    }

    const { keyId, keySecret } = getRazorpayCredentials();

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

    // 3. Create unpaid order via supabaseAdmin (Vulnerability D fix)
    //    Unpaid orders default to status: "cancelled" until payment is verified as captured.
    const { data: order, error: orderError } = await supabaseAdmin
      .from("orders")
      .insert({
        user_id: authenticatedUser.id,
        recipient_name: data.customer.fullName.trim(),
        email: (data.customer.email.trim() || authenticatedUser.email).toLowerCase(),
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

    // 4. Request live order ID from Razorpay Orders API
    const rzpRes = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        Authorization: `Basic ${encodeBasicAuth(keyId, keySecret)}`,
        "Content-Type": "application/json",
      },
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
    };

    if (!rzpRes.ok || !rzpJson.id) {
      throw new Error(rzpJson.error?.description ?? "Razorpay order creation failed.");
    }

    // 5. Record unpaid payment intent in public.payments
    const { error: payInsertErr } = await supabaseAdmin.from("payments").insert({
      order_id: order.id,
      amount_inr: grandTotalInr,
      currency: "INR",
      gateway: "razorpay",
      gateway_reference: rzpJson.id,
      status: "unpaid",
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
    };
  });

export const verifyRazorpayPaymentFn = createServerFn({ method: "POST" })
  .inputValidator((data: VerifyRazorpayPaymentInput) => data)
  .handler(async ({ data }): Promise<VerifyRazorpayPaymentResult> => {
    const authenticatedUser = await resolveAuthenticatedUser(data.accessToken);

    if (!data.razorpay_order_id || !data.razorpay_payment_id || !data.razorpay_signature) {
      throw new Error("Missing Razorpay payment details.");
    }

    const { keyId, keySecret } = getRazorpayCredentials();

    // 1. Fast HMAC signature check
    const expectedSignature = await hmacSha256Hex(
      keySecret,
      `${data.razorpay_order_id}|${data.razorpay_payment_id}`,
    );
    if (!timingSafeEqual(expectedSignature, data.razorpay_signature)) {
      throw new Error("Invalid Razorpay payment signature.");
    }

    // 2. Look up matching payment & order belonging to the authenticated user
    const { data: paymentRow, error: lookupError } = await supabaseAdmin
      .from("payments")
      .select("id, order_id, status, amount_inr")
      .or(
        `gateway_reference.eq.${data.razorpay_order_id},gateway_reference.eq.${data.razorpay_payment_id}`,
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

    if (orderRow.user_id !== authenticatedUser.id) {
      throw new Error("You are not authorized to verify this order.");
    }

    // 3. VULNERABILITY A FIX: Authoritative server-to-server proof of funds from Razorpay API
    //    Confirm status === "captured", currency === "INR", order_id matches, and exact paise total matches.
    const rzpPaymentRes = await fetch(
      `https://api.razorpay.com/v1/payments/${encodeURIComponent(data.razorpay_payment_id)}`,
      {
        method: "GET",
        headers: {
          Authorization: `Basic ${encodeBasicAuth(keyId, keySecret)}`,
        },
      },
    );

    const rzpPayment = (await rzpPaymentRes.json()) as {
      id?: string;
      status?: string;
      order_id?: string;
      amount?: number;
      currency?: string;
      captured?: boolean;
      error?: { description?: string };
    };

    if (!rzpPaymentRes.ok || !rzpPayment.id) {
      throw new Error(
        rzpPayment.error?.description ?? "Could not verify payment with Razorpay gateway.",
      );
    }

    const expectedAmountPaise = Math.round((orderRow.total_inr ?? orderRow.subtotal_inr) * 100);

    if (rzpPayment.order_id !== data.razorpay_order_id) {
      throw new Error("Razorpay payment does not match this order.");
    }
    if (rzpPayment.currency !== "INR" || rzpPayment.amount !== expectedAmountPaise) {
      throw new Error("Paid amount does not match the exact order total.");
    }
    if (rzpPayment.status !== "captured") {
      throw new Error(
        `Payment is not captured yet (current gateway status: ${rzpPayment.status ?? "unknown"}).`,
      );
    }

    // 4. Idempotent fulfillment: mark paid, set order status to "placed", deduct stock, increment coupon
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

      // Deduct stock for every purchased item & record inventory movement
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

            await supabaseAdmin.from("inventory_movements").insert({
              product_id: prod.id,
              quantity_delta: -item.quantity,
              resulting_qty: nextQty,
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

    return {
      verified: true,
      orderId: orderRow.id,
      orderNumber: orderRow.order_number,
    };
  });
