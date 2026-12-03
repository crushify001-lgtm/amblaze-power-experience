import { describe, expect, it } from "vitest";
import {
  canVerifyOrder,
  findRazorpayPaymentForOrder,
  hasAdminMfaAssurance,
  normalizeTrackingLookup,
} from "@/lib/security-guards";

describe("security guards", () => {
  it("normalizes valid tracking details for exact matching", () => {
    expect(normalizeTrackingLookup({ orderNumber: " amb-123 ", email: "Buyer@Example.com " })).toEqual({
      orderNumber: "AMB-123",
      email: "buyer@example.com",
    });
  });

  it("rejects wildcard tracking values instead of treating them as patterns", () => {
    expect(normalizeTrackingLookup({ orderNumber: "AMB-%", email: "buyer@example.com" })).toBeNull();
    expect(normalizeTrackingLookup({ orderNumber: "AMB-123", email: "%" })).toBeNull();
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
});