import { describe, expect, it } from "vitest";
import {
  canVerifyOrder,
  findRazorpayPaymentForOrder,
  hashTrackingCode,
  hasAdminMfaAssurance,
  matchesTrackingCodeHash,
  normalizeTrackingLookup,
} from "@/lib/security-guards";

describe("security guards", () => {
  it("normalizes valid tracking details for exact matching", () => {
    expect(normalizeTrackingLookup({
      orderNumber: " amb-123 ",
      email: "Buyer@Example.com ",
      trackingCode: "A123E456-E89B-42D3-A456-426614174000",
    })).toEqual({
      orderNumber: "AMB-123",
      email: "buyer@example.com",
      trackingCode: "a123e456-e89b-42d3-a456-426614174000",
    });
  });

  it("requires a private tracking code for order lookups", () => {
    expect(normalizeTrackingLookup({ orderNumber: "AMB-123", email: "buyer@example.com" })).toBeNull();
    expect(normalizeTrackingLookup({
      orderNumber: "AMB-123",
      email: "buyer@example.com",
      trackingCode: "not-a-private-code",
    })).toBeNull();
  });

  it("matches only the original private tracking code hash", async () => {
    const trackingCode = "a123e456-e89b-42d3-a456-426614174000";
    const storedHash = await hashTrackingCode(trackingCode);

    expect(await matchesTrackingCodeHash(trackingCode, storedHash)).toBe(true);
    expect(await matchesTrackingCodeHash("b123e456-e89b-42d3-a456-426614174000", storedHash)).toBe(false);
    expect(await matchesTrackingCodeHash(trackingCode, "invalid-hash")).toBe(false);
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