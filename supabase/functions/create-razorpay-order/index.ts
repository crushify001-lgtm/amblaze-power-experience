// Supabase Edge Function: supabase/functions/create-razorpay-order/index.ts
// Reads Lovable Razorpay connector secrets (RAZORPAY_CONNECTION_KEY_ID / RAZORPAY_CONNECTION_KEY)
// with fallback to RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface CartItemInput {
  slug: string;
  quantity: number;
}

interface CreateOrderBody {
  items: CartItemInput[];
  couponCode?: string | null;
  customer: {
    fullName: string;
    email: string;
    phone: string;
    streetAddress: string;
    city: string;
    state: string;
    pinCode: string;
    deliveryNotes?: string;
  };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const RAZORPAY_KEY_ID =
      Deno.env.get("RAZORPAY_CONNECTION_KEY_ID") || Deno.env.get("RAZORPAY_KEY_ID");
    const RAZORPAY_KEY_SECRET =
      Deno.env.get("RAZORPAY_CONNECTION_KEY") || Deno.env.get("RAZORPAY_KEY_SECRET");
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!RAZORPAY_KEY_ID || !RAZORPAY_KEY_SECRET || !SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
      return new Response(
        JSON.stringify({
          error:
            "Razorpay or Supabase server secrets are missing (expected RAZORPAY_CONNECTION_KEY_ID & RAZORPAY_CONNECTION_KEY).",
        }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const body = (await req.json()) as CreateOrderBody;
    if (!Array.isArray(body.items) || body.items.length === 0) {
      return new Response(JSON.stringify({ error: "Cart is empty." }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    let verifiedUserId: string | null = null;
    const authorization = req.headers.get("authorization");
    if (authorization) {
      const bearerToken = /^Bearer\s+(.+)$/i.exec(authorization)?.[1];
      if (!bearerToken) {
        return new Response(JSON.stringify({ error: "Invalid authorization header." }), {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
      const isPublishableKey = bearerToken.startsWith("sb_publishable_");
      if (bearerToken !== anonKey && !isPublishableKey) {
        const { data: authData, error: authError } = await supabase.auth.getUser(bearerToken);
        if (authError || !authData.user) {
          return new Response(JSON.stringify({ error: "Invalid user session." }), {
            status: 401,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
        verifiedUserId = authData.user.id;
      }
    }

    // 1. Fetch authoritative prices & stock from DB
    const slugs = body.items.map((i) => i.slug);
    const { data: products, error: prodError } = await supabase
      .from("products")
      .select("id, slug, name, price_inr, stock_qty, is_active")
      .in("slug", slugs)
      .eq("is_active", true);

    if (prodError || !products || products.length === 0) {
      return new Response(JSON.stringify({ error: "Unable to verify catalog products." }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    let subtotal = 0;
    const verifiedLines: Array<{
      product_id: string;
      product_name: string;
      product_slug: string;
      quantity: number;
      unit_price_inr: number;
    }> = [];

    for (const item of body.items) {
      const qty = Math.max(1, Math.min(99, Math.floor(item.quantity)));
      const product = products.find((p) => p.slug === item.slug);
      if (!product) {
        return new Response(JSON.stringify({ error: `Product unavailable: ${item.slug}` }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (product.stock_qty !== null && product.stock_qty < qty) {
        return new Response(
          JSON.stringify({ error: `Insufficient stock for ${product.name}.` }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
        );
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
    if (body.couponCode && body.couponCode.trim()) {
      const code = body.couponCode.trim().toUpperCase();
      const { data: coupon } = await supabase
        .from("coupons")
        .select("*")
        .ilike("code", code)
        .eq("is_active", true)
        .maybeSingle();

      const now = Date.now();
      const validWindow =
        coupon &&
        (!coupon.starts_at || new Date(coupon.starts_at).getTime() <= now) &&
        (!coupon.expires_at || new Date(coupon.expires_at).getTime() >= now) &&
        (coupon.max_uses === null || coupon.uses_count < coupon.max_uses) &&
        subtotal >= coupon.minimum_order_inr;

      if (validWindow && coupon) {
        appliedCouponCode = coupon.code;
        discountInr =
          coupon.discount_kind === "percentage"
            ? Math.min(subtotal, Math.round((subtotal * coupon.discount_value) / 100))
            : Math.min(subtotal, coupon.discount_value);
      }
    }

    const deliveryFee = 0;
    const grandTotalInr = Math.max(1, subtotal - discountInr + deliveryFee);
    const amountPaise = grandTotalInr * 100;

    // 3. Create unpaid order in Supabase
    const { data: order, error: orderError } = await supabase
      .from("orders")
      .insert({
        user_id: verifiedUserId,
        recipient_name: body.customer.fullName.trim(),
        email: body.customer.email.trim().toLowerCase(),
        phone: body.customer.phone.trim(),
        shipping_address: {
          street_address: body.customer.streetAddress.trim(),
          city: body.customer.city.trim(),
          state: body.customer.state.trim(),
          postal_code: body.customer.pinCode.trim(),
          delivery_notes: body.customer.deliveryNotes?.trim() ?? "",
        },
        subtotal_inr: subtotal,
        delivery_fee_inr: deliveryFee,
        total_inr: grandTotalInr,
        coupon_code: appliedCouponCode,
        status: "placed",
        payment_status: "unpaid",
      })
      .select("id, order_number")
      .single();

    if (orderError || !order) {
      return new Response(
        JSON.stringify({ error: orderError?.message ?? "Failed to create order." }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    await supabase.from("order_items").insert(
      verifiedLines.map((line) => ({
        order_id: order.id,
        ...line,
      })),
    );

    // 4. Create live Razorpay Order via Razorpay API
    const authHeader = "Basic " + btoa(`${RAZORPAY_KEY_ID}:${RAZORPAY_KEY_SECRET}`);
    const rzpRes = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        Authorization: authHeader,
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

    const rzpJson = (await rzpRes.json()) as { id?: string; error?: { description?: string } };
    if (!rzpRes.ok || !rzpJson.id) {
      return new Response(
        JSON.stringify({ error: rzpJson.error?.description ?? "Razorpay order creation failed." }),
        { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // 5. Record unpaid payment intent in public.payments
    await supabase.from("payments").insert({
      order_id: order.id,
      amount_inr: grandTotalInr,
      currency: "INR",
      gateway: "razorpay",
      gateway_reference: rzpJson.id,
      status: "unpaid",
    });

    return new Response(
      JSON.stringify({
        orderId: order.id,
        orderNumber: order.order_number,
        razorpayOrderId: rzpJson.id,
        amountPaise,
        currency: "INR",
        keyId: RAZORPAY_KEY_ID,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : "Unexpected server error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
