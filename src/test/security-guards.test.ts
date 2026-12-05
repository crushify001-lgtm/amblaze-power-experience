import { describe, expect, it } from "vitest";
import {
  canConfirmGuestEmail,
  canRegisterWarrantyForOrder,
  canVerifyOrder,
  createGuestVerificationToken,
  findRazorpayPaymentForOrder,
  hashGuestVerificationToken,
  hasAdminMfaAssurance,
  isAdminOwnRecord,
  isGuestVerificationToken,
  isRazorpayOrderId,
  isRazorpayPaymentId,
  matchesGuestEmailVerificationRequest,
  matchesGuestVerificationToken,
  normalizeTrackingLookup,
  projectPublicWarrantyVerification,
  sanitizeTrackingInput,
} from "@/lib/security-guards";

describe("security guards", () => {
  it("sanitizes valid order number and email without requiring a tracking code", () => {
    expect(
      sanitizeTrackingInput({
        orderNumber: " amb-7f9c2b14d8 ",
        email: "Buyer@Example.com ",
      }),
    ).toEqual({
      orderNumber: "AMB-7F9C2B14D8",
      email: "buyer@example.com",
    });

    expect(
      normalizeTrackingLookup({
        orderNumber: "AMB-A1B2C3D4E5",
        email: "customer@amblaze.store",
      }),
    ).toEqual({
      orderNumber: "AMB-A1B2C3D4E5",
      email: "customer@amblaze.store",
    });
  });

  it("rejects malformed order numbers, wildcards, and invalid emails", () => {
    expect(sanitizeTrackingInput({ orderNumber: "AMB-123", email: "buyer@example.com" })).toBeNull();
    expect(sanitizeTrackingInput({ orderNumber: "AMB-%", email: "buyer@example.com" })).toBeNull();
    expect(sanitizeTrackingInput({ orderNumber: "AMB-7F9C2B14D8", email: "%" })).toBeNull();
    expect(sanitizeTrackingInput({ orderNumber: "AMB-7F9C2B14D8", email: "not-an-email" })).toBeNull();
    expect(sanitizeTrackingInput(null)).toBeNull();
  });

  it("requires the completed authenticator level for admin access", () => {
    expect(hasAdminMfaAssurance("aal2")).toBe(true);
    expect(hasAdminMfaAssurance("aal1")).toBe(false);
    expect(hasAdminMfaAssurance(null)).toBe(false);
  });

  it("allows payment checks only for the owner or a guest confirmation token", () => {
    expect(canVerifyOrder("user-a", "user-a", false)).toBe(true);
    expect(canVerifyOrder("user-a", "user-b", true)).toBe(false);
    expect(canVerifyOrder(null, null, false)).toBe(false);
    expect(canVerifyOrder(null, null, true)).toBe(true);
  });

  it("only selects a payment listed under the requested Razorpay order", () => {
    const collection = {
      items: [
        { id: "pay_owned", order_id: "order_owned" },
        { id: "pay_other", order_id: "order_other" },
      ],
    };

    expect(findRazorpayPaymentForOrder(collection, "order_owned", "pay_owned")?.id).toBe(
      "pay_owned",
    );
    expect(findRazorpayPaymentForOrder(collection, "order_owned", "pay_other")).toBeNull();
  });

  it("accepts only Razorpay order and payment identifiers", () => {
    expect(isRazorpayOrderId("order_123abc")).toBe(true);
    expect(isRazorpayOrderId("https://example.com/anything")).toBe(false);
    expect(isRazorpayPaymentId("pay_123abc")).toBe(true);
    expect(isRazorpayPaymentId("pay_123/other")).toBe(false);
  });

  it("authorizes guests only with the per-order verification token", async () => {
    const token = createGuestVerificationToken();
    const hash = await hashGuestVerificationToken(token);

    expect(isGuestVerificationToken(token)).toBe(true);
    expect(isGuestVerificationToken("too-short")).toBe(false);
    expect(await matchesGuestVerificationToken(token, hash)).toBe(true);
    expect(await matchesGuestVerificationToken(`${token}00`, hash)).toBe(false);
    expect(await matchesGuestVerificationToken(token, null)).toBe(false);
  });

  it("allows warranty access only to the account owner or a verified guest email owner", () => {
    expect(canRegisterWarrantyForOrder("user-a", "user-a", "buyer@example.com", null, null)).toBe(
      true,
    );
    expect(canRegisterWarrantyForOrder("user-a", "user-b", "buyer@example.com", "buyer@example.com", "2026-01-01")).toBe(false);
    expect(canRegisterWarrantyForOrder(null, "user-b", "buyer@example.com", "buyer@example.com", null)).toBe(
      false,
    );
    expect(
      canRegisterWarrantyForOrder(
        null,
        "user-b",
        "Buyer@Example.com",
        "buyer@example.com",
        "2026-01-01",
      ),
    ).toBe(true);
  });

  it("blocks administrators from changing warranties tied to their account or email", () => {
    expect(isAdminOwnRecord("admin-1", "buyer@example.com", "admin-1", "admin@example.com")).toBe(
      true,
    );
    expect(
      isAdminOwnRecord(null, "Admin@Example.com", "admin-1", "admin@example.com"),
    ).toBe(true);
    expect(isAdminOwnRecord("customer-1", "buyer@example.com", "admin-1", "admin@example.com")).toBe(
      false,
    );
    expect(isAdminOwnRecord(null, "buyer@example.com", "admin-1", null)).toBe(false);
  });

  it("binds guest email confirmation to a confirmed session and its private challenge", async () => {
    const token = createGuestVerificationToken();
    const now = Date.parse("2026-12-04T00:00:00.000Z");
    const evidence = {
      email: "buyer@example.com",
      status: "verified" as const,
      expires_at: "2026-12-05T00:00:00.000Z",
      verification_token_hash: await hashGuestVerificationToken(token),
    };

    expect(canConfirmGuestEmail("Buyer@Example.com", "buyer@example.com", "2026-12-04")).toBe(
      true,
    );
    expect(canConfirmGuestEmail("other@example.com", "buyer@example.com", "2026-12-04")).toBe(
      false,
    );
    expect(canConfirmGuestEmail("buyer@example.com", "buyer@example.com", null)).toBe(false);
    expect(
      await matchesGuestEmailVerificationRequest("buyer@example.com", token, evidence, now),
    ).toBe(true);
    expect(
      await matchesGuestEmailVerificationRequest("other@example.com", token, evidence, now),
    ).toBe(false);
    expect(
      await matchesGuestEmailVerificationRequest(
        "buyer@example.com",
        token,
        { ...evidence, expires_at: "2020-01-01T00:00:00.000Z" },
        now,
      ),
    ).toBe(false);
  });

  it("projects only non-personal warranty authenticity details publicly", () => {
    const publicRecord = projectPublicWarrantyVerification({
      warranty_number: "AMB-WRT-2026-ABC234",
      product_name: "65W Charger",
      delivered_at: "2026-01-01T00:00:00.000Z",
      expires_at: "2026-07-01T00:00:00.000Z",
      status: "active",
    });

    expect(Object.keys(publicRecord).sort()).toEqual([
      "delivered_at",
      "expires_at",
      "product_name",
      "status",
      "warranty_number",
    ]);
    expect(publicRecord).not.toHaveProperty("customer_email");
    expect(publicRecord).not.toHaveProperty("customer_phone");
    expect(publicRecord).not.toHaveProperty("order_number");
  });
});
