import { describe, expect, it } from "vitest";
import {
  canVerifyOrder,
  createGuestVerificationToken,
  findRazorpayPaymentForOrder,
  hashGuestVerificationToken,
  hasAdminMfaAssurance,
  isRazorpayOrderId,
  isRazorpayPaymentId,
  matchesGuestVerificationToken,
  normalizeTrackingLookup,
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

    expect(await matchesGuestVerificationToken(token, hash)).toBe(true);
    expect(await matchesGuestVerificationToken(`${token}00`, hash)).toBe(false);
    expect(await matchesGuestVerificationToken(token, null)).toBe(false);
  });
});
