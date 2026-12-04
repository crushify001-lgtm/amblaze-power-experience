import { createServerFn } from "@tanstack/react-start";
import {
  canVerifyOrder,
  canConfirmGuestEmail,
  createGuestVerificationToken,
  findRazorpayPaymentForOrder,
  hashGuestVerificationToken,
  isGuestVerificationToken,
  isRazorpayOrderId,
  isRazorpayPaymentId,
  matchesGuestVerificationToken,
  matchesGuestEmailVerificationRequest,
  sanitizeTrackingInput,
} from "@/lib/security-guards";

export interface RazorpayCartItemInput {
  slug: string;
  quantity: number;
}

export interface CreateRazorpayOrderInput {
  accessToken?: string | null;
  guestEmailVerificationToken: string | null;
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
  guestVerificationToken: string | null;
}

export interface VerifyRazorpayPaymentInput {
  accessToken?: string | null;
  guestVerificationToken?: string | null;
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

export interface RecordGuestEmailDecisionInput {
  email: string;
  decision: "confirmed" | "denied";
  accessToken: string;
  verificationToken: string;
}

export interface CheckGuestEmailVerificationInput {
  email: string;
  verificationToken: string;
}

export interface CheckGuestEmailVerificationResult {
  verified: boolean;
  denied: boolean;
}

interface GuestEmailVerificationRow {
  email: string;
  status: "verified" | "denied";
  verified_at: string;
  expires_at: string;
  verification_token_hash: string | null;
}

interface GuestVerificationTableClient {
  from: (table: "guest_email_verifications") => {
    upsert: (
      row: GuestEmailVerificationRow,
      opts: { onConflict: string },
    ) => Promise<{ error: { message: string } | null }>;
    select: (columns: string) => {
      eq: (col: string, val: string) => {
        maybeSingle: () => Promise<{
          data: GuestEmailVerificationRow | null;
          error: { message: string } | null;
        }>;
      };
    };
  };
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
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

export const recordGuestEmailDecisionFn = createServerFn({ method: "POST" })
  .inputValidator((data: RecordGuestEmailDecisionInput) => data)
  .handler(async ({ data }): Promise<{ ok: boolean }> => {
    if (!isGuestVerificationToken(data.verificationToken)) {
      throw new Error("This email confirmation link is invalid or expired.");
    }
    if (data.decision !== "confirmed" && data.decision !== "denied") {
      throw new Error("Invalid email confirmation decision.");
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: userData, error: userError } = await supabaseAdmin.auth.getUser(
      data.accessToken.trim(),
    );
    const targetEmail = data.email.trim().toLowerCase();
    if (
      userError ||
      !userData.user ||
      !EMAIL_REGEX.test(targetEmail) ||
      !canConfirmGuestEmail(
        userData.user.email,
        targetEmail,
        userData.user.email_confirmed_at,
      )
    ) {
      throw new Error("Confirm this email using its own confirmation link.");
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + 60 * 60 * 1000); // 1-hour expiry
    const db = supabaseAdmin as unknown as GuestVerificationTableClient;

    const { error } = await db.from("guest_email_verifications").upsert(
      {
        email: targetEmail,
        status: data.decision === "confirmed" ? "verified" : "denied",
        verified_at: now.toISOString(),
        expires_at: expiresAt.toISOString(),
        verification_token_hash: await hashGuestVerificationToken(data.verificationToken),
      },
      { onConflict: "email" },
    );

    if (error) {
      throw new Error(`Could not save email verification status: ${error.message}`);
    }

    return { ok: true };
  });

export const checkGuestEmailVerificationFn = createServerFn({ method: "POST" })
  .inputValidator((data: CheckGuestEmailVerificationInput) => data)
  .handler(async ({ data }): Promise<CheckGuestEmailVerificationResult> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const cleanedEmail = typeof data.email === "string" ? data.email.trim().toLowerCase() : "";
    if (!EMAIL_REGEX.test(cleanedEmail) || !isGuestVerificationToken(data.verificationToken)) {
      return { verified: false, denied: false };
    }

    const db = supabaseAdmin as unknown as GuestVerificationTableClient;
    const { data: row, error } = await db
      .from("guest_email_verifications")
      .select("email, status, verified_at, expires_at, verification_token_hash")
      .eq("email", cleanedEmail)
      .maybeSingle();

    if (error || !row) {
      return { verified: false, denied: false };
    }

    const requestMatches = await matchesGuestEmailVerificationRequest(
      cleanedEmail,
      data.verificationToken,
      row,
    );
    if (!requestMatches) {
      return { verified: false, denied: false };
    }

    return {
      verified: row.status === "verified",
      denied: row.status === "denied",
    };
  });

export const createRazorpayOrderFn = createServerFn({ method: "POST" })
  .inputValidator((data: CreateRazorpayOrderInput) => data)
  .handler(async ({ data }): Promise<CreateRazorpayOrderResult> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    if (!Array.isArray(data.items) || data.items.length === 0) {
      throw new Error("Your bag is empty.");
    }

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
    if (!EMAIL_REGEX.test(customerEmail)) {
      throw new Error("A verified email address is required to place an order.");
    }

    if (!verifiedUserId) {
      const verificationToken = data.guestEmailVerificationToken;
      if (!isGuestVerificationToken(verificationToken)) {
        throw new Error("Please verify your email before placing a guest order.");
      }

      const verificationDb = supabaseAdmin as unknown as GuestVerificationTableClient;
      const { data: verification, error: verificationError } = await verificationDb
        .from("guest_email_verifications")
        .select("email, status, verified_at, expires_at, verification_token_hash")
        .eq("email", customerEmail)
        .maybeSingle();
      const verificationIsValid =
        !verificationError &&
        verification?.status === "verified" &&
        (await matchesGuestEmailVerificationRequest(
          customerEmail,
          verificationToken,
          verification,
        ));
      if (!verificationIsValid) {
        throw new Error("Please verify this email address again before placing your order.");
      }
    }

    const { keyId, headers } = getGatewayHeaders();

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

    const guestVerificationToken = verifiedUserId ? null : createGuestVerificationToken();
    const guestConfirmationTokenHash = guestVerificationToken
      ? await hashGuestVerificationToken(guestVerificationToken)
      : null;

    const { error: payInsertErr } = await supabaseAdmin.from("payments").insert({
      order_id: order.id,
      amount_inr: grandTotalInr,
      currency: "INR",
      gateway: "razorpay",
      gateway_reference: rzpJson.id,
      status: "unpaid",
      guest_confirmation_token_hash: guestConfirmationTokenHash,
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
      guestVerificationToken,
    };
  });

export const verifyRazorpayPaymentFn = createServerFn({ method: "POST" })
  .inputValidator((data: VerifyRazorpayPaymentInput) => data)
  .handler(async ({ data }): Promise<VerifyRazorpayPaymentResult> => {
    const razorpayOrderId = typeof data.razorpay_order_id === "string" ? data.razorpay_order_id : "";
    const razorpayPaymentId =
      typeof data.razorpay_payment_id === "string" ? data.razorpay_payment_id : "";

    if (!isRazorpayOrderId(razorpayOrderId) || !isRazorpayPaymentId(razorpayPaymentId)) {
      throw new Error("Invalid Razorpay order or payment reference.");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: paymentRow, error: lookupError } = await supabaseAdmin
      .from("payments")
      .select("id, order_id, status, guest_confirmation_token_hash")
      .eq("gateway", "razorpay")
      .eq("gateway_reference", razorpayOrderId)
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

    let callerUserId: string | null = null;
    const accessToken = data.accessToken?.trim();
    if (accessToken) {
      const { data: userData, error: userError } = await supabaseAdmin.auth.getUser(accessToken);
      if (userError || !userData.user) {
        throw new Error("You are not authorized to verify this order.");
      }
      callerUserId = userData.user.id;
    }

    const guestTokenMatches = await matchesGuestVerificationToken(
      data.guestVerificationToken,
      paymentRow.guest_confirmation_token_hash,
    );
    if (!canVerifyOrder(orderRow.user_id, callerUserId, guestTokenMatches)) {
      throw new Error("You are not authorized to verify this order.");
    }

    const { headers } = getGatewayHeaders();
    const [orderRes, paymentRes] = await Promise.all([
      fetch(`${GATEWAY_BASE_URL}/orders/${encodeURIComponent(razorpayOrderId)}`, {
        method: "GET",
        headers,
      }),
      fetch(`${GATEWAY_BASE_URL}/orders/${encodeURIComponent(razorpayOrderId)}/payments`, {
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
      items?: unknown;
      error?: { description?: string };
      message?: string;
    };

    if (!orderRes.ok || !rzpOrder.id) {
      throw new Error(
        rzpOrder.error?.description ?? rzpOrder.message ?? "Could not verify Razorpay order via gateway.",
      );
    }
    if (!paymentRes.ok) {
      throw new Error(
        rzpPayment.error?.description ??
          rzpPayment.message ??
          "Could not verify Razorpay payment via gateway.",
      );
    }

    const matchingPayment = findRazorpayPaymentForOrder(
      rzpPayment,
      razorpayOrderId,
      razorpayPaymentId,
    ) as
      | {
          id: string;
          order_id: string;
          status?: string;
          amount?: number;
          currency?: string;
        }
      | null;
    if (!matchingPayment) {
      throw new Error("Payment does not belong to this Razorpay order.");
    }

    const expectedAmountPaise = Math.round((orderRow.total_inr ?? orderRow.subtotal_inr) * 100);

    if (rzpOrder.status !== "paid" || rzpOrder.amount_paid !== expectedAmountPaise) {
      throw new Error(
        `Order is not paid on Razorpay (status: ${rzpOrder.status ?? "unknown"}).`,
      );
    }
    if (matchingPayment.currency !== "INR" || matchingPayment.amount !== expectedAmountPaise) {
      throw new Error("Captured amount does not match the exact order total.");
    }
    if (matchingPayment.status !== "captured") {
      throw new Error(
        `Payment is not captured yet (status: ${matchingPayment.status ?? "unknown"}).`,
      );
    }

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
    const lookup = sanitizeTrackingInput(data);
    if (!lookup) throw new Error("Enter a valid order number (e.g. AMB-XXXXXXXXXX) and checkout email.");
    return lookup;
  })
  .handler(async ({ data }): Promise<LookupTrackingResult | null> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: order, error } = await supabaseAdmin
      .from("orders")
      .select(
        "order_number, email, status, payment_status, placed_at, subtotal_inr, total_inr, order_items(id, product_name, quantity, unit_price_inr)",
      )
      .ilike("order_number", data.orderNumber)
      .maybeSingle();

    if (error || !order) {
      return null;
    }

    if ((order.email ?? "").trim().toLowerCase() !== data.email) {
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
