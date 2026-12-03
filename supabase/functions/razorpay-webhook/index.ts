// Supabase Edge Function: supabase/functions/razorpay-webhook/index.ts
// Accepts only official Razorpay webhooks signed with RAZORPAY_WEBHOOK_SECRET.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-razorpay-signature",
};

async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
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

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const RAZORPAY_WEBHOOK_SECRET = Deno.env.get("RAZORPAY_WEBHOOK_SECRET");
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!RAZORPAY_WEBHOOK_SECRET || !SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
      return new Response(
        JSON.stringify({
          error: "Missing Razorpay webhook or database server configuration.",
        }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const rawBody = await req.text();
    const webhookSig = req.headers.get("x-razorpay-signature");
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    if (!webhookSig) {
      return new Response(JSON.stringify({ error: "A signed payment webhook is required." }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const expected = await hmacSha256Hex(RAZORPAY_WEBHOOK_SECRET, rawBody);
    if (!timingSafeEqual(expected, webhookSig)) {
      return new Response(JSON.stringify({ error: "Invalid webhook signature." }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const payload = JSON.parse(rawBody) as {
      event?: string;
      payload?: {
        payment?: {
          entity?: {
            id?: string;
            order_id?: string;
            amount?: number;
            currency?: string;
            status?: string;
          };
        };
        order?: {
          entity?: {
            id?: string;
            amount?: number;
            amount_paid?: number;
            currency?: string;
            status?: string;
          };
        };
      };
    };

    let verifiedRazorpayOrderId: string | null = null;
    let verifiedPaymentId: string | null = null;
    let capturedAmountPaise: number | null = null;
    let capturedCurrency: string | null = null;

    if (payload.event === "payment.captured") {
      const payment = payload.payload?.payment?.entity;
      if (
        payment?.status !== "captured" ||
        typeof payment.order_id !== "string" ||
        typeof payment.id !== "string" ||
        typeof payment.amount !== "number" ||
        typeof payment.currency !== "string"
      ) {
        return new Response(JSON.stringify({ ignored: true }), {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      verifiedRazorpayOrderId = payment.order_id;
      verifiedPaymentId = payment.id;
      capturedAmountPaise = payment.amount;
      capturedCurrency = payment.currency;
    } else if (payload.event === "order.paid") {
      const order = payload.payload?.order?.entity;
      if (
        order?.status !== "paid" ||
        typeof order.id !== "string" ||
        typeof order.amount !== "number" ||
        typeof order.amount_paid !== "number" ||
        order.amount_paid !== order.amount ||
        typeof order.currency !== "string"
      ) {
        return new Response(JSON.stringify({ ignored: true }), {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      verifiedRazorpayOrderId = order.id;
      capturedAmountPaise = order.amount_paid;
      capturedCurrency = order.currency;
    } else {
      return new Response(JSON.stringify({ ignored: true }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (!verifiedRazorpayOrderId) {
      return new Response(JSON.stringify({ error: "No Razorpay order ID found." }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Look up payment record by either razorpay_order_id or razorpay_payment_id (idempotent)
    const lookupFilter = verifiedPaymentId
      ? `gateway_reference.eq.${verifiedRazorpayOrderId},gateway_reference.eq.${verifiedPaymentId}`
      : `gateway_reference.eq.${verifiedRazorpayOrderId}`;

    const { data: paymentRow } = await supabase
      .from("payments")
      .select("id, order_id, status, amount_inr")
      .or(lookupFilter)
      .maybeSingle();

    if (!paymentRow) {
      return new Response(JSON.stringify({ error: "Matching payment record not found." }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (
      capturedCurrency !== "INR" ||
      capturedAmountPaise !== paymentRow.amount_inr * 100
    ) {
      return new Response(JSON.stringify({ received: true, ignored: "amount_mismatch" }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Idempotent: only mark paid once
    if (paymentRow.status !== "paid") {
      await supabase
        .from("payments")
        .update({
          status: "paid",
        })
        .eq("id", paymentRow.id);

      const { data: updatedOrder } = await supabase
        .from("orders")
        .update({
          payment_status: "paid",
          status: "processing",
        })
        .eq("id", paymentRow.order_id)
        .select("id, order_number, coupon_code")
        .single();

      // Increment coupon usage if applied
      if (updatedOrder?.coupon_code) {
        const { data: cpn } = await supabase
          .from("coupons")
          .select("id, uses_count")
          .eq("code", updatedOrder.coupon_code)
          .maybeSingle();
        if (cpn) {
          await supabase
            .from("coupons")
            .update({ uses_count: cpn.uses_count + 1 })
            .eq("id", cpn.id);
        }
      }
    }

    return new Response(
      JSON.stringify({ verified: true, orderId: paymentRow.order_id }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : "Verification error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
