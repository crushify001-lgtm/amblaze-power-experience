export interface TrackingLookup {
  orderNumber: string;
  email: string;
}

export function normalizeTrackingLookup(input: unknown): TrackingLookup | null {
  if (typeof input !== "object" || input === null) return null;

  const record = input as Record<string, unknown>;
  const rawOrderNumber = record["orderNumber"];
  const rawEmail = record["email"];
  if (typeof rawOrderNumber !== "string" || typeof rawEmail !== "string") return null;

  const orderNumber = rawOrderNumber.trim().toUpperCase();
  const email = rawEmail.trim().toLowerCase();
  if (!/^[A-Z0-9-]{1,40}$/.test(orderNumber)) return null;
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;

  return { orderNumber, email };
}

export function hasAdminMfaAssurance(level: unknown): boolean {
  return level === "aal2";
}

export function canVerifyOrder(
  orderOwnerId: string | null,
  callerUserId: string | null,
  guestTokenMatches: boolean,
): boolean {
  return orderOwnerId ? callerUserId === orderOwnerId : guestTokenMatches;
}

export function constantTimeTextEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}

export type RazorpayOrderPayment = Record<string, unknown> & {
  id: string;
  order_id: string;
};

export function findRazorpayPaymentForOrder(
  collection: unknown,
  expectedOrderId: string,
  expectedPaymentId: string,
): RazorpayOrderPayment | null {
  if (typeof collection !== "object" || collection === null) return null;

  const items = (collection as Record<string, unknown>)["items"];
  if (!Array.isArray(items)) return null;

  for (const item of items) {
    if (typeof item !== "object" || item === null || Array.isArray(item)) continue;

    const payment = item as Record<string, unknown>;
    if (payment["id"] === expectedPaymentId && payment["order_id"] === expectedOrderId) {
      return payment as RazorpayOrderPayment;
    }
  }

  return null;
}