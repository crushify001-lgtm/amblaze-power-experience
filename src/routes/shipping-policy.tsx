import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/shipping-policy")({
  head: () => ({
    meta: [
      { title: "Shipping Policy | AMBLAZE" },
      { name: "description", content: "AMBLAZE shipping timelines, serviceability, and delivery terms." },
    ],
  }),
  component: ShippingPolicyPage,
});

function ShippingPolicyPage() {
  return (
    <main className="mx-auto w-full max-w-[820px] px-5 py-12 md:py-16">
      <p className="eyebrow">AMBLAZE / POLICIES</p>
      <h1 className="text-3xl font-bold text-[#080D19] md:text-4xl">Shipping Policy</h1>
      <p className="mt-2 text-xs text-muted-foreground">Last updated: Editable placeholder</p>

      <div className="mt-8 space-y-6 rounded-2xl border border-border bg-white p-6 md:p-8 text-sm leading-relaxed text-muted-foreground">
        <section>
          <h2 className="text-base font-bold text-[#080D19]">1. Order Processing</h2>
          <p className="mt-2">
            Confirmed orders are typically processed within 1–2 business days (excluding Sundays and
            public holidays). You will receive a dispatch update once your package leaves our
            warehouse.
          </p>
        </section>
        <section>
          <h2 className="text-base font-bold text-[#080D19]">2. Delivery Timelines</h2>
          <p className="mt-2">
            Standard delivery across serviceable Indian PIN codes takes approximately 3–5 business
            days after dispatch. Remote locations may take up to 7 business days.
          </p>
        </section>
        <section>
          <h2 className="text-base font-bold text-[#080D19]">3. Shipping Fees</h2>
          <p className="mt-2">
            Applicable delivery charges (if any) are calculated and displayed clearly before final
            order confirmation.
          </p>
        </section>
        <section>
          <h2 className="text-base font-bold text-[#080D19]">4. Tracking & Delivery Issues</h2>
          <p className="mt-2">
            Use the Track Order page with your order number and email address to check fulfillment
            status. If a package arrives damaged, contact support within 48 hours of delivery.
          </p>
        </section>
      </div>
    </main>
  );
}
