export interface TrackingLookup {
  orderNumber: string;
  email: string;
}

const ORDER_NUMBER_REGEX = /^AMB-[0-9A-F]{10}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RAZORPAY_ORDER_ID_REGEX = /^order_[A-Za-z0-9]{1,64}$/;
const RAZORPAY_PAYMENT_ID_REGEX = /^pay_[A-Za-z0-9]{1,64}$/;
const GUEST_VERIFICATION_TOKEN_REGEX = /^[0-9a-f]{64}$/i;

export interface PublicWarrantyVerification {
  warranty_number: string;
  product_name: string;
  delivered_at: string;
  expires_at: string;
  status: "active" | "claimed" | "void";
}

export interface GuestEmailVerificationEvidence {
  email: string;
  status: "verified" | "denied";
  expires_at: string;
  verification_token_hash: string | null;
}

export function isGuestVerificationToken(value: unknown): value is string {
  return typeof value === "string" && GUEST_VERIFICATION_TOKEN_REGEX.test(value);
}

export function canConfirmGuestEmail(
  authenticatedEmail: unknown,
  requestedEmail: unknown,
  emailConfirmedAt: unknown,
): boolean {
  if (
    typeof authenticatedEmail !== "string" ||
    typeof requestedEmail !== "string" ||
    typeof emailConfirmedAt !== "string" ||
    !emailConfirmedAt
  ) {
    return false;
  }
  return authenticatedEmail.trim().toLowerCase() === requestedEmail.trim().toLowerCase();
}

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
    !isGuestVerificationToken(token) ||
    typeof expectedHash !== "string" ||
    !GUEST_VERIFICATION_TOKEN_REGEX.test(expectedHash)
  ) {
    return false;
  }

  return constantTimeTextEqual(await hashGuestVerificationToken(token), expectedHash.toLowerCase());
}

export async function matchesGuestEmailVerificationRequest(
  email: unknown,
  token: unknown,
  evidence: GuestEmailVerificationEvidence | null,
  now = Date.now(),
): Promise<boolean> {
  if (
    typeof email !== "string" ||
    !evidence ||
    evidence.email.trim().toLowerCase() !== email.trim().toLowerCase()
  ) {
    return false;
  }

  const expiresAt = new Date(evidence.expires_at).getTime();
  if (!Number.isFinite(expiresAt) || expiresAt <= now) return false;
  return matchesGuestVerificationToken(token, evidence.verification_token_hash);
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

export function canRegisterWarrantyForOrder(
  orderOwnerId: string | null,
  callerUserId: string,
  orderEmail: string | null,
  callerEmail: string | null,
  callerEmailConfirmedAt: string | null | undefined,
): boolean {
  if (orderOwnerId) return orderOwnerId === callerUserId;
  if (!callerEmailConfirmedAt || !orderEmail || !callerEmail) return false;
  return orderEmail.trim().toLowerCase() === callerEmail.trim().toLowerCase();
}

export function isAdminOwnRecord(
  recordOwnerId: string | null,
  recordEmail: string | null,
  adminUserId: string,
  adminEmail: string | null,
): boolean {
  if (recordOwnerId === adminUserId) return true;
  if (!recordEmail || !adminEmail) return false;
  return recordEmail.trim().toLowerCase() === adminEmail.trim().toLowerCase();
}

export function projectPublicWarrantyVerification(
  record: PublicWarrantyVerification,
): PublicWarrantyVerification {
  return {
    warranty_number: record.warranty_number,
    product_name: record.product_name,
    delivered_at: record.delivered_at,
    expires_at: record.expires_at,
    status: record.status,
  };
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
