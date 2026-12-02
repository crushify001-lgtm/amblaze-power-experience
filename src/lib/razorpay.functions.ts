import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import {
  confirmRazorpayOrderById,
  razorpayRequest,
  type RazorpayGatewayCredentials,
} from "./razorpay.server";

const checkoutInputSchema = z.object({
  items: z
    .array(
      z.object({
        slug: z.string().min(1).max(120),
        quantity: z.number().int().min(1).max(99),
      }),
    )
    .min(1)
    .max(20),
  couponCode: z.string().trim().max(40).nullable().optional(),
  customer: z.object({
    fullName: z.string().trim().min(2).max(120),
    email: z.string().trim().email().max(254),
    phone: z.string().trim().regex(/^\+?[0-9\s()-]{10,18}$/),
    streetAddress: z.string().trim().min(4).max(300),
    city: z.string().trim().min(2).max(100),
    state: z.string().trim().min(2).max(100),
    pinCode: z.string().regex(/^\d{6}$/),
    deliveryNotes: z.string().max(500).optional(),
  }),
});

const orderIdSchema = z.object({ orderId: z.string().uuid() });

interface RazorpayOrderCreateResponse {
  id: string;
  amount: number;
  currency: string;
}

function getCredentials(): RazorpayGatewayCredentials & { keyId: string } {
  const lovableKey = process.env["LOVABLE_API_KEY"];
  const connectionKey = process.env["RAZORPAY_CONNECTION_KEY"];
  const keyId = process.env["RAZORPAY_CONNECTION_KEY_ID"];

  if (!lovableKey || !connectionKey || !keyId) {
    throw new Error("Razorpay is not fully connected. Please check the Razorpay connection.");
  }

  return { lovableKey, connectionKey, keyId };
}

async function getRequestUserId(
  supabaseAdmin: typeof import("@/integrations/supabase/client.server").supabaseAdmin,
): Promise<string | null> {
  const authorization = getRequestHeader("authorization");
  if (!authorization) return null;

  const match = /^Bearer\s+(.+)$/i.exec(authorization);
  const accessToken = match?.[1];
  if (!accessToken) throw new Error("Your sign-in session has expired. Please sign in again.");

  const { data, error } = await supabaseAdmin.auth.getUser(accessToken);
  if (error || !data.user) {
    throw new Error("Your sign-in session has expired. Please sign in again.");
  }
  return data.user.id;
}

export const createRazorpayOrder = createServerFn({ method: "POST" })
  .inputValidator((input) => checkoutInputSchema.parse(input))
  .handler(async ({ data }) => {
    const credentials = getCredentials();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const userId = await getRequestUserId(supabaseAdmin);
    const slugs = data.items.map((item) => item.slug);

    if (new Set(slugs).size !== slugs.length) {
      throw new Error("Your bag has duplicate products. Refresh it and try again.");
    }

    const { data: products, error: productsError } = await supabaseAdmin
      .from("products")
      .select("id, slug, name, price_inr, stock_qty, is_active")
      .in("slug", slugs)
      .eq("is_active", true);

    if (productsError) {
      console.error("[Checkout] Product lookup failed:", productsError.message);
      throw new Error("We could not verify product availability. Please try again.");
    }

    if (!products || products.length !== data.items.length) {
      throw new Error("One or more products are no longer available.");
    }

    let subtotal = 0;
    const verifiedLines = data.items.map((item) => {
      const product = products.find((entry) => entry.slug === item.slug);
      if (!product) throw new Error("One or more products are no longer available.");
      if (product.stock_qty !== null && item.quantity > product.stock_qty) {
        throw new Error(`There is not enough stock for ${product.name}.`);
      }
      subtotal += product.price_inr * item.quantity;
      return {
        product_id: product.id,
        product_name: product.name,
        product_slug: product.slug,
        quantity: item.quantity,
        unit_price_inr: product.price_inr,
      };
    });

    let discountInr = 0;
    let appliedCouponCode: string | null = null;
    const requestedCoupon = data.couponCode?.trim().toUpperCase();
    if (requestedCoupon) {
      const { data: coupon, error: couponError } = await supabaseAdmin
        .from("coupons")
        .select("*")
        .ilike("code", requestedCoupon)
        .eq("is_active", true)
        .maybeSingle();

      if (couponError) {
        console.error("[Checkout] Coupon lookup failed:", couponError.message);
        throw new Error("We could not verify that coupon. Please try again.");
      }

      const now = Date.now();
      const validWindow =
        coupon &&
        (!coupon.starts_at || new Date(coupon.starts_at).getTime() <= now) &&
        (!coupon.expires_at || new Date(coupon.expires_at).getTime() >= now) &&
        (coupon.max_uses === null || coupon.uses_count < coupon.max_uses) &&
        subtotal >= coupon.minimum_order_inr;

      if (!coupon || !validWindow) {
        throw new Error("This coupon is no longer valid for your order.");
      }

      appliedCouponCode = coupon.code;
      discountInr =
        coupon.discount_kind === "percentage"
          ? Math.min(subtotal, Math.round((subtotal * coupon.discount_value) / 100))
          : Math.min(subtotal, coupon.discount_value);
    }

    const deliveryFee = 0;
    const totalInr = Math.max(1, subtotal - discountInr + deliveryFee);
    const amountPaise = totalInr * 100;

    const { data: order, error: orderError } = await supabaseAdmin
      .from("orders")
      .insert({
        user_id: userId,
        recipient_name: data.customer.fullName,
        email: data.customer.email.toLowerCase(),
        phone: data.customer.phone,
        shipping_address: {
          street_address: data.customer.streetAddress,
          city: data.customer.city,
          state: data.customer.state,
          postal_code: data.customer.pinCode,
          delivery_notes: data.customer.deliveryNotes?.trim() ?? "",
        },
        subtotal_inr: subtotal,
        delivery_fee_inr: deliveryFee,
        total_inr: totalInr,
        coupon_code: appliedCouponCode,
        status: "placed",
        payment_status: "unpaid",
      })
      .select("id, order_number")
      .single();

    if (orderError || !order) {
      console.error("[Checkout] Order creation failed:", orderError?.message);
      throw new Error("We could not save your order. Please try again.");
    }

    const { error: itemsError } = await supabaseAdmin.from("order_items").insert(
      verifiedLines.map((line) => ({
        order_id: order.id,
        ...line,
      })),
    );

    if (itemsError) {
      console.error("[Checkout] Order item save failed:", itemsError.message);
      await supabaseAdmin.from("orders").delete().eq("id", order.id);
      throw new Error("We could not save the items in your order. Please try again.");
    }

    try {
      const razorpayOrder = await razorpayRequest<RazorpayOrderCreateResponse>(
        credentials,
        "orders",
        {
          method: "POST",
          body: {
            amount: amountPaise,
            currency: "INR",
            receipt: order.order_number,
            notes: { orderId: order.id, orderNumber: order.order_number },
          },
        },
      );

      if (
        !razorpayOrder.id ||
        razorpayOrder.amount !== amountPaise ||
        razorpayOrder.currency !== "INR"
      ) {
        throw new Error("Razorpay returned an unexpected order amount. Please try again.");
      }

      const { error: paymentError } = await supabaseAdmin.from("payments").insert({
        order_id: order.id,
        amount_inr: totalInr,
        currency: "INR",
        gateway: "razorpay",
        gateway_reference: razorpayOrder.id,
        status: "unpaid",
      });

      if (paymentError) {
        console.error("[Checkout] Payment record save failed:", paymentError.message);
        throw new Error("We could not prepare the payment. Please try again.");
      }

      return {
        orderId: order.id,
        orderNumber: order.order_number,
        razorpayOrderId: razorpayOrder.id,
        amountPaise,
        currency: "INR",
        keyId: credentials.keyId,
      };
    } catch (error) {
      await supabaseAdmin
        .from("orders")
        .update({ payment_status: "failed" })
        .eq("id", order.id)
        .eq("payment_status", "unpaid");
      throw error;
    }
  });

export const confirmRazorpayPayment = createServerFn({ method: "POST" })
  .inputValidator((input) => orderIdSchema.parse(input))
  .handler(async ({ data }) => {
    const credentials = getCredentials();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const userId = await getRequestUserId(supabaseAdmin);
    return confirmRazorpayOrderById(supabaseAdmin, credentials, data.orderId, userId);
  });