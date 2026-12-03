export interface TrackingLookup {
  orderNumber: string;
  email: string;
}

const ORDER_NUMBER_REGEX = /^AMB-[0-9A-F]{10}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RAZORPAY_ORDER_ID_REGEX = /^order_[A-Za-z0-9]{1,64}$/;
const RAZORPAY_PAYMENT_ID_REGEX = /^pay_[A-Za-z0-9]{1,64}$/;
const GUEST_VERIFICATION_TOKEN_REGEX = /^[0-9a-f]{64}$/i;

export function isRazorpayOrderId(value: unknown): value is string {
  return typeof value === "string" && RAZORPAY_ORDER_ID_REGEX.test(value);
}

export function isRazorpayPaymentId(value: unknown): value is string {
  return typeof value === "string" && RAZORPAY_PAYMENT_ID_REGEX.test(value);
}

export function createGuestVerificationToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function hashGuestVerificationToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function matchesGuestVerificationToken(
  token: unknown,
  expectedHash: unknown,
): Promise<boolean> {
  if (
    typeof token !== "string" ||
    !GUEST_VERIFICATION_TOKEN_REGEX.test(token) ||
    typeof expectedHash !== "string" ||
    !GUEST_VERIFICATION_TOKEN_REGEX.test(expectedHash)
  ) {
    return false;
  }

  return constantTimeTextEqual(await hashGuestVerificationToken(token), expectedHash.toLowerCase());
}

export function sanitizeTrackingInput(input: unknown): { orderNumber: string; email: string } | null {
  if (typeof input !== "object" || input === null) return null;

  const record = input as Record<string, unknown>;
  const rawOrderNumber = record["orderNumber"];
  const rawEmail = record["email"];
  if (typeof rawOrderNumber !== "string" || typeof rawEmail !== "string") return null;

  const orderNumber = rawOrderNumber.trim().toUpperCase();
  const email = rawEmail.trim().toLowerCase();
  if (!ORDER_NUMBER_REGEX.test(orderNumber)) return null;
  if (email.length > 254 || !EMAIL_REGEX.test(email)) return null;

  return { orderNumber, email };
}

export const normalizeTrackingLookup = sanitizeTrackingInput;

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
