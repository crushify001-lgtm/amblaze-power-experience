import { createServerFn } from "@tanstack/react-start";
import type { Json } from "@/integrations/supabase/types";
import type { InvoiceServerResult } from "@/lib/invoice.server";

export interface GenerateOrderInvoiceInput {
  orderNumber: string;
  email?: string | null;
  accessToken?: string | null;
}

function readAddressString(address: Json, key: string): string {
  if (typeof address !== "object" || address === null || Array.isArray(address)) return "";
  const val = (address as Record<string, Json>)[key];
  return typeof val === "string" ? val : "";
}

export const generateOrderInvoiceFn = createServerFn({ method: "POST" })
  .inputValidator((data: GenerateOrderInvoiceInput) => data)
  .handler(async ({ data }): Promise<InvoiceServerResult> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { requestInvoiceFromApi } = await import("@/lib/invoice.server");

    const cleanedOrderNumber = data.orderNumber.trim().toUpperCase();
    const cleanedEmail = data.email?.trim().toLowerCase() ?? "";

    if (!cleanedOrderNumber) {
      return { ok: false, error: "Order number is required." };
    }

    const { data: orderRow, error: orderError } = await supabaseAdmin
      .from("orders")
      .select("*, order_items(*)")
      .eq("order_number", cleanedOrderNumber)
      .maybeSingle();

    if (orderError || !orderRow) {
      return { ok: false, error: "Order not found." };
    }

    let authorized = false;

    if (data.accessToken) {
      const { data: userData } = await supabaseAdmin.auth.getUser(data.accessToken);
      const authUser = userData.user;
      if (authUser) {
        if (orderRow.user_id && orderRow.user_id === authUser.id) {
          authorized = true;
        } else if (
          authUser.email &&
          authUser.email.trim().toLowerCase() === orderRow.email.trim().toLowerCase()
        ) {
          authorized = true;
        } else {
          const { data: isAdmin } = await supabaseAdmin.rpc("has_role", {
            _role: "admin",
            _user_id: authUser.id,
          });
          if (isAdmin === true) authorized = true;
        }
      }
    }

    if (!authorized && cleanedEmail && cleanedEmail === orderRow.email.trim().toLowerCase()) {
      authorized = true;
    }

    if (!authorized) {
      return { ok: false, error: "You are not authorized to download this invoice." };
    }

    if (orderRow.payment_status !== "paid" || orderRow.status === "cancelled") {
      return {
        ok: false,
        error: "Tax invoices are only available for paid, active orders.",
      };
    }

    const items = Array.isArray(orderRow.order_items)
      ? orderRow.order_items.map((item) => ({
          name: item.product_name,
          sku: item.product_slug,
          quantity: item.quantity,
          unit_price: item.unit_price_inr,
          line_total: item.unit_price_inr * item.quantity,
        }))
      : [];

    const subtotalInr = orderRow.subtotal_inr;
    const deliveryFeeInr = orderRow.delivery_fee_inr ?? 0;
    const totalInr = orderRow.total_inr ?? subtotalInr + deliveryFeeInr;
    const discountInr = Math.max(0, subtotalInr + deliveryFeeInr - totalInr);

    return requestInvoiceFromApi({
      order_id: orderRow.id,
      order_number: orderRow.order_number,
      invoice_number: `INV-${orderRow.order_number}`,
      placed_at: orderRow.placed_at,
      currency: "INR",
      company: {
        name: "AMBLAZE",
        website: "https://amblaze.store",
        support_phone: "+91 7388493786",
      },
      customer: {
        name: orderRow.recipient_name,
        email: orderRow.email,
        phone: orderRow.phone,
        shipping_address: {
          street_address: readAddressString(orderRow.shipping_address, "street_address"),
          city: readAddressString(orderRow.shipping_address, "city"),
          state: readAddressString(orderRow.shipping_address, "state"),
          postal_code: readAddressString(orderRow.shipping_address, "postal_code"),
          country: "India",
        },
      },
      items,
      financials: {
        subtotal_inr: subtotalInr,
        discount_inr: discountInr,
        coupon_code: orderRow.coupon_code,
        delivery_fee_inr: deliveryFeeInr,
        total_inr: totalInr,
        payment_status: orderRow.payment_status,
      },
    });
  });
