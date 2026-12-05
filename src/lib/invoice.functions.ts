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
  return typeof val === "string" ? val.trim() : "";
}

function formatIndianDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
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

    // Fetch authoritative order, line items, and captured payment reference
    const { data: orderRow, error: orderError } = await supabaseAdmin
      .from("orders")
      .select("*, order_items(*), payments(id, gateway, gateway_reference, status, created_at)")
      .eq("order_number", cleanedOrderNumber)
      .maybeSingle();

    if (orderError || !orderRow) {
      return { ok: false, error: "Order not found." };
    }

    // Verify ownership: authenticated owner/admin OR matching checkout email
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

    const streetAddress = readAddressString(orderRow.shipping_address, "street_address");
    const city = readAddressString(orderRow.shipping_address, "city");
    const state = readAddressString(orderRow.shipping_address, "state");
    const postalCode = readAddressString(orderRow.shipping_address, "postal_code");
    const deliveryNotes = readAddressString(orderRow.shipping_address, "delivery_notes");
    const courierName = readAddressString(orderRow.shipping_address, "courier_name");
    const trackingNumber = readAddressString(orderRow.shipping_address, "tracking_number");

    const fullAddress = [
      streetAddress,
      city,
      state && postalCode ? `${state} - ${postalCode}` : state || postalCode,
      "India",
    ]
      .filter(Boolean)
      .join(", ");

    const items = Array.isArray(orderRow.order_items)
      ? orderRow.order_items.map((item, idx) => {
          const lineTotal = item.unit_price_inr * item.quantity;
          return {
            index: idx + 1,
            name: item.product_name,
            description: `${item.product_name} (SKU: ${item.product_slug})`,
            sku: item.product_slug,
            quantity: item.quantity,
            unit_price: item.unit_price_inr,
            unit_price_inr: item.unit_price_inr,
            line_total: lineTotal,
            total: lineTotal,
          };
        })
      : [];

    const subtotalInr = orderRow.subtotal_inr;
    const deliveryFeeInr = orderRow.delivery_fee_inr ?? 0;
    const totalInr = orderRow.total_inr ?? subtotalInr + deliveryFeeInr;
    const discountInr = Math.max(0, subtotalInr + deliveryFeeInr - totalInr);

    const paymentList = Array.isArray(orderRow.payments) ? orderRow.payments : [];
    const primaryPayment =
      paymentList.find((p) => p.status === "paid" || p.status === "captured") ?? paymentList[0];

    const rawRecord = orderRow as unknown as Record<string, unknown>;
    const deliveredAt =
      typeof rawRecord["delivered_at"] === "string" ? rawRecord["delivered_at"] : null;

    return requestInvoiceFromApi({
      order_id: orderRow.id,
      order_number: orderRow.order_number,
      invoice_number: `INV-${orderRow.order_number}`,
      invoice_date: formatIndianDate(orderRow.placed_at),
      placed_at: orderRow.placed_at,
      delivered_at: deliveredAt,
      order_status: orderRow.status,
      currency: "INR",
      currency_symbol: "₹",
      company: {
        name: "AMBLAZE",
        tagline: "Fast-Charging Wall Chargers & Braided Cables",
        website: "https://amblaze.store",
        logo_url: "https://amblaze.store/amblaze-logo.png",
        support_email: "support@amblaze.store",
        support_phone: "+91 7388493786",
        country: "India",
      },
      customer: {
        name: orderRow.recipient_name,
        recipient_name: orderRow.recipient_name,
        email: orderRow.email,
        phone: orderRow.phone,
        address: fullAddress,
        shipping_address: {
          street_address: streetAddress,
          city,
          state,
          postal_code: postalCode,
          country: "India",
          delivery_notes: deliveryNotes,
          courier_name: courierName,
          tracking_number: trackingNumber,
        },
      },
      payment: {
        status: orderRow.payment_status.toUpperCase(),
        method: primaryPayment?.gateway ? primaryPayment.gateway.toUpperCase() : "RAZORPAY",
        gateway: primaryPayment?.gateway ?? "razorpay",
        transaction_id: primaryPayment?.gateway_reference ?? null,
        paid_at: primaryPayment?.created_at ?? orderRow.placed_at,
      },
      items,
      financials: {
        subtotal: subtotalInr,
        subtotal_inr: subtotalInr,
        discount: discountInr,
        discount_inr: discountInr,
        coupon_code: orderRow.coupon_code,
        delivery_fee: deliveryFeeInr,
        delivery_fee_inr: deliveryFeeInr,
        shipping_label: deliveryFeeInr === 0 ? "Complimentary Free Shipping" : `₹${deliveryFeeInr}`,
        total: totalInr,
        total_inr: totalInr,
        amount_paid_inr: totalInr,
        balance_due_inr: 0,
        tax_note: "All prices are in INR and inclusive of applicable taxes.",
      },
      notes:
        "Thank you for shopping with AMBLAZE! Activate your +3 Months Free Extended Warranty (6 Months Total Coverage) from Your Orders 7 days after delivery.",
      terms:
        "7-Day Replacement Guarantee for manufacturing defects. For warranty or order support, WhatsApp +91 7388493786 with your Order Number or Warranty ID.",
    });
  });
