import { createServerFn } from "@tanstack/react-start";
import {
  canRegisterWarrantyForOrder,
  isAdminOwnRecord,
  projectPublicWarrantyVerification,
  type PublicWarrantyVerification,
} from "@/lib/security-guards";

export interface WarrantyRecord {
  id: string;
  warranty_number: string;
  order_id: string;
  order_item_id: string;
  user_id: string | null;
  customer_name: string;
  customer_email: string;
  customer_phone: string | null;
  order_number: string;
  product_name: string;
  product_slug: string | null;
  delivered_at: string;
  registered_at: string;
  expires_at: string;
  status: "active" | "claimed" | "void";
  claimed_at: string | null;
  claim_notes: string | null;
  created_at: string;
}

interface WarrantiesTableClient {
  from: (table: "warranties") => {
    select: (cols: string) => {
      eq: (col: string, val: string) => {
        maybeSingle: () => Promise<{ data: WarrantyRecord | null; error: { message: string } | null }>;
        order: (col: string, opts: { ascending: boolean }) => Promise<{ data: WarrantyRecord[] | null; error: { message: string } | null }>;
      };
      ilike: (col: string, val: string) => {
        maybeSingle: () => Promise<{ data: WarrantyRecord | null; error: { message: string } | null }>;
      };
      or: (filter: string) => {
        order: (col: string, opts: { ascending: boolean }) => Promise<{ data: WarrantyRecord[] | null; error: { message: string } | null }>;
      };
      order: (col: string, opts: { ascending: boolean }) => Promise<{ data: WarrantyRecord[] | null; error: { message: string } | null }>;
    };
    insert: (row: Omit<WarrantyRecord, "id" | "created_at">) => {
      select: (cols: string) => {
        single: () => Promise<{ data: WarrantyRecord | null; error: { message: string } | null }>;
      };
    };
    update: (patch: Partial<WarrantyRecord>) => {
      eq: (col: string, val: string) => {
        select: (cols: string) => {
          single: () => Promise<{ data: WarrantyRecord | null; error: { message: string } | null }>;
        };
      };
    };
  };
}

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const WARRANTY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // Excludes 0/O and 1/I

function generateWarrantyNumber(): string {
  const year = new Date().getFullYear();
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let suffix = "";
  for (let i = 0; i < 6; i += 1) {
    const idx = (bytes[i] ?? 0) % WARRANTY_ALPHABET.length;
    suffix += WARRANTY_ALPHABET.charAt(idx);
  }
  return `AMB-WRT-${year}-${suffix}`;
}

function addSixMonths(isoDate: string): string {
  const d = new Date(isoDate);
  d.setMonth(d.getMonth() + 6); // 3 Months Standard + 3 Months Free Extended
  return d.toISOString();
}

interface AdminIdentity {
  userId: string;
  email: string | null;
}

async function assertAdmin(accessToken: string | null | undefined): Promise<AdminIdentity> {
  if (!accessToken || !accessToken.trim()) {
    throw new Error("Admin authentication required.");
  }
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: userData, error: userErr } = await supabaseAdmin.auth.getUser(accessToken.trim());
  if (userErr || !userData.user) {
    throw new Error("Invalid admin session.");
  }
  const { data: roles, error: roleErr } = await supabaseAdmin
    .from("user_roles")
    .select("user_id")
    .eq("user_id", userData.user.id)
    .eq("role", "admin")
    .limit(1);
  if (roleErr || !roles?.length) {
    throw new Error("Admin privileges required.");
  }
  return { userId: userData.user.id, email: userData.user.email ?? null };
}

export const registerItemWarrantyFn = createServerFn({ method: "POST" })
  .inputValidator((data: { accessToken: string; orderId: string; orderItemId: string }) => data)
  .handler(async ({ data }): Promise<WarrantyRecord> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: userData, error: userErr } = await supabaseAdmin.auth.getUser(
      data.accessToken.trim(),
    );
    if (userErr || !userData.user) {
      throw new Error("Please sign in to register your extended warranty.");
    }

    const userId = userData.user.id;
    const userEmail = (userData.user.email ?? "").trim().toLowerCase();
    const warrantiesDb = supabaseAdmin as unknown as WarrantiesTableClient;

    // Verify order ownership, payment, delivery, and 7-day return window completion.
    const { data: order, error: orderErr } = await supabaseAdmin
      .from("orders")
      .select("id, user_id, order_number, recipient_name, email, phone, status, payment_status, placed_at, delivered_at")
      .eq("id", data.orderId)
      .single();

    if (orderErr || !order) {
      throw new Error("Order not found.");
    }

    const ownsOrder = canRegisterWarrantyForOrder(
      order.user_id,
      userId,
      order.email ?? null,
      userData.user.email ?? null,
      userData.user.email_confirmed_at,
    );
    if (!ownsOrder) {
      throw new Error("You are not authorized to register warranty for this order.");
    }
    if (order.payment_status !== "paid" || order.status !== "delivered") {
      throw new Error("Extended warranty is available only for paid, delivered orders.");
    }

    const deliveredIso =
      (order as unknown as { delivered_at?: string | null }).delivered_at ?? order.placed_at;
    const unlockAt = new Date(deliveredIso).getTime() + SEVEN_DAYS_MS;
    if (Date.now() < unlockAt) {
      const unlockLabel = new Date(unlockAt).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
      });
      throw new Error(
        `The 7-day return window is active until ${unlockLabel}. Extended warranty unlocks after that.`,
      );
    }

    // Verify the order item belongs to this order before any warranty read.
    const { data: item, error: itemErr } = await supabaseAdmin
      .from("order_items")
      .select("id, order_id, product_name, product_slug")
      .eq("id", data.orderItemId)
      .eq("order_id", order.id)
      .single();

    if (itemErr || !item) {
      throw new Error("Order item not found.");
    }

    const existingRes = await warrantiesDb
      .from("warranties")
      .select("*")
      .eq("order_item_id", item.id)
      .maybeSingle();
    if (existingRes.data) {
      return existingRes.data;
    }

    // Generate a unique warranty number and insert.
    const nowIso = new Date().toISOString();
    const expiresIso = addSixMonths(deliveredIso);

    for (let attempt = 0; attempt < 4; attempt += 1) {
      const warrantyNumber = generateWarrantyNumber();
      const insertRes = await warrantiesDb
        .from("warranties")
        .insert({
          warranty_number: warrantyNumber,
          order_id: order.id,
          order_item_id: item.id,
          user_id: userId,
          customer_name: order.recipient_name,
          customer_email: (order.email ?? userEmail).toLowerCase(),
          customer_phone: order.phone ?? null,
          order_number: order.order_number,
          product_name: item.product_name,
          product_slug: item.product_slug ?? null,
          delivered_at: deliveredIso,
          registered_at: nowIso,
          expires_at: expiresIso,
          status: "active",
          claimed_at: null,
          claim_notes: null,
        })
        .select("*")
        .single();

      if (!insertRes.error && insertRes.data) {
        return insertRes.data;
      }
    }

    throw new Error("Could not generate warranty certificate. Please try again.");
  });

export const listUserWarrantiesFn = createServerFn({ method: "POST" })
  .inputValidator((data: { accessToken: string }) => data)
  .handler(async ({ data }): Promise<WarrantyRecord[]> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: userData, error } = await supabaseAdmin.auth.getUser(data.accessToken.trim());
    if (error || !userData.user) return [];

    const warrantiesDb = supabaseAdmin as unknown as WarrantiesTableClient;
    const email = (userData.user.email ?? "").trim().toLowerCase();
    const filter = email && userData.user.email_confirmed_at
      ? `user_id.eq.${userData.user.id},customer_email.eq.${email}`
      : `user_id.eq.${userData.user.id}`;

    const res = await warrantiesDb
      .from("warranties")
      .select("*")
      .or(filter)
      .order("registered_at", { ascending: false });

    return res.data ?? [];
  });

export const verifyWarrantyPublicFn = createServerFn({ method: "POST" })
  .inputValidator((data: { warrantyNumber: string }) => data)
  .handler(async ({ data }): Promise<PublicWarrantyVerification | null> => {
    const cleaned = data.warrantyNumber.trim().toUpperCase();
    if (!/^AMB-WRT-\d{4}-[A-Z0-9]{6}$/.test(cleaned)) {
      return null;
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const warrantiesDb = supabaseAdmin as unknown as WarrantiesTableClient;
    const res = await warrantiesDb
      .from("warranties")
      .select("warranty_number, product_name, delivered_at, expires_at, status")
      .ilike("warranty_number", cleaned)
      .maybeSingle();

    return res.data ? projectPublicWarrantyVerification(res.data) : null;
  });

export const adminListWarrantiesFn = createServerFn({ method: "POST" })
  .inputValidator((data: { accessToken: string }) => data)
  .handler(async ({ data }): Promise<{ warranties: WarrantyRecord[]; deliveredOrdersCount: number }> => {
    await assertAdmin(data.accessToken);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const warrantiesDb = supabaseAdmin as unknown as WarrantiesTableClient;

    const [wRes, deliveredRes] = await Promise.all([
      warrantiesDb.from("warranties").select("*").order("registered_at", { ascending: false }),
      supabaseAdmin
        .from("orders")
        .select("id", { count: "exact", head: true })
        .eq("status", "delivered"),
    ]);

    return {
      warranties: wRes.data ?? [],
      deliveredOrdersCount: deliveredRes.count ?? 0,
    };
  });

export const adminUpdateWarrantyStatusFn = createServerFn({ method: "POST" })
  .inputValidator(
    (data: {
      accessToken: string;
      warrantyId: string;
      status: "active" | "claimed" | "void";
      claimNotes?: string;
    }) => data,
  )
  .handler(async ({ data }): Promise<WarrantyRecord> => {
    const admin = await assertAdmin(data.accessToken);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const warrantiesDb = supabaseAdmin as unknown as WarrantiesTableClient;

    const current = await warrantiesDb
      .from("warranties")
      .select("*")
      .eq("id", data.warrantyId)
      .maybeSingle();
    if (current.error || !current.data) {
      throw new Error(current.error?.message ?? "Warranty not found.");
    }
    if (
      isAdminOwnRecord(
        current.data.user_id,
        current.data.customer_email,
        admin.userId,
        admin.email,
      )
    ) {
      throw new Error("Admins cannot change a warranty linked to their own account.");
    }

    const patch: Partial<WarrantyRecord> = {
      status: data.status,
      claimed_at: data.status === "claimed" ? new Date().toISOString() : null,
      claim_notes: data.claimNotes?.trim() || null,
    };

    const res = await warrantiesDb
      .from("warranties")
      .update(patch)
      .eq("id", data.warrantyId)
      .select("*")
      .single();

    if (res.error || !res.data) {
      throw new Error(res.error?.message ?? "Failed to update warranty status.");
    }
    return res.data;
  });

export const adminUpdateDeliveredAtFn = createServerFn({ method: "POST" })
  .inputValidator((data: { accessToken: string; orderId: string; deliveredAt: string }) => data)
  .handler(async ({ data }): Promise<{ ok: boolean }> => {
    await assertAdmin(data.accessToken);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const iso = new Date(data.deliveredAt).toISOString();
    const { error } = await supabaseAdmin
      .from("orders")
      .update({ delivered_at: iso })
      .eq("id", data.orderId);
    if (error) {
      throw new Error(error.message);
    }
    return { ok: true };
  });
