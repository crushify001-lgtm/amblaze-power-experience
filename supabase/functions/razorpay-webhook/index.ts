// Supabase Edge Function: supabase/functions/razorpay-webhook/index.ts
// Handles BOTH:
//   1. Post-checkout cryptographic HMAC-SHA256 verification (using RAZORPAY_CONNECTION_KEY / RAZORPAY_KEY_SECRET)
//   2. Official Razorpay Server Webhooks (X-Razorpay-Signature verified with RAZORPAY_WEBHOOK_SECRET)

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
    const RAZORPAY_KEY_SECRET =
      Deno.env.get("RAZORPAY_CONNECTION_KEY") || Deno.env.get("RAZORPAY_KEY_SECRET");
    const RAZORPAY_WEBHOOK_SECRET =
      Deno.env.get("RAZORPAY_WEBHOOK_SECRET") || RAZORPAY_KEY_SECRET;
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!RAZORPAY_KEY_SECRET || !SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
      return new Response(
        JSON.stringify({
          error: "Missing Razorpay or Supabase server secrets (expected RAZORPAY_CONNECTION_KEY).",
        }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const rawBody = await req.text();
    const webhookSig = req.headers.get("x-razorpay-signature");
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    let verifiedRazorpayOrderId: string | null = null;
    let verifiedPaymentId: string | null = null;

    if (webhookSig && RAZORPAY_WEBHOOK_SECRET) {
      // Path A: Official Razorpay Webhook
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
          payment?: { entity?: { id?: string; order_id?: string } };
          order?: { entity?: { id?: string } };
        };
      };

      if (payload.event !== "payment.captured" && payload.event !== "order.paid") {
        return new Response(JSON.stringify({ ignored: true }), {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      verifiedRazorpayOrderId =
        payload.payload?.payment?.entity?.order_id ?? payload.payload?.order?.entity?.id ?? null;
      verifiedPaymentId = payload.payload?.payment?.entity?.id ?? null;
    } else {
      // Path B: Client post-checkout verification (cryptographically verified with RAZORPAY_CONNECTION_KEY)
      const body = JSON.parse(rawBody) as {
        razorpay_order_id?: string;
        razorpay_payment_id?: string;
        razorpay_signature?: string;
      };

      if (!body.razorpay_order_id || !body.razorpay_payment_id || !body.razorpay_signature) {
        return new Response(JSON.stringify({ error: "Missing Razorpay verification fields." }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const expected = await hmacSha256Hex(
        RAZORPAY_KEY_SECRET,
        `${body.razorpay_order_id}|${body.razorpay_payment_id}`,
      );
      if (!timingSafeEqual(expected, body.razorpay_signature)) {
        return new Response(JSON.stringify({ error: "Payment signature verification failed." }), {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      verifiedRazorpayOrderId = body.razorpay_order_id;
      verifiedPaymentId = body.razorpay_payment_id;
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
      .select("id, order_id, status")
      .or(lookupFilter)
      .maybeSingle();

    if (!paymentRow) {
      return new Response(JSON.stringify({ error: "Matching payment record not found." }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Idempotent: only mark paid once
    if (paymentRow.status !== "paid") {
      await supabase
        .from("payments")
        .update({
          status: "paid",
          gateway_reference: verifiedPaymentId ?? verifiedRazorpayOrderId,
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
