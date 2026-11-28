import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/return-policy")({
  head: () => ({
    meta: [
      { title: "Return & Refund Policy | AMBLAZE" },
      { name: "description", content: "AMBLAZE return eligibility, replacements, and refund terms." },
    ],
  }),
  component: ReturnPolicyPage,
});

function ReturnPolicyPage() {
  return (
    <main className="mx-auto w-full max-w-[820px] px-5 py-12 md:py-16">
      <p className="eyebrow">AMBLAZE / POLICIES</p>
      <h1 className="text-3xl font-bold text-[#080D19] md:text-4xl">Return &amp; Refund Policy</h1>
      <p className="mt-2 text-xs text-muted-foreground">Last updated: Editable placeholder</p>

      <div className="mt-8 space-y-6 rounded-2xl border border-border bg-white p-6 md:p-8 text-sm leading-relaxed text-muted-foreground">
        <section>
          <h2 className="text-base font-bold text-[#080D19]">1. Return Eligibility</h2>
          <p className="mt-2">
            Items that arrive defective, physically damaged in transit, or incorrect may be
            requested for replacement or return within 7 days of delivery in original packaging.
          </p>
        </section>
        <section>
          <h2 className="text-base font-bold text-[#080D19]">2. Non-Returnable Conditions</h2>
          <p className="mt-2">
            Products damaged due to misuse, unauthorized modification, liquid exposure, or missing
            original accessories are not eligible for return.
          </p>
        </section>
        <section>
          <h2 className="text-base font-bold text-[#080D19]">3. How to Request a Return</h2>
          <p className="mt-2">
            Contact our support team with your order number, issue description, and clear photos of
            the item and packaging.
          </p>
        </section>
        <section>
          <h2 className="text-base font-bold text-[#080D19]">4. Refunds</h2>
          <p className="mt-2">
            Once live online payments are enabled, approved refunds will be processed back to the
            original payment method within 5–7 business days of inspection.
          </p>
        </section>
      </div>
    </main>
  );
}
