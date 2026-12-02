import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

export interface RazorpayGatewayCredentials {
  lovableKey: string;
  connectionKey: string;
}

type AdminClient = SupabaseClient<Database>;

interface RazorpayOrder {
  id: string;
  amount: number;
  amount_paid: number;
  currency: string;
  status: string;
}

interface RazorpayPayment {
  id: string;
  amount: number;
  currency: string;
  status: string;
}

interface RazorpayPaymentList {
  items?: RazorpayPayment[];
}

export type PaymentConfirmationResult = {
  status: "paid" | "pending" | "not_found";
  orderId: string;
  orderNumber?: string;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)
    : null;
}

function providerDescription(value: unknown): string | null {
  const record = asRecord(value);
  const error = asRecord(record?.["error"]);
  const description = error?.["description"];
  return typeof description === "string" ? description : null;
}

export async function razorpayRequest<T>(
  credentials: RazorpayGatewayCredentials,
  path: string,
  init: { method?: "GET" | "POST"; body?: unknown } = {},
): Promise<T> {
  const response = await fetch(`https://connector-gateway.lovable.dev/razorpay/${path}`, {
    method: init.method ?? "GET",
    headers: {
      Authorization: `Bearer ${credentials.lovableKey}`,
      "X-Connection-Api-Key": credentials.connectionKey,
      "Content-Type": "application/json",
    },
    ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
  });
  const responseText = await response.text();
  let payload: unknown = null;

  try {
    payload = responseText ? (JSON.parse(responseText) as unknown) : null;
  } catch {
    payload = responseText;
  }

  const description = providerDescription(payload);
  if (!response.ok || description) {
    console.error(
      `[Razorpay] ${init.method ?? "GET"} ${path} failed [${response.status}]: ${responseText.slice(0, 1600)}`,
    );
    throw new Error(description ?? "Razorpay could not complete the request. Please try again.");
  }

  if (payload === null || typeof payload !== "object") {
    throw new Error("Razorpay returned an unexpected response. Please try again.");
  }

  return payload as T;
}

async function updatePaidState(
  supabase: AdminClient,
  order: {
    id: string;
    order_number: string;
    payment_status: Database["public"]["Enums"]["payment_status"];
    coupon_code: string | null;
  },
  paymentId: string,
): Promise<PaymentConfirmationResult> {
  const { data: updatedOrder, error: orderUpdateError } = await supabase
    .from("orders")
    .update({ payment_status: "paid", status: "processing" })
    .eq("id", order.id)
    .eq("payment_status", "unpaid")
    .select("id")
    .maybeSingle();

  if (orderUpdateError) {
    console.error("[Checkout] Could not update verified order status:", orderUpdateError.message);
    throw new Error("Payment was verified, but the order update needs another try.");
  }

  if (updatedOrder) {
    const { error: paymentUpdateError } = await supabase
      .from("payments")
      .update({ status: "paid" })
      .eq("id", paymentId);

    if (paymentUpdateError) {
      console.error("[Checkout] Could not update verified payment status:", paymentUpdateError.message);
      throw new Error("Payment was verified, but the order update needs another try.");
    }

    if (order.coupon_code) {
      const { data: coupon, error: couponReadError } = await supabase
        .from("coupons")
        .select("id, uses_count")
        .eq("code", order.coupon_code)
        .maybeSingle();

      if (couponReadError) {
        console.error("[Checkout] Could not read coupon usage:", couponReadError.message);
      } else if (coupon) {
        const { error: couponUpdateError } = await supabase
          .from("coupons")
          .update({ uses_count: coupon.uses_count + 1 })
          .eq("id", coupon.id);
        if (couponUpdateError) {
          console.error("[Checkout] Could not update coupon usage:", couponUpdateError.message);
        }
      }
    }
  } else {
    const { data: currentOrder, error: currentOrderError } = await supabase
      .from("orders")
      .select("payment_status")
      .eq("id", order.id)
      .maybeSingle();

    if (currentOrderError) {
      console.error("[Checkout] Could not recheck order status:", currentOrderError.message);
      throw new Error("Payment confirmation is still being processed. Please check your orders.");
    }

    if (currentOrder?.payment_status !== "paid") {
      return { status: "pending", orderId: order.id, orderNumber: order.order_number };
    }

    const { error: paymentUpdateError } = await supabase
      .from("payments")
      .update({ status: "paid" })
      .eq("id", paymentId);
    if (paymentUpdateError) {
      console.error("[Checkout] Could not sync verified payment:", paymentUpdateError.message);
      throw new Error("Payment confirmation is still being processed. Please check your orders.");
    }
  }

  return { status: "paid", orderId: order.id, orderNumber: order.order_number };
}

export async function confirmRazorpayOrderById(
  supabase: AdminClient,
  credentials: RazorpayGatewayCredentials,
  orderId: string,
  requestingUserId?: string | null,
  expectedRazorpayOrderId?: string,
): Promise<PaymentConfirmationResult> {
  const { data: order, error: orderError } = await supabase
    .from("orders")
    .select("id, order_number, total_inr, coupon_code, payment_status, user_id")
    .eq("id", orderId)
    .maybeSingle();

  if (orderError) {
    console.error("[Checkout] Could not read order:", orderError.message);
    throw new Error("We could not load this order. Please try again.");
  }
  if (!order) return { status: "not_found", orderId };

  if (requestingUserId !== undefined && order.user_id && order.user_id !== requestingUserId) {
    throw new Error("This order does not belong to your account.");
  }

  const { data: payment, error: paymentError } = await supabase
    .from("payments")
    .select("id, amount_inr, currency, gateway_reference, status")
    .eq("order_id", order.id)
    .eq("gateway", "razorpay")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (paymentError) {
    console.error("[Checkout] Could not read payment:", paymentError.message);
    throw new Error("We could not load this payment. Please try again.");
  }

  if (order.payment_status === "paid") {
    if (payment && payment.status !== "paid") {
      const { error: paymentUpdateError } = await supabase
        .from("payments")
        .update({ status: "paid" })
        .eq("id", payment.id);
      if (paymentUpdateError) {
        console.error("[Checkout] Could not sync paid payment:", paymentUpdateError.message);
      }
    }
    return { status: "paid", orderId: order.id, orderNumber: order.order_number };
  }

  if (!payment?.gateway_reference) {
    return { status: "pending", orderId: order.id, orderNumber: order.order_number };
  }

  if (expectedRazorpayOrderId && payment.gateway_reference !== expectedRazorpayOrderId) {
    return { status: "not_found", orderId: order.id };
  }

  const expectedAmount = payment.amount_inr * 100;
  if (
    payment.currency !== "INR" ||
    order.total_inr === null ||
    order.total_inr !== payment.amount_inr
  ) {
    console.error("[Checkout] Stored order and payment amounts do not match.");
    throw new Error("We could not verify the saved order amount. Please contact the store.");
  }

  const encodedOrderId = encodeURIComponent(payment.gateway_reference);
  const razorpayOrder = await razorpayRequest<RazorpayOrder>(
    credentials,
    `orders/${encodedOrderId}`,
  );

  if (
    razorpayOrder.id !== payment.gateway_reference ||
    razorpayOrder.amount !== expectedAmount ||
    razorpayOrder.currency !== "INR"
  ) {
    console.error("[Checkout] Razorpay order does not match the saved order amount.");
    throw new Error("We could not verify the Razorpay order amount. Please contact the store.");
  }

  let confirmedPaymentId: string | null = null;
  if (razorpayOrder.status === "paid" && razorpayOrder.amount_paid === expectedAmount) {
    confirmedPaymentId = payment.id;
  } else {
    const paymentList = await razorpayRequest<RazorpayPaymentList>(
      credentials,
      `orders/${encodedOrderId}/payments`,
    );
    const payments = Array.isArray(paymentList.items) ? paymentList.items : [];
    const exactAmount = (candidate: RazorpayPayment) =>
      candidate.amount === expectedAmount && candidate.currency === "INR";
    const capturedPayment = payments.find(
      (candidate) => candidate.status === "captured" && exactAmount(candidate),
    );

    if (capturedPayment) {
      confirmedPaymentId = payment.id;
    } else {
      const authorizedPayment = payments.find(
        (candidate) => candidate.status === "authorized" && exactAmount(candidate),
      );

      if (authorizedPayment) {
        const capture = await razorpayRequest<RazorpayPayment>(
          credentials,
          `payments/${encodeURIComponent(authorizedPayment.id)}/capture`,
          { method: "POST", body: { amount: expectedAmount, currency: "INR" } },
        );
        if (
          capture.status === "captured" &&
          capture.amount === expectedAmount &&
          capture.currency === "INR"
        ) {
          confirmedPaymentId = payment.id;
        }
      }
    }
  }

  if (!confirmedPaymentId) {
    return { status: "pending", orderId: order.id, orderNumber: order.order_number };
  }

  return updatePaidState(supabase, order, confirmedPaymentId);
}