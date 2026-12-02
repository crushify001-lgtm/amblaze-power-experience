import { createFileRoute } from "@tanstack/react-router";
import {
  confirmRazorpayOrderById,
  type RazorpayGatewayCredentials,
} from "@/lib/razorpay.server";

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)
    : null;
}

function timingSafeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}

async function verifyWebhookSignature(rawBody: string, secret: string, received: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = new Uint8Array(
    await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(rawBody)),
  );
  const expected = Array.from(signature, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return timingSafeEqual(expected, received.toLowerCase());
}

export const Route = createFileRoute("/api/public/razorpay-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const rawBody = await request.text();
        const receivedSignature = request.headers.get("x-razorpay-signature");
        const webhookSecret = process.env["RAZORPAY_WEBHOOK_SECRET"];

        if (!webhookSecret) {
          return Response.json({ error: "Webhook is not configured." }, { status: 503 });
        }
        if (!receivedSignature || !(await verifyWebhookSignature(rawBody, webhookSecret, receivedSignature))) {
          return Response.json({ error: "Invalid webhook signature." }, { status: 401 });
        }

        let payload: unknown;
        try {
          payload = JSON.parse(rawBody) as unknown;
        } catch {
          return Response.json({ error: "Invalid webhook body." }, { status: 400 });
        }

        const root = asRecord(payload);
        const event = root?.["event"];
        if (event !== "payment.captured" && event !== "payment.authorized" && event !== "order.paid") {
          return Response.json({ received: true });
        }

        const eventPayload = asRecord(root?.["payload"]);
        const payment = asRecord(asRecord(eventPayload?.["payment"])?.["entity"]);
        const order = asRecord(asRecord(eventPayload?.["order"])?.["entity"]);
        const razorpayOrderId = payment?.["order_id"] ?? order?.["id"];
        if (typeof razorpayOrderId !== "string" || !razorpayOrderId) {
          return Response.json({ received: true });
        }

        try {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { data: paymentRow, error: paymentLookupError } = await supabaseAdmin
            .from("payments")
            .select("order_id")
            .eq("gateway", "razorpay")
            .eq("gateway_reference", razorpayOrderId)
            .maybeSingle();

          if (paymentLookupError) {
            console.error("[Razorpay webhook] Payment lookup failed:", paymentLookupError.message);
            return Response.json({ error: "Payment lookup failed." }, { status: 500 });
          }
          if (!paymentRow) return Response.json({ received: true });

          const lovableKey = process.env["LOVABLE_API_KEY"];
          const connectionKey = process.env["RAZORPAY_CONNECTION_KEY"];
          if (!lovableKey || !connectionKey) {
            console.error("[Razorpay webhook] Razorpay connection is not configured.");
            return Response.json({ error: "Payment confirmation is unavailable." }, { status: 503 });
          }

          const credentials: RazorpayGatewayCredentials = { lovableKey, connectionKey };
          const result = await confirmRazorpayOrderById(
            supabaseAdmin,
            credentials,
            paymentRow.order_id,
            undefined,
            razorpayOrderId,
          );

          if (result.status === "not_found") return Response.json({ received: true });
          return Response.json({ received: true, payment: result.status });
        } catch (error) {
          console.error(
            "[Razorpay webhook] Confirmation failed:",
            error instanceof Error ? error.message : "Unknown error",
          );
          return Response.json({ error: "Payment confirmation failed." }, { status: 500 });
        }
      },
    },
  },
});