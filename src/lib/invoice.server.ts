/* ============================================================================
 * AMBLAZE — Server-Only Invoice Generator API Client
 * SECURITY: Only import inside server handlers (.functions.ts / .server.ts).
 * Reads INVOICE_API_KEY from server environment secrets.
 * ========================================================================== */

const DEFAULT_INVOICE_ENDPOINT =
  "https://amblaze-api-invoice-0099121.netlify.app/api/v1/invoices/generate";

export interface InvoiceOrderItemPayload {
  index: number;
  name: string;
  description: string;
  sku: string;
  quantity: number;
  unit_price: number;
  unit_price_inr: number;
  line_total: number;
  total: number;
}

export interface InvoiceGenerationPayload {
  order_id: string;
  order_number: string;
  invoice_number: string;
  invoice_date: string;
  placed_at: string;
  delivered_at: string | null;
  order_status: string;
  currency: "INR";
  currency_symbol: "₹";
  company: {
    name: string;
    tagline: string;
    website: string;
    logo_url: string;
    support_email: string;
    support_phone: string;
    country: string;
  };
  customer: {
    name: string;
    recipient_name: string;
    email: string;
    phone: string;
    address: string;
    shipping_address: {
      street_address: string;
      city: string;
      state: string;
      postal_code: string;
      country: string;
      delivery_notes: string;
      courier_name: string;
      tracking_number: string;
    };
  };
  payment: {
    status: string;
    method: string;
    gateway: string;
    transaction_id: string | null;
    paid_at: string | null;
  };
  items: InvoiceOrderItemPayload[];
  financials: {
    subtotal: number;
    subtotal_inr: number;
    discount: number;
    discount_inr: number;
    coupon_code: string | null;
    delivery_fee: number;
    delivery_fee_inr: number;
    shipping_label: string;
    total: number;
    total_inr: number;
    amount_paid_inr: number;
    balance_due_inr: number;
    tax_note: string;
  };
  notes: string;
  terms: string;
}

export type InvoiceServerResult =
  | {
      ok: true;
      mode: "url";
      filename: string;
      url: string;
    }
  | {
      ok: true;
      mode: "base64";
      filename: string;
      pdfBase64: string;
    }
  | {
      ok: false;
      error: string;
    };

interface CachedInvoice {
  result: Extract<InvoiceServerResult, { ok: true }>;
  expiresAt: number;
}
const invoiceCache = new Map<string, CachedInvoice>();
const CACHE_TTL_MS = 15 * 60 * 1000;

function stripDataUrlPrefix(raw: string): string {
  const idx = raw.indexOf("base64,");
  return idx >= 0 ? raw.slice(idx + "base64,".length).trim() : raw.trim();
}

export async function requestInvoiceFromApi(
  payload: InvoiceGenerationPayload,
): Promise<InvoiceServerResult> {
  const cached = invoiceCache.get(payload.order_number);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.result;
  }

  const apiKey = process.env["INVOICE_API_KEY"]?.trim();
  if (!apiKey) {
    return {
      ok: false,
      error: "Invoice service is not configured (missing INVOICE_API_KEY secret).",
    };
  }

  const endpoint = process.env["INVOICE_API_URL"]?.trim() || DEFAULT_INVOICE_ENDPOINT;
  const filename = `AMBLAZE-Invoice-${payload.order_number}.pdf`;

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/pdf, application/json",
        Authorization: `Bearer ${apiKey}`,
        "X-API-Key": apiKey,
      },
      body: JSON.stringify(payload),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Network error contacting invoice API.";
    return { ok: false, error: `Could not reach invoice service: ${message}` };
  }

  if (!response.ok) {
    let detail = "";
    try {
      const text = await response.text();
      detail = text.slice(0, 220);
    } catch {
      // ignore body read error
    }
    return {
      ok: false,
      error: `Invoice API returned ${response.status}${detail ? `: ${detail}` : ""}`,
    };
  }

  const contentType = (response.headers.get("content-type") ?? "").toLowerCase();

  if (contentType.includes("application/pdf") || contentType.includes("application/octet-stream")) {
    const buf = await response.arrayBuffer();
    const pdfBase64 = Buffer.from(buf).toString("base64");
    const okRes: Extract<InvoiceServerResult, { ok: true }> = {
      ok: true,
      mode: "base64",
      filename,
      pdfBase64,
    };
    invoiceCache.set(payload.order_number, { result: okRes, expiresAt: Date.now() + CACHE_TTL_MS });
    return okRes;
  }

  let json: Record<string, unknown>;
  try {
    json = (await response.json()) as Record<string, unknown>;
  } catch {
    return { ok: false, error: "Invoice API returned an unreadable response." };
  }

  const hostedUrl =
    (typeof json["invoice_url"] === "string" && json["invoice_url"]) ||
    (typeof json["pdf_url"] === "string" && json["pdf_url"]) ||
    (typeof json["download_url"] === "string" && json["download_url"]) ||
    (typeof json["url"] === "string" && json["url"]) ||
    null;

  if (hostedUrl) {
    const okRes: Extract<InvoiceServerResult, { ok: true }> = {
      ok: true,
      mode: "url",
      filename,
      url: hostedUrl,
    };
    invoiceCache.set(payload.order_number, { result: okRes, expiresAt: Date.now() + CACHE_TTL_MS });
    return okRes;
  }

  const base64Field =
    (typeof json["pdf_base64"] === "string" && json["pdf_base64"]) ||
    (typeof json["pdfBase64"] === "string" && json["pdfBase64"]) ||
    (typeof json["pdf"] === "string" && json["pdf"]) ||
    (typeof json["data"] === "string" && json["data"]) ||
    null;

  if (base64Field) {
    const okRes: Extract<InvoiceServerResult, { ok: true }> = {
      ok: true,
      mode: "base64",
      filename,
      pdfBase64: stripDataUrlPrefix(base64Field),
    };
    invoiceCache.set(payload.order_number, { result: okRes, expiresAt: Date.now() + CACHE_TTL_MS });
    return okRes;
  }

  return {
    ok: false,
    error: "Invoice API succeeded but did not return a PDF file or download URL.",
  };
}
